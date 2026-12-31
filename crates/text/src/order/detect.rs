use super::{Direction, OrderError, read, render};
use contract::LetterOrder::{self, Logical, Visual};

/// An aligned, decoded field and its exact screen cells, including spaces.
#[derive(Debug, Clone, Copy)]
pub struct Sample<'a> {
    pub stored: &'a str,
    pub cells: &'a str,
    pub shaped: bool,
    pub screen_shaped: bool,
    pub base: Direction,
}

/// Each list contains zero-based sample indices. None means unclear.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Detection {
    pub order: Option<LetterOrder>,
    pub logical: Vec<usize>,
    pub visual: Vec<usize>,
    pub both: Vec<usize>,
    pub neither: Vec<usize>,
    pub inconclusive: Vec<usize>,
}

impl Sample<'_> {
    fn matches(&self, order: LetterOrder) -> Option<bool> {
        let shown = |s: &str| {
            render(s, Visual, self.screen_shaped, self.cells.contains('\u{fe7c}'), self.base).is_ok_and(|display| display == self.cells)
        };
        match read(self.stored, order, self.shaped, self.stored.contains('\u{fe7c}'), self.base) {
            Ok(s) => Some(shown(&s)),
            // An ambiguous reading cannot rule out visual storage.
            Err(OrderError::Unclear(options)) if options.is_empty() => None,
            Err(OrderError::Unclear(options)) => Some(options.iter().any(|s| shown(s))),
            Err(_) => Some(false),
        }
    }
}

pub fn detect_order(samples: &[Sample<'_>]) -> Detection {
    let mut evidence = Detection::default();
    for (index, sample) in samples.iter().enumerate() {
        match (sample.matches(Logical), sample.matches(Visual)) {
            (Some(true), Some(false)) => evidence.logical.push(index),
            (Some(false), Some(true)) => evidence.visual.push(index),
            (Some(true), Some(true)) => evidence.both.push(index),
            (Some(false), Some(false)) => evidence.neither.push(index),
            _ => evidence.inconclusive.push(index),
        }
    }
    if evidence.neither.is_empty() && evidence.inconclusive.is_empty() {
        evidence.order = match (evidence.logical.is_empty(), evidence.visual.is_empty()) {
            (false, true) => Some(Logical),
            (true, false) => Some(Visual),
            _ => None,
        };
    }
    evidence
}
