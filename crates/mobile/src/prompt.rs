//! The cue finds a candidate. The mapped area and every word decide whether to answer.
use crate::form::Plan;
use contract::QuestionLine;
use std::ops::Range;

fn words(line: &str) -> impl Iterator<Item = &str> {
    line.split(' ').filter(|word| !word.is_empty())
}

/// Find candidates even when the program leaves extra spaces between words.
pub fn mentions(line: &str, cue: &str) -> bool {
    line.contains(cue)
        || cue.split_once(' ').is_some_and(|(first, _)| line.contains(first) && words(line).collect::<Vec<_>>().join(" ").contains(cue))
}

/// Only these cells of a verified prompt may replace the previous help text.
#[derive(Clone)]
pub struct Prompt {
    pub row: u8,
    columns: Range<u8>,
}

impl Prompt {
    pub fn covers(&self, row: u8, col: u8) -> bool {
        self.row == row && self.columns.contains(&col)
    }

    pub fn read(plan: &Plan, expected: &QuestionLine, row: u8, line: &str) -> Option<Self> {
        if row != expected.row {
            return None;
        }
        let columns = expected.col..expected.col.checked_add(expected.width)?;
        // A dialog can cover a whole row of changing stock. Read the dialog in full.
        let covered = columns.clone().all(|col| plan.is_masked(row, col));
        let body: String = (0u8..)
            .zip(line.chars())
            .skip(usize::from(expected.col))
            .take(columns.len())
            .map(|(col, c)| if !covered && plan.is_masked(row, col) { ' ' } else { c })
            .collect();
        // Gaps between words can vary. The first letter must stay in its own column.
        if body.starts_with(' ') || !words(&body).eq(words(&expected.text)) {
            return None;
        }
        Some(Self { row, columns })
    }
}
