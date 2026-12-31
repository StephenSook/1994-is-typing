//! Reads the old text screen from its memory, and finds the boxes on it.

mod bios;
mod boxes;
mod compare;

pub use compare::still;

pub use bios::BiosScreen;
pub use contract::{BoxAt, Rows, ScreenError};
use text::Table;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Colour {
    pub foreground: u8,
    pub background: u8,
    /// The adapter setting that chooses between these meanings is outside text memory.
    pub blink_or_bright: bool,
}

impl Colour {
    pub fn background_if_bright(self) -> u8 {
        self.background | (u8::from(self.blink_or_bright) << 3)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Cell {
    byte: u8,
    picture: char,
    attribute: u8,
}

impl Cell {
    fn colour(self) -> Colour {
        Colour { foreground: self.attribute & 15, background: (self.attribute >> 4) & 7, blink_or_bright: self.attribute & 128 != 0 }
    }
}

/// One page. All coordinates count from zero, row first.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Screen {
    cells: Vec<Cell>,
    rows: Rows,
    cursor: Option<(u8, u8)>,
}

fn check_size(got: usize, want: usize, stride: usize) -> Result<(), ScreenError> {
    if got < want {
        return Err(ScreenError::TooShort { want: want as u32, got: got as u32 });
    }
    if got > want {
        let rows = got.div_ceil(stride * Rows::COLS);
        return Err(ScreenError::OddSize { rows: rows.min(u32::MAX as usize) as u32, cols: Rows::COLS as u32 });
    }
    Ok(())
}

impl Screen {
    /// Pass the visible page only, without any padding between pages.
    pub fn from_vram(cells: &[u8], rows: Rows, table: &Table) -> Result<Self, ScreenError> {
        check_size(cells.len(), rows.count() * Rows::COLS * 2, 2)?;
        Self::decode(cells.as_chunks::<2>().0.iter().map(|&[byte, colour]| (byte, colour)), rows, None, table)
    }

    /// A full screen event after base64 decoding. The cursor can be off screen.
    pub fn from_parts(letters: &[u8], colours: &[u8], rows: Rows, cursor: (u8, u8), table: &Table) -> Result<Self, ScreenError> {
        for size in [letters.len(), colours.len()] {
            check_size(size, rows.count() * Rows::COLS, 1)?;
        }
        Self::decode(letters.iter().copied().zip(colours.iter().copied()), rows, Some(cursor), table)
    }

    fn decode(pairs: impl Iterator<Item = (u8, u8)>, rows: Rows, cursor: Option<(u8, u8)>, table: &Table) -> Result<Self, ScreenError> {
        let mut cells = Vec::with_capacity(rows.count() * Rows::COLS);
        for (i, (byte, attribute)) in pairs.enumerate() {
            let picture =
                table.picture(byte).ok_or(ScreenError::UnknownLetter { row: (i / Rows::COLS) as u8, col: (i % Rows::COLS) as u8, byte })?;
            cells.push(Cell { byte, picture, attribute });
        }
        Ok(Self { cells, rows, cursor })
    }

    pub fn rows(&self) -> Rows {
        self.rows
    }

    /// Video memory alone has no cursor information.
    pub fn cursor(&self) -> Option<(u8, u8)> {
        self.cursor
    }

    fn row(&self, row: u8) -> Option<&[Cell]> {
        let start = usize::from(row) * Rows::COLS;
        self.cells.get(start..start + Rows::COLS)
    }

    pub fn letter_at(&self, row: u8, col: u8) -> Option<char> {
        Some(self.row(row)?.get(usize::from(col))?.picture)
    }

    pub fn byte_at(&self, row: u8, col: u8) -> Option<u8> {
        Some(self.row(row)?.get(usize::from(col))?.byte)
    }

    pub fn colour_at(&self, row: u8, col: u8) -> Option<Colour> {
        Some(self.row(row)?.get(usize::from(col))?.colour())
    }

    pub fn row_text(&self, row: u8) -> Option<String> {
        Some(self.row(row)?.iter().map(|c| c.picture).collect())
    }

    /// Preserve all 80 columns, with one newline between rows.
    pub fn text(&self) -> String {
        (0..self.rows.count() as u8).filter_map(|row| self.row_text(row)).collect::<Vec<_>>().join("\n")
    }
}
