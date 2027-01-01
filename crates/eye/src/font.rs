use crate::{Grid, Ink, Reason};
use contract::{GrayImage, Rows};
use text::Table;

/// Fewer dots than this between two letters are too few when a photo taught us both.
const NEAR: u32 = 2;

pub struct Font {
    pub(crate) table: Table,
    pub(crate) glyphs: Vec<(u8, u128)>,
}

impl Font {
    /// Supply the complete set of display bytes permitted by the shop.
    /// Missing pictures stop setup. In particular, never fill a gap with '?'.
    pub fn spleen(table: Table, bytes: &[u8]) -> Result<Self, Reason> {
        let mut patterns = [None; 256];
        for &b in bytes {
            let point = (table.picture(b).ok_or(Reason::Font)? as u32).to_le_bytes();
            let item = include_bytes!("../spleen.dat").as_chunks::<20>().0.iter().find(|item| item[..4] == point).ok_or(Reason::Font)?;
            patterns[b as usize] = Some(u128::from_be_bytes(item[4..].try_into().map_err(|_| Reason::Font)?));
        }
        // These dots are exact and not from a photo. Letters with the same dots stay in, and they never read as sure.
        Self::from_patterns(table, patterns, 0)
    }

    /// Use a trusted chart of known bytes in one ink. Repeated examples must agree.
    pub fn learn(table: Table, rows: Rows, photo: &GrayImage, labels: &[u8], ink: Ink) -> Result<Self, Reason> {
        if labels.len() != rows.count() * Rows::COLS || !ink.usable() {
            return Err(Reason::Font);
        }
        Self::train(table, rows, photo, labels.iter().copied().map(|b| (b, ink)))
    }

    /// The reference must be a trusted dump of the displayed program page.
    /// A cursor covering a glyph invalidates the reference.
    pub fn learn_screen(table: Table, photo: &GrayImage, known: &screen::Screen, inks: &[Ink]) -> Result<Self, Reason> {
        let mut labels = Vec::new();
        for row in 0..known.rows().count() as u8 {
            for col in 0..Rows::COLS as u8 {
                let b = known.byte_at(row, col).ok_or(Reason::Font)?;
                if table.picture(b) != known.letter_at(row, col) {
                    return Err(Reason::Font);
                }
                let colour = known.colour_at(row, col).ok_or(Reason::Palette)?;
                let attr = colour.foreground | (colour.background_if_bright() << 4);
                let ink = inks.iter().find(|ink| ink.attribute == attr && ink.usable()).ok_or(Reason::Palette)?;
                labels.push((b, *ink));
            }
        }
        Self::train(table, known.rows(), photo, labels)
    }

    fn train(table: Table, rows: Rows, photo: &GrayImage, labels: impl IntoIterator<Item = (u8, Ink)>) -> Result<Self, Reason> {
        let grid = Grid::find(photo, rows)?;
        let mut patterns = [None; 256];
        for (i, (b, ink)) in labels.into_iter().enumerate() {
            let patch = grid.patch(photo, rows, i);
            let bits = ink.bits(&patch).ok_or(Reason::Font)?;
            if table.picture(b).is_none_or(|c| bits == 0 && !c.is_whitespace())
                || patterns[b as usize].replace(bits).is_some_and(|old| old != bits)
            {
                return Err(Reason::Font);
            }
        }
        Self::from_patterns(table, patterns, NEAR)
    }

    fn from_patterns(table: Table, patterns: [Option<u128>; 256], least: u32) -> Result<Self, Reason> {
        let glyphs: Vec<_> = patterns.into_iter().enumerate().filter_map(|(i, bits)| Some((i as u8, bits?))).collect();
        if glyphs.len() < 2 {
            return Err(Reason::Font);
        }
        // A letter that is all ink or all paper, or nearly so, would be read from a lit wall. Only the table can say
        // that there is such a letter. Two letters with nearly the same dots cannot be told apart by any picture.
        let near = |a: u128, b: u128| (a ^ b).count_ones() < least;
        for (i, &(byte, bits)) in glyphs.iter().enumerate() {
            let letter = table.picture(byte).ok_or(Reason::Font)?;
            let blank = letter.is_whitespace();
            if (near(bits, 0) && !(blank && bits == 0)) || (near(bits, u128::MAX) && !(letter == '\u{2588}' && bits == u128::MAX)) {
                return Err(Reason::Font);
            }
            // Some tables name one letter twice, and every empty byte is the same space.
            let same = |b: u8| table.picture(b).is_some_and(|c| c == letter || (blank && c.is_whitespace()));
            let other = glyphs[..i].iter().any(|&(b, old)| near(old, bits) && !(old == bits && same(b)));
            if other {
                return Err(Reason::Font);
            }
        }
        Ok(Self { table, glyphs })
    }
}
