//! May this key be pressed on this screen? The one gate before every key. It says why not, in the screen's own words.

use super::{look::Frame, words};
use text::Table;

/// A key by its name ("Enter", "F2"), or one letter as a command, or one letter typed inside a box.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Press {
    Key(String),
    Command(char),
    Typed(char),
}

/// None: go on. Some: the words of the screen that call this key a danger.
pub fn refused(frame: &Frame, table: &Table, press: &Press) -> Option<String> {
    let asks = frame.asks(table);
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
            asks.filter(|a| a.danger).map(|a| a.words).or_else(lit)
        }
        Press::Command(c) => {
            if let Some(a) = asks {
                // No to a danger is the safe answer. Yes is not.
                return (a.danger && !same(*c, a.no)).then_some(a.words);
            }
            frame.danger_letters(table).into_iter().find(|(first, _)| same(*first, *c)).map(|(_, words)| words)
        }
        // Inside a box a letter is only a letter, unless the "box" is a highlighted word of a menu.
        Press::Typed(_) => match asks {
            Some(a) if a.danger => Some(a.words),
            _ if frame.here(table).is_none() => frame.highlight(table).filter(|w| words::dangerous(w)),
            _ => lit(),
        },
    }
}

fn same(a: char, b: char) -> bool {
    a.to_uppercase().eq(b.to_uppercase())
}
