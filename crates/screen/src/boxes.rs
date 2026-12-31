//! Find likely inputs on a form. A program map still has to confirm them.

use super::{BoxAt, Cell, Rows, Screen};
use std::ops::Range;

fn border(c: char) -> bool {
    matches!(c, '─'..='▟' | '|')
}

fn words(cells: &[Cell]) -> String {
    cells.iter().map(|c| c.picture).collect()
}

fn marker_runs(row: &[Cell]) -> Vec<Range<usize>> {
    let mut runs = Vec::new();
    let mut col = 0;
    while col < row.len() {
        let start = col;
        let mark = row[col].picture;
        col += 1;
        if mark == '[' {
            while col < row.len() && matches!(row[col].picture, ' ' | '_' | '.') {
                col += 1;
            }
            if col > start + 1 && col < row.len() && row[col].picture == ']' {
                runs.push(start + 1..col);
            }
        } else if matches!(mark, '_' | '.') {
            while col < row.len() && row[col].picture == mark {
                col += 1;
            }
            // Dot leaders before the colon are part of the label.
            let next = row[col..].iter().find(|c| !c.picture.is_whitespace());
            if (mark == '_' || col - start >= 2) && !next.is_some_and(|c| c.picture == ':') && col - start < row.len() {
                runs.push(start..col);
            }
        }
    }
    runs
}

fn looks_like_menu(right: &[Cell]) -> bool {
    let words = words(right);
    let rest = words.split(border).next().unwrap_or_default();
    // A second prompt can also have several words to the right.
    !rest.contains(':') && rest.split("  ").filter(|part| part.chars().any(char::is_alphabetic)).count() >= 2
}

fn runs(row: &[Cell]) -> Vec<Range<usize>> {
    let mut found = marker_runs(row);
    let bg = |c: &Cell| c.colour().background;
    let mut start = 0;
    for cells in row.chunk_by(|a, b| bg(a) == bg(b)) {
        let end = start + cells.len();
        // Look for the form colour on both sides. A window can have a
        // different background from the desktop, even on most of a row.
        let prompt = row[..start].iter().rev().find(|c| !c.picture.is_whitespace()).is_some_and(|c| c.picture == ':');
        let within_form = start > 0 && end < row.len() && bg(&row[start - 1]) == bg(&row[end]);
        if (within_form || (end == row.len() && prompt))
            && !cells.iter().any(|c| border(c.picture) || c.picture == ':')
            && !found.iter().any(|r| r.start < end && start < r.end)
        {
            // A highlighted menu item has words inside the highlight.
            // Keep filled fields when the prompt ends in a colon.
            let filled = cells.iter().any(|c| c.picture.is_alphabetic());
            if !filled || (prompt && !looks_like_menu(&row[end..])) {
                found.push(start..end);
            }
        }
        start = end;
    }
    found.sort_by_key(|r| r.start);
    found
}

fn hint_text(text: &str) -> Option<String> {
    let text = text.trim_matches(|c: char| c.is_whitespace() || matches!(c, '.' | ':' | '[' | ']'));
    text.chars().any(char::is_alphanumeric).then(|| text.to_owned())
}

fn label(text: &str) -> Option<String> {
    hint_text(text).filter(|name| name.chars().any(char::is_alphabetic))
}

fn above(row: &[Cell], mut run: Range<usize>) -> Option<String> {
    // A column heading may be wider than its input. Finish any cut words.
    if !row[run.clone()].iter().any(|c| c.picture.is_alphabetic()) {
        return None;
    }
    while run.start > 0 && row[run.start - 1].picture.is_alphanumeric() {
        run.start -= 1;
    }
    while run.end < row.len() && row[run.end].picture.is_alphanumeric() {
        run.end += 1;
    }
    label(&words(&row[run]).replace(border, " "))
}

impl Screen {
    pub fn boxes(&self) -> Vec<BoxAt> {
        let mut boxes = Vec::new();
        for (index, row) in self.cells.as_chunks::<{ Rows::COLS }>().0.iter().enumerate() {
            let mut previous = 0;
            let mut last: Option<&mut BoxAt> = None;
            for run in runs(row) {
                let between = words(&row[previous..run.start]);
                let left = between.rsplit(border).next().unwrap_or_default().trim_matches([' ', '[', ']']);
                // Two or more spaces can separate a hint from the next prompt.
                let (hint, prompt) = left.rsplit_once("  ").unwrap_or(("", left));
                let heading = || above(self.row(index.checked_sub(1)? as u8)?, run.clone());
                let Some(name) = label(prompt).or_else(heading) else { continue };
                if let Some(b) = last {
                    b.hint = hint_text(hint);
                }
                previous = run.end;
                boxes.push(BoxAt { row: index as u8, col: run.start as u8, len: run.len() as u8, label: name, hint: None });
                last = boxes.last_mut();
            }
            if let Some(b) = last {
                let right = words(&row[previous..]);
                b.hint = hint_text(right.split(border).next().unwrap_or_default());
            }
        }
        boxes
    }
}
