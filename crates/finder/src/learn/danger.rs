//! May this key be pressed on this screen? The one gate before every key. It says why not, in the screen's own words.
//!
//! Every way to answer a question (a letter, Enter, a key that the screen calls OK) ends in `may_answer`. It is closed by default:
//! a Yes needs a question that is harmless by its own words, and an unknown question gets no answer at all until a person read it.

use super::look::{Around, Asks, Frame};
use super::words::{self, Judged};
use text::Table;

/// A key by its name ("Enter", "F2"), or one letter as a command, or one letter typed inside a box.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Press {
    Key(String),
    Command(char),
    Typed(char),
}

/// The one place that lets an answer pass. `answer` is what is said: a letter, the chosen word, or nothing when nobody can see it.
fn may_answer(a: &Asks, answer: Option<&str>, around: &Around) -> Option<String> {
    let is = |x: &str| answer.is_some_and(|y| words::plain(y.trim()) == words::plain(x.trim()));
    let no = a.no.is_some_and(|n| is(&n.to_string()))
        || answer.is_some_and(|w| words::only_answers(w) && words::says_no(w) && !words::says_yes(w));
    match a.judged {
        Judged::Harmless => None,
        Judged::Danger if no => None,
        Judged::Danger => Some(a.text.clone()),
        Judged::Unknown if around.told.iter().any(|t| t.question == a.text && is(&t.answer)) => None,
        Judged::Unknown => Some(format!("a person must read this question: {}", a.text)),
    }
}

/// None: go on. Some: the words of the screen that stop this key.
pub fn refused(frame: &Frame, table: &Table, press: &Press, around: &Around) -> Option<String> {
    let all = frame.questions(table, around);
    let mut open = all.iter().filter(|a| a.active || a.near);
    match press {
        Press::Key(name) => {
            let danger = |w: &str| if name == "Esc" { words::dangerous_leaving(w) } else { words::dangerous(w) };
            let shown: Vec<_> = frame.keys(table).into_iter().filter(|s| s.key == *name).collect();
            if let Some(s) = shown.iter().find(|s| danger(&s.word)) {
                return Some(format!("{}: {}", s.key, s.word));
            }
            // A key that the screen calls OK or Yes is an answer, to the question it stands in.
            let named = shown
                .iter()
                .filter(|s| words::says_yes(&s.word))
                .find_map(|s| may_answer(&frame.question_at(table, around, s.at), Some(&s.word), around));
            if named.is_some() || name != "Enter" {
                return named;
            }
            // A highlight can lie about what Enter takes, so Enter never answers a dangerous question, not even with No.
            open.find_map(|a| may_answer(a, a.chosen.as_deref().filter(|_| a.judged != Judged::Danger), around))
                .or_else(|| frame.highlight(table).filter(|w| words::dangerous(w)))
        }
        Press::Command(c) => {
            if all.iter().any(|a| a.active || a.near) {
                return open.find_map(|a| may_answer(a, Some(&c.to_string()), around));
            }
            frame.danger_letters(table).into_iter().find(|(first, _)| same(*first, *c)).map(|(_, words)| words)
        }
        // Inside a box a letter is only a letter, unless the "box" is a highlighted word of a menu, or the place for an answer.
        Press::Typed(_) => {
            open.find_map(|a| may_answer(a, None, around)).or_else(|| frame.highlight(table).filter(|w| words::dangerous(w)))
        }
    }
}

pub(super) fn same(a: char, b: char) -> bool {
    a.to_uppercase().eq(b.to_uppercase())
}
