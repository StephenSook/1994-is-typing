#![forbid(unsafe_code)]
//! Fixed-stand camera reader. Both read methods share one stability check.
mod distance;
mod edges;
mod fit;
mod font;
mod grid;
mod light;
mod matching;
mod reflections;
mod template;

use contract::{GrayImage, Rows};
pub use font::Font;
pub use grid::Grid;
pub use matching::{Cell, Hidden, Ink};
use screen::Screen;

/// Equal pictures in a row before a screen counts.
pub const EQUAL: u8 = 3;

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

/// Zero in a hidden nibble is a placeholder. Coordinates are (row, column).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reading {
    pub screen: Screen,
    pub hidden_foreground: Vec<(u8, u8)>,
    pub hidden_background: Vec<(u8, u8)>,
}

pub struct Reader {
    rows: Rows,
    font: Font,
    inks: Vec<Ink>,
    anchor: Option<Grid>,
    previous: Option<(Reading, u8)>,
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
        let light = light::Light::estimate(frame, &grid, &self.inks);
        let model = template::Model::new(&self.font, grid.blur);
        let mut cells = Vec::with_capacity(self.rows.count() * 80);
        let mut reflections = Vec::new();
        for i in 0..self.rows.count() * 80 {
            let mut patch = grid.patch(frame, self.rows, i);
            let uncertainty = light.correct(&grid, self.rows.count(), i, &mut patch);
            let cell = distance::recognize(&patch, &self.inks, &model, uncertainty);
            if matching::glare(&patch, &self.inks, cell.error) {
                reflections.push(i);
            }
            cells.push(cell);
        }
        reflections::mask(&mut cells, reflections);
        Ok(Observation { grid, cells })
    }

    /// Setup or recovery with a new camera position.
    pub fn reset(&mut self) {
        self.anchor = None;
        self.restart_count();
    }

    /// After a key the next pictures must settle at the same position.
    pub fn restart_count(&mut self) {
        self.previous = None;
    }

    /// Feed each fresh camera exposure once, in order. Never replay a frame.
    pub fn read(&mut self, frame: &GrayImage) -> Result<Screen, Doubt> {
        self.read_with_visibility(frame).map(|reading| reading.screen)
    }

    /// During a typing job, only explicit recovery may move the reference.
    pub fn read_fixed(&mut self, frame: &GrayImage) -> Result<Screen, Doubt> {
        self.observe(frame).map(|reading| reading.screen)
    }

    /// Standalone capture reports movement once and then starts recovery.
    pub fn read_with_visibility(&mut self, frame: &GrayImage) -> Result<Reading, Doubt> {
        let result = self.observe(frame);
        if matches!(&result, Err(doubt) if doubt.reason == Reason::Moved) {
            self.reset();
        }
        result
    }

    fn observe(&mut self, frame: &GrayImage) -> Result<Reading, Doubt> {
        let last = self.previous.take();
        let Observation { grid, cells } = self.inspect(frame).map_err(Doubt::frame)?;
        if self.anchor.as_ref().is_some_and(|previous| previous.moved(&grid)) {
            return Err(Doubt::frame(Reason::Moved));
        }
        // Keep the first grid even when a cell is hidden. Small shifts
        // between consecutive frames can add up to a whole cell.
        self.anchor.get_or_insert(grid);
        let mut doubt = Doubt::frame(Reason::Uncertain);
        let mut data = Vec::with_capacity(2 * cells.len());
        let mut hidden_foreground = Vec::new();
        let mut hidden_background = Vec::new();
        for (i, c) in cells.into_iter().enumerate() {
            if let (Some(byte), Some(attribute)) = (c.byte, c.attribute) {
                data.extend([byte, attribute]);
                let at = ((i / 80) as u8, (i % 80) as u8);
                match c.hidden {
                    Some(Hidden::Foreground) => hidden_foreground.push(at),
                    Some(Hidden::Background) => hidden_background.push(at),
                    None => {}
                }
            } else {
                doubt.cells.push(((i / 80) as u8, (i % 80) as u8));
                doubt.candidates.push(c.candidates);
            }
        }
        if !doubt.cells.is_empty() {
            return Err(doubt);
        }
        let screen = Screen::from_vram(&data, self.rows, &self.font.table).map_err(|_| Doubt::frame(Reason::Font))?;
        let reading = Reading { screen, hidden_foreground, hidden_background };
        let count = match last {
            Some((old, n)) if old == reading => (n + 1).min(EQUAL),
            _ => 1,
        };
        self.previous = Some((reading.clone(), count));
        if count < EQUAL { Err(Doubt::frame(Reason::Waiting)) } else { Ok(reading) }
    }
}
