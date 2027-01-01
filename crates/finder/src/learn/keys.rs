//! May this key be pressed on this screen? What protects the shop is that the learner works on a throw-away copy. This rule protects the
//! copy, and it does not read words: nobody can read every screen right.
//!
//! By itself the learner presses only keys that move the cursor, and types letters that it made up, each one only inside a place that was
//! proven to be a box at that moment. Every other key was given by a person for the way to the form, or a person said yes to exactly this
//! key on exactly this screen. The words of the screen only make the question louder.

use super::look::{Around, At, Frame};
use super::place::{Form, shows};
use super::words;
use contract::Rows;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use text::Table;

const COLS: usize = Rows::COLS;

/// A key by its name ("Enter", "F2"), or one letter as a command, or one letter typed inside a box.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Press {
    Key(String),
    Command(char),
    Typed(char),
}

/// These only move the cursor.
const FREE: [&str; 5] = ["Up", "Down", "Left", "Right", "Tab"];

impl Press {
    /// How a person allows it.
    pub fn name(&self) -> String {
        match self {
            Press::Key(name) => name.clone(),
            Press::Command(c) => format!("={c}"),
            Press::Typed(_) => "text".into(),
        }
    }

    pub fn free(&self) -> bool {
        matches!(self, Press::Key(k) if FREE.contains(&k.as_str()))
    }
}

/// One yes of a person.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Yes {
    pub screen: String,
    pub key: String,
    /// Where a clock was seen going on, on this very screen.
    #[serde(default)]
    pub clocks: Vec<At>,
}

/// A proven box, the screens before and after a text went into it, and the text.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Filled {
    pub at: At,
    pub start: Frame,
    pub done: Frame,
    pub typed: String,
}

/// Takes the digits out of these times. What stands between and behind them stays.
fn blank(f: &mut Frame, times: &[At]) {
    for (r, c, n) in times {
        f.cells[r * COLS + c..r * COLS + c + n].iter_mut().filter(|b| b.is_ascii_digit()).for_each(|b| *b = b' ');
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

/// The clocks of this screen, and the one place where the cursor rests. A clock is a time that was seen going on since the last key, or
/// that stands where a clock was seen going on when a person allowed a key on this very screen: `known`.
/// A clock can take the cursor along, so a place on a clock or right beside it is no rest. Nobody knows the place when there is none, or
/// when there is more than one: the order of two places can be the only thing that shows the chosen line.
fn rest(frame: &Frame, table: &Table, around: &Around, known: &[At]) -> (Vec<At>, Option<(usize, usize)>) {
    let here: Vec<&Frame> = around.since.iter().filter(|s| same(s, frame, table)).chain([frame]).collect();
    let cell = |s: &Frame, (r, c, n): At| s.cells[r * COLS + c..r * COLS + c + n].to_vec();
    let goes_on = |t: &At| known.contains(t) || here.iter().any(|s| cell(s, *t) != cell(frame, *t));
    let clocks: Vec<At> = frame.times(table).into_iter().filter(goes_on).collect();
    let on = |at: (usize, usize)| clocks.iter().any(|(r, c, n)| at.0 == *r && (c.saturating_sub(1)..=c + n).contains(&at.1));
    let mut places = here.iter().map(|s| s.cursor).filter(|at| !on(*at));
    let one = places.next().filter(|first| places.all(|at| at == *first));
    (clocks, one)
}

/// What a person sees in the list of open keys, and how a yes is written down.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Open {
    /// The name of exactly this screen. Empty: it has no name, and nobody can be asked.
    pub screen: String,
    /// The times on it that were seen going on. They belong to the name.
    pub clocks: Vec<At>,
    /// The name holds for this run only, because a text that a person typed can stand on the screen.
    pub once: bool,
    /// Nothing but a clock moved since the last key. Nobody is asked about any other screen.
    pub calm: bool,
    /// What a person typed on the way is hidden in these.
    pub lines: Vec<String>,
    pub cursor: (usize, usize),
    /// What the learner does right now.
    pub step: String,
    /// Where the screen speaks of a danger. It makes the question louder and decides nothing.
    pub labels: Vec<String>,
}

/// Did a person say yes to exactly this key on exactly this screen? `at`: the proven box that the cursor is in.
pub fn allowed(frame: &Frame, table: &Table, press: &Press, around: &Around, form: &Form, at: Option<At>) -> Result<(), Box<Open>> {
    let name = press.name();
    let mut yes = around.yes.iter().filter(|y| y.key == name);
    if yes.any(|y| {
        names(frame, table, around, form, at, &y.clocks).is_some_and(|n| n.plain == y.screen || n.once.as_ref() == Some(&y.screen))
    }) {
        return Ok(());
    }
    let (clocks, _) = rest(frame, table, around, &[]);
    let named = names(frame, table, around, form, at, &[]);
    let shown = around.private.frame(frame, table);
    Err(Box::new(Open {
        calm: named.is_some() && around.since.iter().all(|f| same(f, frame, table)),
        once: named.as_ref().is_some_and(|n| n.once.is_some()),
        screen: named.map(|n| n.once.unwrap_or(n.plain)).unwrap_or_default(),
        clocks,
        lines: (0..shown.rows).map(|r| shown.line(table, r)).collect(),
        cursor: shown.cursor,
        step: around.step.clone(),
        labels: labels(&shown, table),
    }))
}

/// Both names of a screen. `once` is there when a private text can stand on it: a name that is made from a password could be used to find
/// the password, so then a secret of this run goes into it, and only that name leaves this file.
struct Names {
    plain: String,
    once: Option<String>,
}

/// The name of exactly this screen: every cell, every colour and the one place where the cursor rests. Without such a place there is no
/// name. Two things are left out and nothing else: what we typed into a proven box, while the box shows it, and the digits of a clock.
/// A box counts as it was when the form opened. `at`: the proven box that the cursor is in. Every box of the form gives the same name, as
/// long as the program lights them all in the same colours: those go into the name, without the place. So does the step of the work.
fn names(frame: &Frame, table: &Table, around: &Around, form: &Form, at: Option<At>, known: &[At]) -> Option<Names> {
    let (clocks, place) = rest(frame, table, around, known);
    // The first screen of the form on which this box stood already, with the same colours. So the walk and every later copy give one name.
    let opened = |at: At, like: &Frame| {
        let all = || form.opened.iter().filter(|o| o.whole() && o.rows == frame.rows && on_screen(frame, at) && on_screen(like, at));
        all().find(|o| colours(o, at) == colours(like, at)).or(all().next_back())
    };
    let mut f = frame.clone();
    for b in around.boxes.iter().filter(|b| b.start.whole() && b.start.rows == frame.rows && on_screen(frame, b.at)) {
        let then = opened(b.at, &b.start).unwrap_or(&b.start);
        let colours = |f: &Frame| colours(f, b.at).to_vec();
        // The colour of an empty box, or the one that it gets while the cursor is in it. Any other colour is another screen.
        let quiet = [then, &b.start, &b.done].iter().any(|o| colours(o) == colours(frame));
        if shows(&b.start, frame, table, b.at, &b.typed) {
            put(&mut f, then, b.at);
            // The shadow of a window lies on it, or a bar. The text is still ours, and the colour stays in the name.
            if !quiet {
                recolour(&mut f, frame, b.at);
            }
        }
    }
    if let Some(at) = at {
        let like = around.boxes.iter().find(|b| b.at == at && b.start.whole()).map_or(frame, |b| &b.start);
        if let Some(then) = opened(at, like) {
            put(&mut f, then, at);
        }
    }
    // While the cursor waits in a proven box, what changed is that box and no window over the form.
    let beside = if at.is_none() { beside(frame, around) } else { None };
    for (r, c, n) in beside.iter().flat_map(|b| &b.1) {
        f.cells[r * COLS + c..r * COLS + c + n].fill(b' ');
    }
    let private = around.private.on(&f, table, None);
    blank(&mut f, &clocks);
    let place = match at {
        Some(at) => {
            let mut lit = colours(frame, at).to_vec();
            lit.dedup();
            format!("in a box with the colours {lit:?}")
        }
        None => format!("{:?}", place?),
    };
    let place = format!("{} {place}{}", around.step, beside.map_or(String::new(), |b| format!(" {:?}", b.0)));
    if private && around.private.salt.is_empty() {
        return None;
    }
    let salt = around.private.salt.as_bytes();
    Some(Names { plain: hash(&f, &place, &[]), once: private.then(|| hash(&f, &place, salt)) })
}

fn colours(f: &Frame, (r, c, n): At) -> &[u8] {
    &f.colours[r * COLS + c..r * COLS + c + n]
}

fn on_screen(f: &Frame, (r, c, n): At) -> bool {
    r < f.rows && c + n <= COLS
}

/// The colours of this place as they are on another screen.
fn recolour(f: &mut Frame, now: &Frame, (r, c, n): At) {
    let place = r * COLS + c..r * COLS + c + n;
    f.colours[place.clone()].copy_from_slice(&now.colours[place]);
}

/// This place as it was on another screen.
fn put(f: &mut Frame, then: &Frame, (r, c, n): At) {
    let place = r * COLS + c..r * COLS + c + n;
    f.cells[place.clone()].copy_from_slice(&then.cells[place.clone()]);
    f.colours[place.clone()].copy_from_slice(&then.colours[place]);
}

/// The window over the form, as the smallest rectangle around every letter and colour that changed since the form was last seen alone:
/// first and last row, first and last column.
fn window(frame: &Frame, under: &Frame) -> Option<(usize, usize, usize, usize)> {
    let changed = |i: &usize| frame.cells[*i] != under.cells[*i] || frame.colours[*i] != under.colours[*i];
    let all = || (0..frame.cells.len()).filter(changed);
    let (top, bottom) = (all().next()? / COLS, all().next_back()? / COLS);
    Some((top, bottom, all().map(|i| i % COLS).min()?, all().map(|i| i % COLS).max()?))
}

/// The first line, the last line, the first column and the last column of a window.
type Corners = (usize, usize, usize, usize);

/// Our own text that still looks out on the left and on the right of a window, as places. Such a cell stands outside of the rectangle
/// around all that changed, so it is as it was, and its whole box was proven to hold our text before.
fn beside(frame: &Frame, around: &Around) -> Option<(Corners, Vec<At>)> {
    let under = around.under.as_ref().filter(|u| u.screen.whole() && u.screen.rows == frame.rows && frame.whole())?;
    let window = window(frame, &under.screen)?;
    let (top, bottom, left, right) = window;
    let covered = |b: &&At| b.0 <= bottom && b.0 >= top && b.1 <= right && b.1 + b.2 > left && b.1 + b.2 <= COLS;
    let free = |(r, c, n): &At| *n > 0 && (frame.cursor.0 != *r || !(*c..c + n).contains(&frame.cursor.1));
    let sides = |(r, c, n): &At| [(*r, *c, left.saturating_sub(*c)), (*r, right + 1, (c + n).saturating_sub(right + 1))];
    let places: Vec<At> = under.ours.iter().filter(covered).flat_map(sides).filter(free).collect();
    (!places.is_empty()).then_some((window, places))
}

fn hash(f: &Frame, place: &str, salt: &[u8]) -> String {
    let mut all = Sha256::new();
    for part in [salt, f.cells.as_slice(), &f.colours, place.as_bytes()] {
        all.update(part.len().to_le_bytes());
        all.update(part);
    }
    text::raw_hex(&all.finalize()[..16])
}

/// The words of the screen that hold a danger, for the person who is asked.
pub fn labels(frame: &Frame, table: &Table) -> Vec<String> {
    let mut got: Vec<String> = Vec::new();
    for row in 0..frame.rows {
        let line = frame.line(table, row);
        for part in line.split(super::look::border).flat_map(|p| p.split("  ")).map(str::trim) {
            if words::anywhere(part).is_none() {
                continue;
            }
            // `F7-select DEL-delete` is two keys, and only one is the danger. Other words stay together.
            let key = |w: &&str| words::anywhere(w).is_some() && w.trim_matches(|c: char| !c.is_alphanumeric()).contains(['-', '=', ':']);
            let keys: Vec<&str> = part.split(' ').filter(key).collect();
            let label = if keys.is_empty() { part.trim_matches(['[', ']', ' ']).to_owned() } else { keys.join(" ") };
            if !got.contains(&label) {
                got.push(label);
            }
        }
    }
    got
}
