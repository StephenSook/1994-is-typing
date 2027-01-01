//! May this key be pressed on this screen? What protects the shop is that the learner works on a throw-away copy. This rule protects the
//! copy, and it is simple and closed, because nobody can read every screen right.
//!
//! When a dangerous word stands anywhere on the screen, only the keys of a short list go in. For every other key a person has to say yes
//! to this key on this exact screen. Nobody tries to find out which key the word belongs to. Without such a word a question of the
//! program still needs its answer: an unknown question gets none until a person read it.

use super::look::{Around, Asks, At, Frame};
use super::words::{self, Judged};
use contract::Rows;
use sha2::{Digest, Sha256};
use text::Table;

/// A key by its name ("Enter", "F2"), or one letter as a command, or one letter typed inside a box.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Press {
    Key(String),
    Command(char),
    Typed(char),
}

/// These only move the cursor or leave.
const SAFE: [&str; 6] = ["Esc", "Up", "Down", "Left", "Right", "Tab"];

impl Press {
    /// How a person allows it.
    fn name(&self) -> String {
        match self {
            Press::Key(name) => name.clone(),
            Press::Command(c) => format!("={c}"),
            Press::Typed(_) => "text".into(),
        }
    }
}

/// The dangerous word that keeps this key out, when nobody allowed the key here. `at`: the box that our own text is going into. What stands in
/// it is ours, letter for letter, and no word of the program.
pub fn needs_a_yes(frame: &Frame, table: &Table, press: &Press, around: &Around, at: Option<At>) -> Option<String> {
    let mut theirs = frame.clone();
    if let Some((r, c, n)) = at.filter(|b| b.0 < frame.rows && b.1 + b.2 <= Rows::COLS) {
        theirs.cells[r * Rows::COLS + c..r * Rows::COLS + c + n].fill(b' ');
    }
    let word = |f: &Frame| (0..f.rows).find_map(|r| words::anywhere(&f.line(table, r)));
    let found = word(&theirs)?;
    let name = press.name();
    let safe = matches!(press, Press::Key(k) if SAFE.contains(&k.as_str()));
    let said = || {
        let screen = screen(frame, table, around, at);
        around.told.iter().any(|t| t.question == screen && t.answer == name)
    };
    // The word itself can be a part of what a person typed.
    (!safe && !said()).then(|| word(&around.private.frame(&theirs, table)).map_or("a word on a hidden place".into(), |_| found))
}

/// The name of exactly this screen: every cell, every colour and the cursor. Only our own values in their boxes, a clock and what a person
/// typed are left out: a name that is made from a password could be used to find the password.
pub fn screen(frame: &Frame, table: &Table, around: &Around, at: Option<At>) -> String {
    let frame = &around.private.frame(frame, table);
    let (mut cells, mut cursor) = (frame.cells.clone(), frame.cursor);
    for i in frame.clock(table, around) {
        cells[i] = b' ';
    }
    for (r, c, n) in around.ours.iter().chain(&around.private.places).copied().chain(at).filter(|b| b.0 < frame.rows && b.1 + b.2 <= Rows::COLS) {
        cells[r * Rows::COLS + c..r * Rows::COLS + c + n].fill(b' ');
        if cursor.0 == r && (c..=c + n).contains(&cursor.1) {
            cursor.1 = c;
        }
    }
    let mut all = Sha256::new();
    for part in [cells.as_slice(), &frame.colours, format!("{cursor:?}").as_bytes()] {
        all.update(part.len().to_le_bytes());
        all.update(part);
    }
    text::raw_hex(&all.finalize()[..16])
}

/// The one place that lets an answer pass. `answer` is what is said: a letter, the chosen word, or nothing when nobody can see it.
fn may_answer(a: &Asks, answer: Option<&str>, around: &Around) -> Option<String> {
    let is = |x: &str| answer.is_some_and(|y| words::plain(y.trim()) == words::plain(x.trim()));
    let told = || around.told.iter().any(|t| t.question == a.text && is(&t.answer));
    (a.judged == Judged::Unknown && !told()).then(|| a.text.clone())
}

/// The question that this key would answer, and that a person must read first.
pub fn unread(frame: &Frame, table: &Table, press: &Press, around: &Around) -> Option<String> {
    let all = frame.questions(table, around);
    let mut open = all.iter().filter(|a| a.active);
    match press {
        Press::Key(name) => {
            // A key that the screen calls OK or Yes is an answer, to the question it stands in.
            let shown = frame.keys(table).into_iter().filter(|s| s.key == *name && words::says_yes(&s.word));
            let named = shown.map(|s| (frame.question_at(table, around, s.at), s.word)).find_map(|(q, w)| may_answer(&q, Some(&w), around));
            named.or_else(|| open.find_map(|a| may_answer(a, a.chosen.as_deref(), around)).filter(|_| name == "Enter"))
        }
        Press::Command(c) => open.find_map(|a| may_answer(a, Some(&c.to_string()), around)),
        Press::Typed(_) => open.find_map(|a| may_answer(a, None, around)),
    }
}
