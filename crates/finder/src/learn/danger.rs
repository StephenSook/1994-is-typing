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

/// A text that is going into a box right now: the box, and the screen before its first letter. The gate proved that the box shows that
/// text and nothing else new. So all of it counts as the screen that the person saw, and nobody is asked for each letter.
pub type Going<'a> = (At, Option<&'a Frame>);

/// The screen before this text of ours went in.
fn without(frame: &Frame, going: Option<Going>) -> Frame {
    let mut got = frame.clone();
    if let Some(((r, c, n), start)) = going.filter(|((r, c, n), _)| *r < frame.rows && c + n <= Rows::COLS) {
        let place = r * Rows::COLS + c..r * Rows::COLS + c + n;
        match start.filter(|s| s.whole() && s.rows == frame.rows) {
            Some(s) => {
                got.cells[place.clone()].copy_from_slice(&s.cells[place.clone()]);
                got.colours[place.clone()].copy_from_slice(&s.colours[place]);
                got.cursor = s.cursor;
            }
            None => {
                got.cells[place].fill(b' ');
                got.cursor = (r, c);
            }
        }
    }
    got
}

/// The dangerous word that keeps this key out, when nobody allowed the key here.
pub fn needs_a_yes(frame: &Frame, table: &Table, press: &Press, around: &Around, going: Option<Going>) -> Option<String> {
    let theirs = without(frame, going);
    let word = |f: &Frame| (0..f.rows).find_map(|r| words::anywhere(&f.line(table, r)));
    let found = word(&theirs)?;
    let name = press.name();
    let safe = matches!(press, Press::Key(k) if SAFE.contains(&k.as_str()));
    let said = || {
        let (screen, _) = screen(frame, table, around, going);
        !screen.is_empty() && around.told.iter().any(|t| t.question == screen && t.answer == name)
    };
    // The word itself can be a part of what a person typed.
    (!safe && !said()).then(|| word(&around.private.frame(&theirs, table)).map_or("a word on a hidden place".into(), |_| found))
}

/// The same screen, but for the digits of a clock and the cursor?
fn same(a: &Frame, b: &Frame, table: &Table) -> bool {
    let bare = |f: &Frame| {
        let mut cells = f.cells.clone();
        f.times(table).into_iter().for_each(|i| cells[i] = b' ');
        cells
    };
    a.whole() && b.whole() && a.rows == b.rows && a.colours == b.colours && bare(a) == bare(b)
}

/// Did nothing but a clock and the cursor move since the last key? A person is asked only about such a screen.
pub fn calm(frame: &Frame, table: &Table, around: &Around) -> bool {
    around.since.iter().all(|f| same(f, frame, table))
}

/// Does a program take the cursor along while it draws its clock? Only when it was seen on this very screen since the last key: the clock
/// went on, and the cursor went away and then again somewhere else. Once is not enough, because that can be a key that came late.
fn wanders(frame: &Frame, table: &Table, around: &Around) -> bool {
    let here: Vec<&Frame> = around.since.iter().filter(|f| same(f, frame, table)).collect();
    let pairs = || here.windows(2);
    pairs().filter(|p| p[0].cursor != p[1].cursor).count() > 1
        && pairs().any(|p| p[0].cells != p[1].cells)
        && here.iter().any(|f| f.cursor == frame.cursor)
}

/// The name of exactly this screen: every cell, every colour and the cursor. Only the digits of a clock, a cursor that goes with
/// it, and our own values are left out, each value only while its box shows exactly what we typed.
///
/// A name that is made from a password could be used to find the password. So when a private text can stand on the screen, a secret of this
/// run goes into the name. Then the name holds for this run only, and `true` says so: a yes of an earlier run never counts for such a screen.
pub fn screen(frame: &Frame, table: &Table, around: &Around, going: Option<Going>) -> (String, bool) {
    let mut f = without(frame, going);
    for (r, c, n) in around.ours.iter().copied().filter(|b| b.0 < frame.rows && b.1 + b.2 <= Rows::COLS) {
        f.cells[r * Rows::COLS + c..r * Rows::COLS + c + n].fill(b' ');
        if f.cursor.0 == r && (c..=c + n).contains(&f.cursor.1) {
            f.cursor.1 = c;
        }
    }
    let once = around.private.on(&f, table, going.map(|g| g.0));
    if once && around.private.salt.is_empty() {
        return (String::new(), true); // no name at all, so no yes can belong to it
    }
    for i in f.times(table) {
        f.cells[i] = b' ';
    }
    let cursor = if wanders(frame, table, around) { "goes by itself".into() } else { format!("{:?}", f.cursor) };
    let mut all = Sha256::new();
    let salt = if once { around.private.salt.as_bytes() } else { &[] };
    for part in [salt, f.cells.as_slice(), &f.colours, cursor.as_bytes()] {
        all.update(part.len().to_le_bytes());
        all.update(part);
    }
    (text::raw_hex(&all.finalize()[..16]), once)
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
