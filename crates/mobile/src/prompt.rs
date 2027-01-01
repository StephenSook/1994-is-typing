//! The cue finds a candidate. The mapped area and every word decide whether a picture is the right one.
use crate::form::Plan;
use contract::QuestionLine;

fn words(line: &str) -> impl Iterator<Item = &str> {
    line.split(' ').filter(|word| !word.is_empty())
}

/// Find candidates even when the program leaves extra spaces between words.
pub fn mentions(line: &str, cue: &str) -> bool {
    line.contains(cue)
        || cue.split_once(' ').is_some_and(|(first, _)| line.contains(first) && words(line).collect::<Vec<_>>().join(" ").contains(cue))
}

/// The words of a question in the area that the map names. The pictures of a program are checked with it once.
pub struct Prompt;

impl Prompt {
    pub fn fits(plan: &Plan, expected: &QuestionLine, row: u8, line: &str) -> bool {
        let Some(end) = expected.col.checked_add(expected.width).filter(|_| row == expected.row) else { return false };
        let columns = expected.col..end;
        // A dialog can cover a whole row of changing stock. Read the dialog in full.
        let covered = columns.clone().all(|col| plan.is_masked(row, col));
        let body: String = (0u8..)
            .zip(line.chars())
            .skip(usize::from(expected.col))
            .take(columns.len())
            .map(|(col, c)| if !covered && plan.is_masked(row, col) { ' ' } else { c })
            .collect();
        // Gaps between words can vary. The first letter must stay in its own column.
        !body.starts_with(' ') && words(&body).eq(words(&expected.text))
    }
}
