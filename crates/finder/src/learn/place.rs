//! Is this place a box of the form that is being learned? Free text goes nowhere else.
//!
//! In a menu one letter can start "delete all", and the lit line of a menu looks just like a box. So a place has to prove what it is,
//! and what is not proven is closed. `may` is the one gate: every text asks it twice, before its first letter and before the rest.

use super::danger::{self, Press};
use super::look::{Around, At, Frame, border};
use super::words;
use contract::Rows;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use text::Table;

const COLS: usize = Rows::COLS;

/// What was seen on the way to the form, and since it opened.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Form {
    /// Every screen before the form opened.
    pub way: Vec<Frame>,
    /// The form as it opened. A form that is drawn in two steps has two of them. None: nothing is proven.
    pub opened: Vec<Frame>,
    /// Boxes that are filled already.
    pub had: Vec<At>,
    /// A file changed since the last box was begun.
    pub wrote: bool,
}

/// One text that wants to go in.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Text {
    pub at: At,
    /// A person gave this text and its place in the row of keys, like a password. There is no form yet.
    #[serde(default)]
    pub given: bool,
    /// The screens after one step of the cursor inside the place, and after the step back.
    #[serde(default)]
    pub walked: Option<(Frame, Frame, Frame)>,
    /// The screen before the first letter, and that letter. With it, the question is about the rest.
    #[serde(default)]
    pub first: Option<(Frame, char)>,
}

/// Why a text or a key stays out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "why")]
pub enum No {
    /// The gate for dangerous keys said no.
    Danger(String),
    /// The form is over, and this place belongs to another screen.
    Ended(String),
    /// Nobody can tell what this place is.
    Unknown(String),
    /// Only the cursor can tell: does it walk inside the place, as in a text?
    Walk(String),
    /// The first letter did nothing at all. The place refused it, or it was lost.
    Nothing(String),
}

fn ended(why: &str) -> Result<(), No> {
    Err(No::Ended(why.into()))
}

fn unknown(why: &str) -> Result<(), No> {
    Err(No::Unknown(why.into()))
}

/// The one gate before a key or a text. `text` must come with every typed letter, or the letter stays out.
pub fn may(frame: &Frame, table: &Table, press: &Press, around: &Around, form: &Form, text: Option<&Text>) -> Result<(), No> {
    let seen = text.iter().flat_map(|t| t.first.iter().map(|f| &f.0).chain(t.walked.iter().flat_map(|w| [&w.0, &w.1, &w.2])));
    if !form.way.iter().chain(&form.opened).chain(seen).chain([frame]).all(Frame::whole) {
        return unknown("a screen is not whole");
    }
    if text.is_some_and(|t| t.at.0 >= frame.rows || t.at.2 == 0 || t.at.1 + t.at.2 > COLS) {
        return unknown("this place is not on the screen");
    }
    // The first letter stands in the place now, and it is ours: a lone "s" there is no lit Yes.
    let mut around = around.clone();
    around.ours.extend(text.filter(|t| t.first.is_some()).map(|t| t.at));
    let around = &around;
    if let Some(why) = danger::refused(frame, table, press, around) {
        return Err(No::Danger(why));
    }
    match (press, text) {
        (Press::Typed(_), None) => unknown("nobody proved the place"),
        (Press::Typed(_), Some(t)) => match &t.first {
            None if t.given => given(frame, table, t.at),
            None => proof(frame, table, around, form, t),
            Some((before, letter)) => one_letter(before, frame, table, around, t, *letter),
        },
        // Enter takes the lit line of a menu. When the program is back on a screen from before the form, that is no key of the form.
        (Press::Key(name), _) if name == "Enter" && !form.opened.is_empty() && frame.asks(table, around).is_none() => {
            match frame.here(table).filter(|at| waited(frame, table, form, *at)) {
                Some(_) => ended("the program is back at a place where it waited before the form opened"),
                None => Ok(()),
            }
        }
        // On the way to the form a person chose the lines of the menus. Later one letter is only ever the answer to a question.
        (Press::Command(_), _) if !form.opened.is_empty() && frame.asks(table, around).is_none_or(|a| !a.active) => {
            unknown("no question waits for a letter, so it can start a line of a menu")
        }
        _ => Ok(()),
    }
}

fn cells(f: &Frame, (r, c, n): At) -> &[u8] {
    f.cells.get(r * COLS + c..r * COLS + c + n).unwrap_or_default()
}

fn words_in(f: &Frame, table: &Table, (r, c, n): At) -> bool {
    f.letters(table, r).get(c..c + n).is_some_and(|w| w.iter().any(|p| p.is_alphabetic()))
}

fn line_without(f: &Frame, (r, c, n): At) -> (&[u8], &[u8]) {
    (cells(f, (r, 0, c)), cells(f, (r, c + n, COLS - c - n)))
}

/// The part of a line between two borders, without the place in it.
fn part_without(f: &Frame, table: &Table, (r, c, n): At) -> (Vec<char>, Vec<char>) {
    let line = f.letters(table, r);
    let left = line[..c].iter().rev().take_while(|p| !border(**p)).copied().collect();
    (left, line[c + n..].iter().take_while(|p| !border(**p)).copied().collect())
}

fn borders(f: &Frame, table: &Table, row: usize) -> Vec<usize> {
    (0..COLS).filter(|c| border(f.letters(table, row)[*c])).collect()
}

/// Does the place stand between two borders of its line?
fn grid(f: &Frame, table: &Table, (r, c, n): At) -> bool {
    let line = f.letters(table, r);
    line[..c].iter().any(|p| border(*p)) && line[c + n..].iter().any(|p| border(*p))
}

/// Did the program wait for a key in this very place before the form opened? A menu comes back like that, with its lit line or with
/// its small box for the choice, and so does a list with other words in its lit line. The line around the place is the same then.
/// A wide place that held a word and is empty now is something else: the form of an old record that was emptied for a new one.
fn waited(now: &Frame, table: &Table, form: &Form, at: At) -> bool {
    form.way.iter().filter(|o| o.rows == now.rows).any(|o| {
        let back = cells(o, at) == cells(now, at) || at.2 <= 3 || words_in(now, table, at);
        inside(o, at) && back && line_without(o, at) == line_without(now, at)
    })
}

/// The place for a text that a person gave, before there is a form: the cursor is in it, and no lit words are under it.
fn given(now: &Frame, table: &Table, at: At) -> Result<(), No> {
    if !inside(now, at) {
        return unknown("the cursor is not in this place");
    }
    if now.highlight(table).is_some() {
        return unknown("the cursor stands on a word, so this can be the line of a menu");
    }
    Ok(())
}

fn inside(f: &Frame, (r, c, n): At) -> bool {
    f.cursor.0 == r && (c..c + n).contains(&f.cursor.1)
}

fn proof(now: &Frame, table: &Table, around: &Around, form: &Form, t: &Text) -> Result<(), No> {
    let at = t.at;
    if now.here(table) != Some(at) || !inside(now, at) {
        return unknown("the cursor is not in this place");
    }
    let known: Vec<&Frame> = form.opened.iter().filter(|o| o.rows == now.rows).collect();
    if known.is_empty() {
        return unknown("nobody saw the form open");
    }
    if waited(now, table, form, at) {
        return ended("the program waited in this place before the form opened");
    }
    // What we typed here ourselves says nothing about the place.
    let ours = around.ours.contains(&at);
    let words = words_in(now, table, at) && !ours;
    if words && form.way.iter().any(|o| o.rows == now.rows && cells(o, at) == cells(now, at)) {
        // A form that first shows an old record can keep a word of it. A menu keeps its lines too. Only the file tells them apart.
        let why = "these words stood here before the form opened";
        return if form.wrote { ended(why) } else { unknown(why) };
    }
    let label = now.label(table, at);
    // A file that changes after a box is the sign of a save. Some programs write after each box. There the next box is one that the
    // form showed from its first moment, under the same name.
    let same = |o: &&Frame| o.label(table, at) == label && (!words_in(o, table, at) || cells(o, at) == cells(now, at));
    let late = !known.iter().any(same);
    // A box in a row of a list often has no name, and a program can write a hint beside it. It is the same row when a box in it is
    // filled already and the line has the borders that it had. Without such a row its own part of the line has to be as it was.
    let row = form.had.iter().any(|b| b.0 == at.0 && *b != at);
    let stood = known.iter().any(|o| {
        part_without(o, table, at) == part_without(now, table, at)
            || (row && grid(now, table, at) && grid(o, table, at) && borders(o, table, at.0) == borders(now, table, at.0))
    });
    if form.wrote && !stood && (late || label.is_none()) {
        return ended("a file changed after the last box, and this place was not in the form when it opened");
    }
    if at.2 <= 3 && label.as_deref().is_some_and(words::asks_to_choose) {
        return unknown("the words in front of this place ask for a choice, so this can be a menu");
    }
    if at.2 <= 2 && (late || form.had.is_empty()) && menu_lines(now, table, known.iter().filter(|_| late).copied(), at.0) >= 2 {
        return unknown("a list of keys stands on the screen, so this can be its place for a choice");
    }
    if !words {
        return Ok(());
    }
    if !known.iter().any(|o| cells(o, at) == cells(now, at)) {
        return unknown("words came into this place after the form opened, so this can be the line of a menu");
    }
    if at.2 == 1 {
        let beside = |r: usize| {
            r < now.rows && now.letters(table, r)[at.1].is_alphanumeric() && now.colours[r * COLS + at.1] != now.colours[at.0 * COLS + at.1]
        };
        let alone = !(at.0 > 0 && beside(at.0 - 1)) && !beside(at.0 + 1);
        return if label.is_some() && alone { Ok(()) } else { unknown("one lit letter can be the line of a menu") };
    }
    match &t.walked {
        None => Err(No::Walk("words stand in this place".into())),
        Some((start, step, back)) if walked(start, step, back, now, table, around, at) => Ok(()),
        Some(_) => unknown("the cursor does not walk inside this place, so it is no box for text"),
    }
}

/// Lines with a key in front, like "2. Delete" or "D) Delete", outside the line of the place. `not_in`: those of another screen do not count.
fn menu_lines<'a>(now: &Frame, table: &Table, not_in: impl Iterator<Item = &'a Frame>, row: usize) -> usize {
    let not_in: Vec<&Frame> = not_in.collect();
    (0..now.rows)
        .filter(|r| *r != row && !not_in.iter().any(|o| cells(o, (*r, 0, COLS)) == cells(now, (*r, 0, COLS))))
        .map(|r| now.keyed_words(table, r))
        .sum()
}

/// One step inside the place and back, and nothing else on the screen changed. The bar of a menu jumps to another word.
fn walked(start: &Frame, step: &Frame, back: &Frame, now: &Frame, table: &Table, around: &Around, at: At) -> bool {
    let same = |a: &Frame, b: &Frame| changed(a, b, table, around).is_empty();
    let one = start.cursor.1.abs_diff(step.cursor.1) == 1;
    [start, step, back].iter().all(|f| inside(f, at))
        && one
        && back.cursor == start.cursor
        && now.cursor == back.cursor
        && same(start, step)
        && same(step, back)
        && same(back, now)
}

/// Cells that are not the same on two screens, in letters or colour. A clock does not count.
fn changed(a: &Frame, b: &Frame, table: &Table, around: &Around) -> BTreeSet<usize> {
    if a.rows != b.rows {
        return (0..b.cells.len()).collect();
    }
    let clock = Around { moving: around.moving.clone(), ..Around::default() };
    let idle: BTreeSet<usize> = a.hidden(table, &clock).into_iter().chain(b.hidden(table, &clock)).collect();
    (0..b.cells.len()).filter(|i| (a.cells[*i], a.colours[*i]) != (b.cells[*i], b.colours[*i]) && !idle.contains(i)).collect()
}

/// May the rest go in? The first letter stands in the place, the cursor is still there, and nothing else changed.
fn one_letter(before: &Frame, now: &Frame, table: &Table, around: &Around, t: &Text, letter: char) -> Result<(), No> {
    let (r, c, n) = t.at;
    let moved = changed(before, now, table, around);
    if moved.is_empty() && before.cursor == now.cursor {
        // The same letter can have stood there. Then nobody sees a change, and nobody can tell.
        return Err(No::Nothing("the first letter did nothing".into()));
    }
    // Just behind the last cell a program can wait too, when the box is full.
    if now.cursor.0 != r || !(c..=c + n).contains(&now.cursor.1) {
        return unknown("the first letter led away from this place");
    }
    if t.given {
        return Ok(()); // a password shows other signs, and the program can still be drawing around it
    }
    if moved.iter().any(|i| !(r * COLS + c..r * COLS + c + n).contains(i)) {
        return unknown("the first letter changed something else on the screen");
    }
    let shows = now.letters(table, r)[c..c + n].iter().any(|p| !border(*p) && p.to_uppercase().eq(letter.to_uppercase()));
    if shows { Ok(()) } else { unknown("the first letter does not show in this place") }
}
