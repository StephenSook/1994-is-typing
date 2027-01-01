use crate::{Grid, Ink, Reason};
use contract::{GrayImage, Rows};
use text::Table;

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
        Self::from_patterns(table, patterns)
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
        Self::from_patterns(table, patterns)
    }

    fn from_patterns(table: Table, patterns: [Option<u128>; 256]) -> Result<Self, Reason> {
        let glyphs: Vec<_> = patterns.into_iter().enumerate().filter_map(|(i, bits)| Some((i as u8, bits?))).collect();
        if glyphs.len() < 2 {
            return Err(Reason::Font);
        }
        Ok(Self { table, glyphs })
    }
}
