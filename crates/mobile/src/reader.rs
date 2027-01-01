//! Checks a picture from outside before the eye may look at it.
use contract::{GrayImage, Rows};
use eye::{Font, Ink, Reader, Reason};
use text::Table;

/// A phone gives about 12 million dots. More than this is refused.
pub const MOST_DOTS: usize = 16 << 20;
pub const LONGEST_SIDE: usize = 8192;
pub const MOST_INKS: usize = 32;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BadPicture {
    /// The size, the row length and the number of bytes do not belong together, or it is too small or too large.
    Size,
    /// This picture, or a later one, was looked at before. The same picture twice is not two looks.
    Old,
}

/// Rows can be longer than the picture is wide. Cut the rest off.
pub fn picture(bytes: Vec<u8>, width: u32, height: u32, row_length: u32) -> Result<GrayImage, BadPicture> {
    let [width, height, row] = [width, height, row_length].map(|v| usize::try_from(v).unwrap_or(usize::MAX));
    let dots = width.checked_mul(height).filter(|&n| n <= MOST_DOTS && width.max(height) <= LONGEST_SIDE).ok_or(BadPicture::Size)?;
    if width < 640 || height < 400 || row < width || row > 4 * LONGEST_SIDE {
        return Err(BadPicture::Size);
    }
    // The last row may end where the picture ends.
    let least = row.checked_mul(height - 1).and_then(|n| n.checked_add(width)).ok_or(BadPicture::Size)?;
    let most = row.checked_mul(height).ok_or(BadPicture::Size)?;
    if !(least..=most).contains(&bytes.len()) {
        return Err(BadPicture::Size);
    }
    if row == width {
        return Ok(GrayImage { width, height, pixels: bytes });
    }
    let mut pixels = Vec::with_capacity(dots);
    for line in bytes.chunks(row) {
        pixels.extend_from_slice(line.get(..width).ok_or(BadPicture::Size)?);
    }
    Ok(GrayImage { width, height, pixels })
}

/// The proven table of the shop, by its name and its hash.
pub fn table(name: &str, sha: &str) -> Option<Table> {
    Table::by_name(name).filter(|t| t.sha_hex() == sha)
}

pub enum Letters {
    /// Our own drawn letters. Only an emulator with that font shows them.
    Spleen(Vec<u8>),
    /// A picture of a known page in one colour, taken from the shop's own screen.
    Chart { photo: GrayImage, bytes: Vec<u8>, ink: Ink },
}

/// The reader of one old screen, with its history.
pub struct Eye {
    reader: Reader,
    last_taken: Option<u64>,
    /// From the first `forget` on, so at the latest after the first key, the camera may not move any more.
    fixed: bool,
    pub table: Table,
}

impl Eye {
    pub fn new(table: Table, rows: Rows, letters: &Letters, inks: &[Ink]) -> Result<Self, Reason> {
        if inks.len() > MOST_INKS {
            return Err(Reason::Palette);
        }
        let font = match letters {
            Letters::Spleen(bytes) => Font::spleen(table, bytes)?,
            Letters::Chart { photo, bytes, ink } => Font::learn(table, rows, photo, bytes, *ink)?,
        };
        Ok(Self { reader: Reader::new(rows, font, inks)?, last_taken: None, fixed: false, table })
    }

    /// `taken` only has to grow from picture to picture.
    pub fn look(&mut self, photo: &GrayImage, taken: u64) -> Result<Result<screen::Screen, eye::Doubt>, BadPicture> {
        if self.last_taken.is_some_and(|last| taken <= last) {
            return Err(BadPicture::Old);
        }
        self.last_taken = Some(taken);
        // Before that a person still aims the phone. A move is told once, and then the reader finds the screen again.
        Ok(if self.fixed { self.reader.read_fixed(photo) } else { self.reader.read(photo) })
    }

    pub fn forget(&mut self) {
        self.fixed = true;
        self.recount();
    }

    /// Only the count starts again. A person may still aim the phone.
    pub fn recount(&mut self) {
        self.reader.restart_count();
    }
}
