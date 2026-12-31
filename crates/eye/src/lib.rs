#![forbid(unsafe_code)]
//! Fixed-stand camera reader. Only Reader::read can release a screen.
mod edges;
mod font;
mod grid;
mod matching;
mod reflections;

use contract::{GrayImage, Rows};
pub use font::Font;
pub use grid::Grid;
pub use matching::{Cell, Ink};
use screen::Screen;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reason {
    Geometry,
    Font,
    Palette,
    Waiting,
    Moved,
    Uncertain,
}

#[derive(Debug)]
pub struct Doubt {
    pub reason: Reason,
    /// Zero-based (row, column). A whole-frame refusal has no specific coordinates.
    pub cells: Vec<(u8, u8)>,
    /// Candidate bytes in the same order as cells.
    pub candidates: Vec<Vec<u8>>,
}

impl Doubt {
    fn frame(reason: Reason) -> Self {
        Self { reason, cells: Vec::new(), candidates: Vec::new() }
    }
}

/// Diagnostics for a single frame. These have not passed the stability check.
#[derive(Debug)]
pub struct Observation {
    pub grid: Grid,
    pub cells: Vec<Cell>,
}

pub struct Reader {
    rows: Rows,
    font: Font,
    inks: Vec<Ink>,
    anchor: Option<Grid>,
    previous: Option<(Screen, u8)>,
}

impl Reader {
    pub fn new(rows: Rows, font: Font, inks: &[Ink]) -> Result<Self, Reason> {
        if inks.is_empty() || inks.len() > 256 || inks.iter().any(|ink| !ink.usable()) {
            return Err(Reason::Palette);
        }
        Ok(Self { rows, font, inks: inks.to_vec(), anchor: None, previous: None })
    }

    pub fn inspect(&self, frame: &GrayImage) -> Result<Observation, Reason> {
        let grid = Grid::find(frame, self.rows)?;
        let mut cells = Vec::with_capacity(self.rows.count() * 80);
        let mut reflections = Vec::new();
        for i in 0..self.rows.count() * 80 {
            let patch = grid.patch(frame, self.rows, i);
            let cell = matching::recognize(&patch, &self.font, &self.inks);
            if matching::glare(&patch, &self.inks, cell.byte.is_none()) {
                reflections.push(i);
            }
            cells.push(cell);
        }
        reflections::mask(&mut cells, reflections);
        Ok(Observation { grid, cells })
    }

    /// Drop the old run when capture pauses or the application sends a key.
    pub fn reset(&mut self) {
        self.anchor = None;
        self.previous = None;
    }

    /// Feed each fresh camera exposure once, in order. Never replay a frame.
    pub fn read(&mut self, frame: &GrayImage) -> Result<Screen, Doubt> {
        let last = self.previous.take();
        let anchor = self.anchor.take();
        let Observation { grid, cells } = self.inspect(frame).map_err(Doubt::frame)?;
        if anchor.as_ref().is_some_and(|previous| previous.moved(&grid)) {
            return Err(Doubt::frame(Reason::Moved));
        }
        // Keep the first grid even when a cell is hidden. Small shifts
        // between consecutive frames can add up to a whole cell.
        self.anchor = anchor.or(Some(grid));
        let mut doubt = Doubt::frame(Reason::Uncertain);
        let mut data = Vec::with_capacity(2 * cells.len());
        for (i, c) in cells.into_iter().enumerate() {
            if let (Some(byte), Some(attribute)) = (c.byte, c.attribute) {
                data.extend([byte, attribute]);
            } else {
                doubt.cells.push(((i / 80) as u8, (i % 80) as u8));
                doubt.candidates.push(c.candidates);
            }
        }
        if !doubt.cells.is_empty() {
            return Err(doubt);
        }
        let screen = Screen::from_vram(&data, self.rows, &self.font.table).map_err(|_| Doubt::frame(Reason::Font))?;
        let count = match last {
            Some((old, n)) if old == screen => (n + 1).min(3),
            _ => 1,
        };
        self.previous = Some((screen.clone(), count));
        if count < 3 { Err(Doubt::frame(Reason::Waiting)) } else { Ok(screen) }
    }
}
