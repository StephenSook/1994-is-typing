//! May this key be pressed on this screen? What protects the shop is that the learner works on a throw-away copy. This rule protects the
//! copy, and it is simple and closed, because nobody can read every screen right.
//!
//! When a dangerous word stands anywhere on the screen, only the keys of a short list go in. For every other key a person has to say yes
//! to this key on this exact screen. Nobody tries to find out which key the word belongs to. Without such a word a question of the
//! program still needs its answer: an unknown question gets none until a person read it.

use super::look::{Around, Asks, At, Frame};
use super::words::{self, Judged, Role};
use contract::Rows;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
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
        let (f, rest, once) = bare(frame, table, around, going);
        let among = |all: &[super::look::Told], once| {
            let screen = rest.as_ref().map(|r| hash(&f, r, around, once));
            all.iter().any(|t| Some(&t.question) == screen.as_ref() && t.answer == name)
        };
        among(&around.told, once) || once && among(&around.said, false)
    };
    // The word itself can be a part of what a person typed.
    (!safe && !said()).then(|| word(&around.private.frame(&theirs, table)).map_or("a word on a hidden place".into(), |_| found))
}

/// Takes the digits out of these times. What stands between and behind them stays.
fn blank(f: &mut Frame, times: &[At]) {
    for (r, c, n) in times {
        f.cells[r * Rows::COLS + c..r * Rows::COLS + c + n].iter_mut().filter(|b| b.is_ascii_digit()).for_each(|b| *b = b' ');
    }
}

/// The same screen, but for the digits of a time and the cursor?
fn same(a: &Frame, b: &Frame, table: &Table) -> bool {
    let bare = |f: &Frame| {
        let mut f = f.clone();
        let times = f.times(table);
        blank(&mut f, &times);
        f.cells
    };
    a.whole() && b.whole() && a.rows == b.rows && a.colours == b.colours && bare(a) == bare(b)
}

/// The clocks of this screen, which are the times that were seen going on since the last key, and the one place where the cursor rests.
/// A clock can take the cursor along, so a place on a clock or right beside it is no rest. Nobody knows the place when there is none, or
/// when there is more than one: the order of two places can be the only thing that shows the chosen line.
fn rest(frame: &Frame, table: &Table, around: &Around) -> (Vec<At>, Option<(usize, usize)>) {
    let here: Vec<&Frame> = around.since.iter().filter(|s| same(s, frame, table)).chain([frame]).collect();
    let cell = |s: &Frame, (r, c, n): At| s.cells[r * Rows::COLS + c..r * Rows::COLS + c + n].to_vec();
    let clocks: Vec<At> = frame.times(table).into_iter().filter(|t| here.iter().any(|s| cell(s, *t) != cell(frame, *t))).collect();
    let on = |at: (usize, usize)| clocks.iter().any(|(r, c, n)| at.0 == *r && (c.saturating_sub(1)..=c + n).contains(&at.1));
    let mut places = here.iter().map(|s| s.cursor).filter(|at| !on(*at));
    let one = places.next().filter(|first| places.all(|at| at == *first));
    (clocks, one)
}

/// Did nothing but a clock move since the last key, and the cursor only between this clock and one place? A person is asked only about
/// such a screen.
pub fn calm(frame: &Frame, table: &Table, around: &Around) -> bool {
    around.since.iter().all(|f| same(f, frame, table)) && rest(frame, table, around).1.is_some()
}

/// The name of exactly this screen: every cell, every colour and the one place where the cursor rests. Without such a place there is no
/// name. Our own values are left out, each one only while its box shows exactly what we typed. Nothing else is left out unless it was seen
/// changing by itself, on this very screen since the last key, and it is a clock: then its digits do not count.
///
/// A name that is made from a password could be used to find the password. So when a private text can stand on the screen, a secret of this
/// run goes into the name. Then the name holds for this run only, and `true` says so: a yes of an earlier run never counts for such a screen.
pub fn screen(frame: &Frame, table: &Table, around: &Around, going: Option<Going>) -> (String, bool) {
    let (f, rest, once) = bare(frame, table, around, going);
    (rest.map_or(String::new(), |r| hash(&f, &r, around, once)), once)
}

/// The window over the form, as the smallest rectangle around every letter and colour that changed since the form was last seen alone:
/// first and last row, first and last column.
fn window(frame: &Frame, under: &Frame) -> Option<(usize, usize, usize, usize)> {
    let changed = |i: &usize| frame.cells[*i] != under.cells[*i] || frame.colours[*i] != under.colours[*i];
    let all = || (0..frame.cells.len()).filter(changed);
    let (top, bottom) = (all().next()? / Rows::COLS, all().next_back()? / Rows::COLS);
    Some((top, bottom, all().map(|i| i % Rows::COLS).min()?, all().map(|i| i % Rows::COLS).max()?))
}

/// The first line, the last line, the first column and the last column of a window.
type Corners = (usize, usize, usize, usize);

/// Our own text that still looks out on the left of a window, as places. Such a cell did not change, it stands outside of the window, and
/// its whole box was proven to hold our text before. What stands on the right of the window counts as screen.
fn beside(frame: &Frame, around: &Around) -> Option<(Corners, Vec<At>)> {
    let under = around.under.as_ref().filter(|u| u.screen.whole() && u.screen.rows == frame.rows && frame.whole())?;
    let window = window(frame, &under.screen)?;
    let (top, bottom, left, right) = window;
    let covered = |b: &&At| b.0 <= bottom && b.0 >= top && b.1 < left && b.1 + b.2 > left && b.1 <= right && b.1 + b.2 <= Rows::COLS;
    let free = |(r, c, n): &At| frame.cursor.0 != *r || !(*c..c + n).contains(&frame.cursor.1);
    let places: Vec<At> = under.ours.iter().filter(covered).map(|(r, c, _)| (*r, *c, left - c)).filter(free).collect();
    (!places.is_empty()).then_some((window, places))
}

/// The screen without what does not count, the words for the rest of its name, or none when it can have no name, and whether it can show a
/// private text.
fn bare(frame: &Frame, table: &Table, around: &Around, going: Option<Going>) -> (Frame, Option<String>, bool) {
    let mut f = without(frame, going);
    let (clocks, mut place) = rest(frame, table, around);
    // A cursor in a box with a text of ours stands at its end. That counts as the place where it stood before.
    let mut back = |(r, c, n): At, to| place = place.map(|at| if at.0 == r && (c..=c + n).contains(&at.1) { to } else { at });
    if let Some((at, _)) = going {
        back(at, f.cursor);
    }
    for (r, c, n) in around.ours.iter().copied().filter(|b| b.0 < frame.rows && b.1 + b.2 <= Rows::COLS) {
        f.cells[r * Rows::COLS + c..r * Rows::COLS + c + n].fill(b' ');
        back((r, c, n), (r, c));
    }
    let beside = beside(frame, around);
    for (r, c, n) in beside.iter().flat_map(|b| &b.1) {
        f.cells[r * Rows::COLS + c..r * Rows::COLS + c + n].fill(b' ');
    }
    let once = around.private.on(&f, table, going.map(|g| g.0));
    // Without a place there is no name at all, so no yes can belong to it.
    let place = place.filter(|_| !once || !around.private.salt.is_empty());
    blank(&mut f, &clocks);
    let rest = place.map(|p| format!("{p:?}{}", beside.map_or(String::new(), |b| format!(" {:?}", b.0))));
    (f, rest, once)
}

fn hash(f: &Frame, place: &str, around: &Around, once: bool) -> String {
    let mut all = Sha256::new();
    let salt = if once { around.private.salt.as_bytes() } else { &[] };
    for part in [salt, f.cells.as_slice(), &f.colours, place.as_bytes()] {
        all.update(part.len().to_le_bytes());
        all.update(part);
    }
    text::raw_hex(&all.finalize()[..16])
}

/// The name of a form: every cell and colour outside its boxes, wherever the cursor is. Only a clock that was seen going on is left out.
/// `outside`: the screen with its boxes as they were when it opened, `now`: the screen as it is.
pub fn form_name(outside: &Frame, now: &Frame, table: &Table, around: &Around) -> (String, bool) {
    let once = around.private.on(outside, table, None);
    if once && around.private.salt.is_empty() {
        return (String::new(), once);
    }
    let mut f = outside.clone();
    blank(&mut f, &rest(now, table, around).0);
    (hash(&f, "a form", around, once), once)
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
            // A key that the screen calls OK or Yes, or that leaves or takes away, is an answer: to the question it stands in, and to every
            // open one. A key can have many words, and a person answered with one of them.
            let mut places: BTreeMap<(usize, usize), (bool, Vec<String>)> = BTreeMap::new();
            for s in frame.every_key(table).into_iter().filter(|s| s.key == *name) {
                let yes = words::says_yes(&s.word);
                if yes || matches!(s.role, Role::Danger | Role::Leave) && !SAFE.contains(&name.as_str()) {
                    let place = places.entry(s.at).or_default();
                    place.0 |= yes;
                    place.1.push(s.word);
                }
            }
            let unsaid = |q: &Asks, all: &[String]| all.iter().map(|w| may_answer(q, Some(w), around)).min().flatten();
            let named = places.iter().find_map(|(at, (yes, said))| {
                let here = yes.then(|| frame.question_at(table, around, *at));
                here.iter().chain(all.iter().filter(|a| a.active)).find_map(|q| unsaid(q, said))
            });
            named.or_else(|| open.find_map(|a| may_answer(a, a.chosen.as_deref(), around)).filter(|_| name == "Enter"))
        }
        Press::Command(c) => open.find_map(|a| may_answer(a, Some(&c.to_string()), around)),
        Press::Typed(_) => open.find_map(|a| may_answer(a, None, around)),
    }
}
