//! Where a question stands on the screen: in a window that the program opened, or in one line of words.
use contract::Rows;
use std::ops::Range;

/// What happened to one cell since the form was last right.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Cell {
    Same,
    Colour,
    Letter,
    /// The map masks this cell, so nobody can tell.
    Masked,
}

/// A part of the screen, in rows and columns.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Area {
    pub rows: Range<usize>,
    pub cols: Range<usize>,
}

impl Area {
    pub fn holds(&self, r: u8, c: u8) -> bool {
        self.rows.contains(&r.into()) && self.cols.contains(&c.into())
    }
}

/// The widest rectangle around these words with four new edges. Each edge needs one new letter: a shadow beside the window
/// changes only colours. Everything that is no part of such a rectangle is another change, and the caller looks at it.
pub(crate) fn around(cells: &[Cell], row: usize, words: &Range<usize>) -> Option<Area> {
    let at = |r: usize, c: usize| cells.get(r * Rows::COLS + c).copied().unwrap_or(Cell::Same);
    let edge = |mut cells: Box<dyn Iterator<Item = Cell> + '_>| {
        let mut letter = false;
        cells.all(|c| {
            letter |= c == Cell::Letter;
            c != Cell::Same
        }) && letter
    };
    let mut best: Option<(usize, Area)> = None;
    for top in 0..=row {
        for bottom in row.max(top + 2)..cells.len() / Rows::COLS {
            let side = |c: &usize| edge(Box::new((top..=bottom).map(|r| at(r, *c))));
            let closed = |c: &usize| at(top, *c) != Cell::Same && at(bottom, *c) != Cell::Same;
            if !words.clone().all(|c| closed(&c)) {
                continue;
            }
            let Some(left) = (0..=words.start).rev().take_while(closed).filter(side).last() else { continue };
            let Some(right) = (words.end.saturating_sub(1)..Rows::COLS).take_while(closed).filter(side).last() else { continue };
            let lid = |r: usize| edge(Box::new((left..=right).map(move |c| at(r, c))));
            let size = (right - left) * (bottom - top);
            if right >= left + 2 && lid(top) && lid(bottom) && best.as_ref().is_none_or(|(most, _)| size > *most) {
                best = Some((size, Area { rows: top..bottom + 1, cols: left..right + 1 }));
            }
        }
    }
    best.map(|(_, area)| area)
}

/// Without a window: the words themselves, up to a gap of three spaces or to a cell that is closed to them.
pub(crate) fn line(text: &[char], row: usize, words: &Range<usize>, closed: impl Fn(usize) -> bool) -> Area {
    let reach = |cells: &mut dyn Iterator<Item = usize>| {
        let (mut last, mut gap) = (None, 0);
        for c in cells {
            gap = if text[c] == ' ' { gap + 1 } else { 0 };
            if gap > 2 || closed(c) {
                break;
            }
            if gap == 0 {
                last = Some(c);
            }
        }
        last
    };
    let from = reach(&mut (0..words.start.min(text.len())).rev()).unwrap_or(words.start);
    let to = reach(&mut (words.end..text.len())).map_or(words.end, |c| c + 1);
    Area { rows: row..row + 1, cols: from..to }
}
