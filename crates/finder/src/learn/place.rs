//! Is this place a box of the form that is being learned? Free text goes nowhere else.
//!
//! The lit line of a menu looks just like a box. So a place has to prove what it is, and what is not proven is closed. `may` is the one gate, and every single letter asks it: the first one needs the proof of the place,
//! and each later one needs a screen where nothing changed but the place, which shows exactly what was typed so far.

use super::cover::{self, Cover};
use super::danger::{self, Press};
use super::look::{Around, At, Frame, border};
use super::words::{self, Judged};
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
    /// A person typed this text on the command line, like a password, and chose its place in the row of keys. There is no form yet.
    /// It is never set for a value of the record.
    #[serde(default)]
    pub given: bool,
    /// The screens after one step of the cursor inside the place, and after the step back.
    #[serde(default)]
    pub walked: Option<(Frame, Frame, Frame)>,
    /// The screen before the first letter, and all letters since then. With it, the question is about the next letter.
    /// No letters at all: the place is being emptied, key by key.
    #[serde(default)]
    pub typed: Option<(Frame, String)>,
    /// A value of the shop, and not one that we made up.
    #[serde(default)]
    pub shop: bool,
    /// The screens before and after we typed our text into this place, and the text. Only then can Backspace be ours.
    #[serde(default)]
    pub filled: Option<(Frame, Frame, String)>,
}

/// Why a text or a key stays out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case", tag = "kind", content = "why")]
pub enum No {
    /// This dangerous word stands on the screen, and no person allowed this key here. `screen` is the name of exactly this screen. `lines` and
    /// `cursor` are for the list of open keys: what a person typed is hidden there. `once`: the name holds for this run only.
    /// `calm`: nothing but a clock moved since the last key. Nobody is asked about any other screen. `labels`: where the danger stands.
    /// `kind`: a yes counts for this kind of key on the whole form, or with `alone` in this one box. Without it, for this screen only.
    Allow {
        word: Box<str>,
        screen: String,
        once: bool,
        calm: bool,
        lines: Box<[String]>,
        cursor: (usize, usize),
        labels: Box<[String]>,
        kind: Option<String>,
        alone: bool,
    },
    /// The key answers this question, and no person read it yet.
    Question(String),
    /// The form is over, and this place belongs to another screen.
    Ended(String),
    /// Nobody can tell what this place is.
    Unknown(String),
    /// Only the cursor can tell: does it walk inside the place, as in a text?
    Walk(String),
    /// The last letter did nothing at all. The place refused it, or it was lost.
    Nothing(String),
    /// The place shows something else than what was typed so far.
    Differs(String),
}

fn ended(why: &str) -> Result<(), No> {
    Err(No::Ended(why.into()))
}

fn unknown(why: &str) -> Result<(), No> {
    Err(No::Unknown(why.into()))
}

/// The one gate before a key or a text. `text` must come with every typed letter, or the letter stays out.
pub fn may(frame: &Frame, table: &Table, press: &Press, around: &Around, form: &Form, text: Option<&Text>) -> Result<(), No> {
    let seen = text.iter().flat_map(|t| {
        t.typed
            .iter()
            .map(|f| &f.0)
            .chain(t.walked.iter().flat_map(|w| [&w.0, &w.1, &w.2]))
            .chain(t.filled.iter().flat_map(|f| [&f.0, &f.1]))
    });
    if !form.way.iter().chain(&form.opened).chain(seen).chain([frame]).all(Frame::whole) {
        return unknown("a screen is not whole");
    }
    if text.is_some_and(|t| t.at.0 >= frame.rows || t.at.2 == 0 || t.at.1 + t.at.2 > COLS) {
        return unknown("this place is not on the screen");
    }
    let cover = cover::cover(frame, table, press, around, form, text);
    if let Some((t, (before, typed))) = text.and_then(|t| t.typed.as_ref().map(|f| (t, f))) {
        next_letter(before, frame, table, around, t, typed)?;
        return asked_with(frame, table, press, around, Some(t.at), Some(Some(before)), cover);
    }
    let in_box = matches!(press, Press::Typed(_)) || matches!(press, Press::Key(k) if k == "Enter");
    asked_with(frame, table, press, around, text.filter(|_| in_box).map(|t| t.at), None, cover)?;
    match (press, text) {
        (Press::Typed(_), None) => unknown("nobody proved the place"),
        (Press::Typed(_), Some(t)) if t.given => given(frame, table, t.at),
        (Press::Typed(_), Some(t)) => proof(frame, table, around, form, t),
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

/// Does this key need a person first: for a dangerous word, or for a question that nobody read? `going`: a text of ours is going into the place
/// `at`, and it shows nothing else, with the screen before it when that is known. Before that, what stands there counts like all the rest.
pub fn asked(
    frame: &Frame,
    table: &Table,
    press: &Press,
    around: &Around,
    at: Option<At>,
    going: Option<Option<&Frame>>,
) -> Result<(), No> {
    asked_with(frame, table, press, around, at, going, None)
}

fn asked_with(
    frame: &Frame,
    table: &Table,
    press: &Press,
    around: &Around,
    at: Option<At>,
    going: Option<Option<&Frame>>,
    cover: Option<Cover>,
) -> Result<(), No> {
    let ours = at.filter(|_| going.is_some());
    let text = ours.zip(going);
    let word = danger::needs_a_yes(frame, table, press, around, text).filter(|_| !cover.as_ref().is_some_and(|c| c.said));
    if let Some(word) = word {
        let shown = around.private.frame(frame, table);
        let lines = (0..shown.rows).map(|r| shown.line(table, r)).collect();
        let calm = danger::calm(frame, table, around);
        let labels = cover::labels(&shown, table).into();
        let (screen, once, kind, alone) = match cover {
            Some(c) => (c.screen, c.once, Some(c.kind), c.alone),
            None => {
                let (screen, once) = danger::screen(frame, table, around, text);
                (screen, once, None, false)
            }
        };
        return Err(No::Allow { word: word.into(), screen, once, calm, lines, cursor: shown.cursor, labels, kind, alone });
    }
    let mut others = frame.clone();
    if let Some((r, c, n)) = ours {
        others.cells[r * COLS + c..r * COLS + c + n].fill(b' ');
    }
    let others = at.and_then(|at| without_answers(&others, table, around, at)).unwrap_or(others);
    danger::unread(&others, table, press, around).map_or(Ok(()), |q| Err(No::Question(q)))
}

fn cells(f: &Frame, (r, c, n): At) -> &[u8] {
    f.cells.get(r * COLS + c..r * COLS + c + n).unwrap_or_default()
}

fn has(f: &Frame, table: &Table, (r, c, n): At, is: impl Fn(char) -> bool) -> bool {
    f.letters(table, r).get(c..c + n).is_some_and(|w| w.iter().any(|p| is(*p)))
}

fn words_in(f: &Frame, table: &Table, at: At) -> bool {
    has(f, table, at, char::is_alphabetic)
}

/// Is a yes or no of the form itself waiting here, like `Active (Y/N)`? The form showed it from its first moment, its words are no
/// question and nothing about saving, and an empty box of the same colour comes after it. A question at the end has none.
/// Gives back the screen without the two answers, so that all other checks still run on it.
pub fn without_answers(now: &Frame, table: &Table, around: &Around, at: At) -> Option<Frame> {
    let (r, c, n) = at;
    let opened = around.before.as_ref().filter(|b| b.whole() && b.rows == now.rows)?;
    let line = now.letters(table, r);
    let asked: Vec<_> = now.questions(table, around).into_iter().filter(|a| a.row == r && a.yes.is_some()).collect();
    let [one] = &asked[..] else { return None };
    let left: String = line[..c].iter().collect();
    let fine = n == 1
        && one.judged == Judged::Unknown
        && !left.contains('?')
        && !words::harmless(&left)
        && opened.letters(table, r)[..c] == line[..c];
    let lit = now.colours[r * COLS + c];
    // A real empty box with words in front of it, now and when the form opened. A bar at the bottom can have the same colour.
    let next = |f: &Frame, row: usize| -> Vec<At> {
        let from = if row == r { c + n } else { 0 };
        let ends = f.word_ends(table, row).into_iter().filter(|e| *e > from);
        ends.filter_map(|e| f.box_behind(table, row, e, lit)).filter(|b| cells(f, *b).iter().all(|x| matches!(x, 0 | 32))).collect()
    };
    let after = (r..now.rows).any(|row| next(now, row).iter().any(|b| next(opened, row).contains(b)));
    let open = left.rfind(['(', '[', '<']).map(|i| left[..i].chars().count())?;
    (fine && after).then(|| {
        let mut other = now.clone();
        other.cells[r * COLS + open..r * COLS + c].fill(b' ');
        other
    })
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
pub fn waited(now: &Frame, table: &Table, form: &Form, at: At) -> bool {
    let any = |f: &Frame| has(f, table, at, char::is_alphanumeric);
    // The form itself opened with this place empty, and under the same name.
    let emptied = |o: &Frame| {
        any(o) && !any(now) && form.opened.iter().any(|f| f.rows == now.rows && !any(f) && f.label(table, at) == now.label(table, at))
    };
    form.way.iter().filter(|o| o.rows == now.rows).any(|o| {
        let back = cells(o, at) == cells(now, at) || (at.2 <= 3 && !emptied(o)) || words_in(now, table, at);
        inside(o, at) && back && line_without(o, at) == line_without(now, at)
    })
}

/// The place for a text that a person gave, before there is a form: the cursor is in it, and no lit words are under it.
fn given(now: &Frame, table: &Table, at: At) -> Result<(), No> {
    if !inside(now, at) {
        return unknown("the cursor is not in this place");
    }
    if now.lit(table).is_some() {
        return unknown("the cursor stands on a word, so this can be the line of a menu");
    }
    Ok(())
}

fn inside(f: &Frame, (r, c, n): At) -> bool {
    f.cursor.0 == r && (c..c + n).contains(&f.cursor.1)
}

fn proof(now: &Frame, table: &Table, around: &Around, form: &Form, t: &Text) -> Result<(), No> {
    let at = t.at;
    // What we typed here ourselves says nothing about the place, and it can fill it up to the end.
    let ours = around.ours.contains(&at);
    let behind = ours && now.cursor == (at.0, at.1 + at.2);
    if now.here(table) != Some(at) || !(inside(now, at) || behind) {
        return unknown("the cursor is not in this place");
    }
    let known: Vec<&Frame> = form.opened.iter().filter(|o| o.rows == now.rows).collect();
    if known.is_empty() {
        return unknown("nobody saw the form open");
    }
    if waited(now, table, form, at) {
        return ended("the program waited in this place before the form opened");
    }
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
    if label.as_deref().is_some_and(words::asks_to_choose) || words::asks_to_choose(&now.words_before(table, at)) {
        return unknown("the words in front of this place ask for a choice, so this can be a menu");
    }
    if asks_beside(now, table, around, at)
        || now.asks(table, around).is_some_and(|a| a.active && without_answers(now, table, around, at).is_none())
    {
        return unknown("the screen asks something here, and a text is no answer");
    }
    // Zeros are what an empty box for a number shows.
    if ours || !has(now, table, at, |p| p.is_alphanumeric() && p != '0') {
        return Ok(());
    }
    if words && !known.iter().any(|o| cells(o, at) == cells(now, at)) {
        return unknown("words came into this place after the form opened, so this can be the line of a menu");
    }
    if at.2 == 1 {
        // A letter in front of more letters is the key of a word, in every colour.
        let word = |r: usize| at.1 + 1 < COLS && now.letters(table, r)[at.1..at.1 + 2].iter().all(|p| p.is_alphanumeric());
        let other = |r: usize| now.colours[r * COLS + at.1] != now.colours[at.0 * COLS + at.1];
        let beside = |r: usize| r < now.rows && now.letters(table, r)[at.1].is_alphanumeric() && (other(r) || word(r));
        let alone = !(at.0 > 0 && beside(at.0 - 1)) && !beside(at.0 + 1) && !word(at.0);
        return if label.is_some() && alone { Ok(()) } else { unknown("one lit letter can be the line of a menu") };
    }
    match &t.walked {
        None => Err(No::Walk("words stand in this place".into())),
        Some((start, step, back)) if walked(start, step, back, now, table, around, at) => Ok(()),
        Some(_) => unknown("the cursor does not walk inside this place, so it is no box for text"),
    }
}

/// Does a line at this place ask something: words with a question mark behind them, on its own line or on a line that touches it?
fn asks_beside(now: &Frame, table: &Table, around: &Around, at: At) -> bool {
    let row = at.0;
    (row.saturating_sub(1)..=(row + 1).min(now.rows - 1)).any(|r| {
        let mut line = now.letters(table, r);
        // What stands in this place, and what we typed into other boxes, is no question of the program.
        for (_, c, n) in around.ours.iter().chain([&at]).filter(|o| o.0 == r) {
            line.iter_mut().skip(*c).take(*n).for_each(|p| *p = ' ');
        }
        line.split(|p| border(*p)).any(|part| {
            let mark = part.iter().rposition(|p| matches!(p, '?' | '\u{bf}'));
            mark.is_some_and(|m| part[..m].iter().any(|p| p.is_alphabetic()))
        })
    })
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
pub fn changed(a: &Frame, b: &Frame, table: &Table, around: &Around) -> BTreeSet<usize> {
    if a.rows != b.rows {
        return (0..b.cells.len()).collect();
    }
    let clock = Around { moving: around.moving.clone(), ..Around::default() };
    let (one, two) = (a.clock(table, &clock), b.clock(table, &clock));
    // A place is a clock only when it is one on both screens.
    let idle: BTreeSet<&usize> = one.intersection(&two).collect();
    (0..b.cells.len()).filter(|i| (a.cells[*i], a.colours[*i]) != (b.cells[*i], b.colours[*i]) && !idle.contains(i)).collect()
}

/// May one more letter go in? The place shows exactly what was typed so far, the cursor is still there, and nothing else changed.
fn next_letter(before: &Frame, now: &Frame, table: &Table, around: &Around, t: &Text, typed: &str) -> Result<(), No> {
    let (r, c, n) = t.at;
    let moved = changed(before, now, table, around);
    if moved.is_empty() && before.cursor == now.cursor && !typed.is_empty() {
        // The same letter can have stood there. Then nobody sees a change, and nobody can tell.
        return Err(No::Nothing("the letter did nothing".into()));
    }
    // Just behind the last cell a program can wait too, when the box is full.
    if now.cursor.0 != r || !(c..=c + n).contains(&now.cursor.1) {
        return unknown("the last key led away from this place");
    }
    let place = r * COLS + c..r * COLS + c + n;
    if moved.iter().any(|i| !place.contains(i) && !counts(before, now, table, *i)) {
        return unknown("the last key changed something else on the screen");
    }
    if t.given && hides(before, now, table, t.at, typed) {
        return Ok(());
    }
    if shows(before, now, table, t.at, typed) { Ok(()) } else { Err(No::Differs("this place does not show what was typed so far".into())) }
}

/// A sum beside an amount runs along with it. Only a number that stood there may change, and only into another number.
fn counts(before: &Frame, now: &Frame, table: &Table, i: usize) -> bool {
    let (row, col) = (i / COLS, i % COLS);
    let part = |p: char| p.is_ascii_digit() || matches!(p, '.' | ',');
    let (old, new) = (before.letters(table, row), now.letters(table, row));
    let fine = |p: char| part(p) || p == ' ';
    if before.colours[i] != now.colours[i] || !fine(old[col]) || !fine(new[col]) {
        return false;
    }
    let either = |x: &usize| part(old[*x]) || part(new[*x]);
    let run: Vec<usize> = (0..=col).rev().take_while(either).chain((col + 1..COLS).take_while(either)).collect();
    run.iter().any(|x| old[*x].is_ascii_digit()) && run.iter().any(|x| new[*x].is_ascii_digit())
}

/// A password shows one sign for each letter, always the same, or nothing at all. A drawn cursor may run along behind them.
fn hides(before: &Frame, now: &Frame, table: &Table, (r, c, n): At, typed: &str) -> bool {
    let (old, new) = (&before.letters(table, r)[c..c + n], &now.letters(table, r)[c..c + n]);
    let drawn = |p: &char| border(*p) && old.contains(p) && new.iter().filter(|x| *x == p).count() == 1;
    let signs: Vec<char> = old.iter().zip(new).filter(|(a, b)| a != b && !drawn(b)).map(|(_, b)| *b).collect();
    let one = signs.first().is_none_or(|s| !s.is_alphanumeric() && signs.iter().all(|x| x == s));
    one && signs.len() <= typed.chars().count()
}

/// Does the place show exactly these letters, as typed or as capitals? Printed marks, spaces and the zeros of a number do not count,
/// and an old value may still stand behind the letters. No letters: it shows what it had, or a part of it.
pub fn shows(before: &Frame, now: &Frame, table: &Table, (r, c, n): At, typed: &str) -> bool {
    let mark = |p: &char| matches!(p, '/' | '.' | '-' | '(' | ')' | '\'' | '"' | ':' | ',' | ' ');
    // Some programs fill an empty box with a sign.
    let stood = before.letters(table, r)[c..c + n].to_vec();
    let fill = |p: &char| border(*p) || *p == '\u{a0}' || (stood.contains(p) && !p.is_alphanumeric() && !mark(p) && !typed.contains(*p));
    let clean = |f: &Frame| f.letters(table, r)[c..c + n].iter().map(|p| if fill(p) { ' ' } else { *p }).collect::<Vec<char>>();
    let (old, new) = (clean(before), clean(now));
    let typed: Vec<char> = typed.chars().collect();
    let is = |a: char, b: char| a == b || b.to_uppercase().eq([a]);
    let same = |a: &[char], b: &[char]| a.len() == b.len() && a.iter().zip(b).all(|(a, b)| is(*a, *b));
    let trim = |v: &[char]| v.iter().collect::<String>().trim().chars().collect::<Vec<char>>();
    if typed.is_empty() {
        let mut left = old.iter().filter(|p| p.is_alphanumeric());
        return new.iter().filter(|p| p.is_alphanumeric() && **p != '0').all(|p| left.any(|o| o == p));
    }
    if same(&trim(&new), &trim(&typed)) {
        return true;
    }
    // Over the old value, or in front of it.
    let at = before.cursor.1.saturating_sub(c).min(n);
    let put = |skip: usize| {
        let rest = old.get((at + skip).min(n)..).unwrap_or_default();
        old[..at].iter().chain(&typed).chain(rest).copied().take(n).collect::<Vec<char>>()
    };
    if typed.len() <= n - at && [typed.len(), 0].into_iter().any(|skip| same(&trim(&new), &trim(&put(skip)))) {
        return true;
    }
    // The marks of a pattern stand there by themselves. Letters never pass here with other letters.
    let bare = |v: &[char]| v.iter().filter(|p| !mark(p)).copied().collect::<Vec<char>>();
    if old.iter().any(|p| mark(p) && *p != ' ') && same(&bare(&new), &bare(&typed)) {
        return true;
    }
    let digits = |v: &[char]| {
        let v = bare(v);
        v.iter().all(char::is_ascii_digit).then(|| v.iter().collect::<String>().trim_matches('0').to_owned())
    };
    digits(&new).is_some_and(|d| digits(&typed) == Some(d))
}
