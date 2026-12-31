//! May this key be pressed on this screen? The one gate before every key. It says why not, in the screen's own words.
//! A Yes is judged by its whole dialog. When no word there tells us that it is harmless, it is refused like a danger.

use super::look::{Asks, At, Frame};
use super::words::{self, Judged};
use text::Table;

/// A key by its name ("Enter", "F2"), or one letter as a command, or one letter typed inside a box.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Press {
    Key(String),
    Command(char),
    Typed(char),
    /// A letter that a person gave for the question on this screen. It settles a question we have no words for, never a danger.
    Told(char),
    /// Enter on this word of a row of answers.
    Choose(At),
}

/// None: go on. Some: the words of the screen that make this key a danger.
pub fn refused(frame: &Frame, table: &Table, press: &Press) -> Option<String> {
    let all = frame.questions(table);
    // A danger counts wherever it stands. A question without known words counts when the key goes to it.
    let bad = all
        .iter()
        .filter(|a| a.judged == Judged::Danger || (a.active && a.judged == Judged::Unknown))
        .min_by_key(|a| a.judged != Judged::Danger);
    let lit = || frame.highlight(table).filter(|w| words::dangerous(w));
    match press {
        Press::Key(name) => {
            let danger = |w: &str| if name == "Esc" { words::dangerous_leaving(w) } else { words::dangerous(w) };
            if let Some(shown) = frame.keys(table).into_iter().find(|s| s.key == *name && danger(&s.word)) {
                return Some(format!("{}: {}", shown.key, shown.word));
            }
            if name != "Enter" {
                return None;
            }
            // Enter takes the answer that is offered, and nobody can see which one that is.
            let word = frame.highlight(table).filter(|w| words::says_yes(w));
            bad.map(said).or_else(lit).or_else(|| word.and_then(|w| yes(frame, table, frame.cursor, &w)))
        }
        Press::Choose((row, col, len)) => {
            if *row >= frame.rows || col + len > contract::Rows::COLS {
                return Some("a place outside the screen".into());
            }
            let word: String = frame.letters(table, *row)[*col..col + len].iter().collect();
            if words::dangerous(&word) {
                return Some(word);
            }
            yes(frame, table, (*row, *col), &word)
        }
        Press::Command(c) | Press::Told(c) => {
            if let Some(a) = frame.asks(table) {
                // No is the safe answer. Yes needs every question on the screen to be harmless.
                let told = matches!(press, Press::Told(_));
                return bad.filter(|b| !(same(*c, a.no) || told && b.judged == Judged::Unknown)).map(said);
            }
            let letter = frame.danger_letters(table).into_iter().find(|(first, _)| same(*first, *c)).map(|(_, words)| words);
            // "Delete all? Y=Yes N=No" has no (Y/N). A letter that can mean yes needs a look at the lines around the cursor.
            letter.or_else(|| {
                let (row, col) = frame.cursor;
                (c.is_alphabetic() && words::says_yes(&c.to_string()) && row < frame.rows && col < contract::Rows::COLS)
                    .then(|| frame.dialog(table, row, col).into_iter().find(|l| words::dangerous(l)))
                    .flatten()
            })
        }
        // Inside a box a letter is only a letter, unless the "box" is a highlighted word of a menu.
        Press::Typed(_) => match bad {
            Some(a) => Some(said(a)),
            _ if frame.here(table).is_none() => frame.highlight(table).filter(|w| words::dangerous(w)),
            _ => lit(),
        },
    }
}

fn said(a: &Asks) -> String {
    if a.judged == Judged::Unknown { format!("a question we have no words for: {}", a.words) } else { a.words.clone() }
}

/// A word that says yes, on its own or in a row of answers: what does the dialog around it ask?
fn yes(frame: &Frame, table: &Table, (row, col): (usize, usize), word: &str) -> Option<String> {
    let dialog = frame.dialog(table, row, col);
    match words::judge(&dialog, "") {
        Judged::Danger => dialog.into_iter().find(|l| words::dangerous(l)),
        Judged::Unknown => Some(format!("a question we have no words for, with the answer {}", word.trim())),
        Judged::Harmless => None,
    }
}

fn same(a: char, b: char) -> bool {
    a.to_uppercase().eq(b.to_uppercase())
}
