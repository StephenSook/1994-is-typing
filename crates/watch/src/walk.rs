//! What stands in `learn/walk.py`, `learn/one.py` and `learn/learn.py` as small rules, for the browser. Pure: text and screens in, an answer out.
//! `tests/same_as_python.rs` asks the Python rules the same questions about boxes, words and screens, so those cannot drift apart.

use finder::learn::evidence::{Files, Landed, borrow, is_number, next_number, old_values};
use finder::learn::invent::{Kind, Want, value};
use finder::learn::look::{Around, Asks, At, Frame};
use finder::learn::words::Judged;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use text::Table;

const COLS: usize = 80;
const MARKS: &str = "/.-()'\":,";

/// The first idea about an empty box. What the box does with a value decides.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Guess {
    #[serde(flatten)]
    pub want: Want,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mask: Option<String>,
}

fn mask_of(content: &str) -> Option<String> {
    content.contains(|c| MARKS.contains(c)).then(|| content.chars().map(|c| if MARKS.contains(c) { c } else { '9' }).collect())
}

/// The mark of a date and the places that its year has: `  /  /  ` or `01.02.1999`.
fn date(content: &[char]) -> Option<char> {
    let place = |c: char| c == ' ' || c.is_ascii_digit();
    let mark = *content.get(2).filter(|c| matches!(c, '/' | '.' | '-'))?;
    let shape = |(i, &c): (usize, &char)| if i == 2 || i == 5 { c == mark } else { place(c) };
    ((8..=10).contains(&content.len()) && content.iter().enumerate().all(shape)).then_some(mark)
}

/// ` 12.50 `: spaces, digits, one mark, at least one digit, spaces.
fn price(content: &str) -> bool {
    let Some((whole, part)) = content.trim_matches(' ').split_once(['.', ',']) else { return false };
    let digits = |s: &str| s.chars().all(|c| c.is_ascii_digit());
    digits(whole) && digits(part) && !part.is_empty()
}

pub fn guess(content: &str, label: &str) -> Guess {
    let (text, n) = (content.trim(), content.chars().count());
    let want = Want {
        label: label.into(),
        kind: Kind::Text,
        slots: n,
        places: 0,
        order: String::new(),
        year_digits: 0,
        mark: String::new(),
        choices: vec![],
    };
    let plain = |want| Guess { want, mask: None };
    let whole: Vec<char> = content.chars().collect();
    let short: Vec<char> = content.trim_end().chars().collect();
    if let Some(mark) = date(if matches!(short.len(), 8 | 10) { &short } else { &whole }) {
        return plain(Want { kind: Kind::Date, order: "dmy".into(), year_digits: if n >= 10 { 4 } else { 2 }, mark: mark.into(), ..want });
    }
    if let Some(mask) = mask_of(content).filter(|_| !content.contains(|c: char| c.is_ascii_alphabetic())) {
        let last = text.rfind(['.', ',']).map_or(0, |i| text.len() - 1 - i);
        if text.contains(|c: char| c.is_ascii_digit()) && price(content) && last <= 3 {
            return plain(Want { kind: Kind::Number, places: last, ..want });
        }
        let part = mask.trim_start_matches('9');
        if part.starts_with(['.', ',']) && matches!(&part[1..], "9" | "99") {
            return plain(Want { kind: Kind::Number, places: part.len() - 1, ..want });
        }
        let slots = mask.matches('9').count();
        let time = mask.contains(['\'', '"', ':']) && matches!(slots, 4 | 6);
        return Guess { want: Want { kind: if time { Kind::Time } else { Kind::Digits }, slots, ..want }, mask: Some(mask) };
    }
    if n > 1 && content.chars().all(|c| c.is_ascii_digit()) {
        return plain(Want { kind: Kind::Digits, ..want });
    }
    if n > 1 && content.trim_start_matches(' ') == "0" {
        return plain(Want { kind: Kind::Number, ..want });
    }
    plain(want)
}

/// Letters and digits only, in capitals.
pub fn bare(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_uppercase).collect()
}

/// Does the box show what was typed? Marks and capitals of the program do not count.
pub fn same(kind: Kind, typed: &str, shown: &str) -> bool {
    let digits = |s: &str| s.chars().filter(char::is_ascii_digit).collect::<String>().trim_matches('0').to_owned();
    bare(shown) == bare(typed) || (kind == Kind::Number && digits(shown) == digits(typed))
}

/// What a box shows, with fill and borders as spaces.
pub fn content(frame: &Frame, table: &Table, (r, c, n): At) -> String {
    frame.cells[(r * COLS + c).min(frame.cells.len())..(r * COLS + c + n).min(frame.cells.len())]
        .iter()
        .map(|&b| if b < 32 || (176..=223).contains(&b) || b == 255 { ' ' } else { table.picture(b).unwrap_or(' ') })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Idea {
    pub value: String,
    /// ours, letter, borrowed (a value of the shop), kept (the program filled it) or empty.
    pub whose: &'static str,
    pub how: String,
}

/// What to try in a box, the best idea first.
pub fn ideas(files: &[contract::Table], g: &Guess, held: &str, seed: u32) -> Vec<Idea> {
    let idea = |value: &str, whose, how: String| Idea { value: value.into(), whose, how };
    let kept = || idea("", "kept", String::new());
    let slots = held.chars().count();
    let (full, text) = (held.contains(|c: char| matches!(c, '1'..='9') || c.is_ascii_alphabetic()), held.trim());
    let mut got = Vec::new();
    if full && (matches!(g.want.kind, Kind::Date | Kind::Time) || next_number(files, text)) {
        got.push(kept());
    }
    got.extend((0..4).filter_map(|way| value(&g.want, seed, way).filter(|v| !v.is_empty()).map(|v| idea(&v, "ours", way.to_string()))));
    if full {
        got.push(kept());
    }
    got.extend(borrow(files, &g.want.label, slots).iter().enumerate().map(|(n, v)| idea(v, "borrowed", n.to_string())));
    if slots <= 3 {
        got.extend("SNYXMFABCDEGHIJKLOPQRTUVWZ0123456789".chars().map(|c| idea(&c.to_string(), "letter", c.to_string())));
    }
    got.push(idea("", "empty", String::new()));
    got
}

/// How many cells and lines differ between two screens.
pub fn moved(a: &Frame, b: &Frame, idle: &[usize]) -> (usize, usize) {
    let at: Vec<usize> = (0..a.cells.len().min(b.cells.len())).filter(|i| a.cells[*i] != b.cells[*i] && !idle.contains(i)).collect();
    let lines: std::collections::BTreeSet<usize> = at.iter().map(|i| i / COLS).collect();
    (at.len(), lines.len())
}

/// Less than half of the words of the form are left: this is another screen.
pub fn gone(form: &Frame, now: &Frame, idle: &[usize], seen: &[At]) -> bool {
    let boxed = |i: usize| seen.iter().any(|(r, c, n)| (r * COLS + c..r * COLS + c + n).contains(&i));
    let fixed: Vec<usize> =
        (0..form.cells.len()).filter(|&i| !matches!(form.cells[i], 0 | 32) && !idle.contains(&i) && !boxed(i)).collect();
    fixed.iter().filter(|&&i| now.cells.get(i) == form.cells.get(i)).count() * 2 < fixed.len()
}

/// Why the walk ends before this box, when it does.
pub fn ends(seen: &[At], at: At) -> Option<&'static str> {
    if seen.contains(&at) {
        return Some("back in a box we had");
    }
    let &top = seen.first()?;
    if (at.1, at.2) == (top.1, top.2) && at.0 == top.0 + 1 && seen.len() > 1 && seen.iter().all(|b| b.0 == top.0) {
        return Some("the next row of a list");
    }
    seen.iter()
        .any(|b| b.0 == at.0 && b.1 < at.1 + at.2 && at.1 < b.1 + b.2)
        .then_some("the form goes on to another page, and only the first page is learned")
}

/// The letter for a question, when its words are harmless or a person read it. No letter: the copy stops and asks.
pub fn letter(asks: &Asks, around: &Around) -> Option<char> {
    match asks.judged {
        Judged::Unknown => around.told.iter().find(|t| t.question == asks.text).and_then(|t| t.answer.chars().next()),
        Judged::Harmless if !asks.more => asks.yes,
        _ => asks.no,
    }
}

/// Pieces of a line between borders and wide gaps.
fn pieces(line: &str) -> Vec<String> {
    line.replace(|c| ('\u{2500}'..='\u{259f}').contains(&c) || c == '|', "  ")
        .split("  ")
        .map(|p| p.trim().to_owned())
        .filter(|p| !p.is_empty())
        .collect()
}

/// The longest words that were not on the screen before: what a map waits for. No digits, nothing that we typed, no value of a record.
pub fn new_words(now: &Frame, before: Option<&Frame>, table: &Table, typed: &[String], files: &[contract::Table]) -> Option<String> {
    let ours = |p: &str| typed.iter().map(|v| bare(v)).any(|v| v.chars().count() > 2 && (bare(p).contains(&v) || v.contains(&bare(p))));
    let mut found = Vec::new();
    for row in 0..now.rows {
        let old = before.filter(|b| b.rows == now.rows).map(|b| b.line(table, row)).unwrap_or_default();
        found.extend(pieces(&now.line(table, row)).into_iter().filter(|p| {
            p.chars().filter(|c| c.is_alphabetic()).count() >= 5
                && !p.contains(|c: char| c.is_ascii_digit())
                && !old.contains(p.as_str())
                && !ours(p)
        }));
    }
    let hide = old_values(files, &found);
    let free = found.into_iter().zip(hide).filter(|(_, h)| !h).map(|(p, _)| p);
    // The first of the longest, as Python's max takes it.
    free.fold(
        None,
        |best: Option<String>, p| if best.as_ref().is_none_or(|b| p.chars().count() > b.chars().count()) { Some(p) } else { best },
    )
}

/// The words of a question as they stand on the screen, without the part before a wide gap and without what we typed.
pub fn asked_words(frame: &Frame, table: &Table, row: usize, typed: &[String]) -> Option<String> {
    let line: Vec<char> = frame.letters(table, row);
    let opens = (0..line.len()).find(|&i| {
        let mut rest = line[i + 1..].iter().skip_while(|c| c.is_whitespace());
        matches!(line[i], '(' | '[' | '<')
            && rest.next().is_some_and(|c| c.is_alphabetic())
            && rest.find(|c| !c.is_whitespace()) == Some(&'/')
    });
    let left: String = line[..opens.unwrap_or(line.len())].iter().collect();
    let mut words = pieces(left.trim_end()).pop()?;
    let mut ours: Vec<&String> = typed.iter().filter(|v| v.chars().count() > 1).collect();
    ours.sort_by_key(|v| std::cmp::Reverse(v.len()));
    for v in ours {
        let (low, find) = (words.to_lowercase(), v.to_lowercase());
        if low.len() == words.len() && low.contains(&find) {
            let mut parts = Vec::new();
            let mut from = 0;
            for (at, _) in low.match_indices(&find) {
                parts.push(&words[from..at]);
                from = at + find.len();
            }
            parts.push(&words[from..]);
            words = parts.into_iter().rev().max_by_key(|p| p.chars().count()).unwrap_or_default().to_owned();
        }
    }
    Some(words.trim().to_owned()).filter(|w| !w.is_empty())
}

/// The new row that the values are in, when there is one. A row with the deleted mark is no record.
pub fn record(rows: Vec<Landed>, typed: usize) -> Option<Landed> {
    let good = |r: &Landed| r.alive == 1 && r.old_rows_same && r.found.len() * 2 >= typed;
    rows.into_iter().filter(good).min_by_key(|r| std::cmp::Reverse(r.found.len()))
}

/// Which column belongs to each box, and why. `alone` holds the columns that changed when only this box changed, and `held` the columns
/// that hold what was typed. A column belongs to one box.
#[derive(Debug, Clone, Deserialize)]
pub struct Evidence {
    pub key: String,
    pub alone: Option<Vec<String>>,
    pub held: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Proof {
    /// It changed when only this box changed, and it holds what was typed.
    Changed,
    /// It holds what was typed and no other column does. The box could not be changed alone.
    Holds,
    None,
}

pub fn prove(boxes: &[Evidence]) -> Vec<(Option<String>, Proof)> {
    let mut used: Vec<String> = Vec::new();
    boxes
        .iter()
        .map(|b| {
            let free: Vec<&String> = b.held.iter().filter(|c| !used.contains(c)).collect();
            let got = match &b.alone {
                Some(alone) => alone.iter().find(|c| free.contains(c)).map(|c| (c.clone(), Proof::Changed)),
                None => (free.len() == 1).then(|| (free[0].clone(), Proof::Holds)),
            };
            used.extend(got.iter().map(|g| g.0.clone()));
            got.map_or((None, Proof::None), |(c, p)| (Some(c), p))
        })
        .collect()
}

/// The letters of a table that a person could type, letters and digits before marks.
pub fn letters(table: &Table) -> Vec<char> {
    let mut got: Vec<char> = (33..127u8)
        .chain(128..176)
        .chain(224..255)
        .filter_map(|b| table.letter(b))
        .filter(|c| !c.is_control() && !c.is_whitespace())
        .collect();
    got.sort_by_key(|c| !c.is_alphanumeric());
    got
}

/// Letters that were typed, shown and stored, each in the same place.
pub fn proven(typed: &str, stored: &str, shown: &str) -> String {
    typed.chars().zip(stored.chars()).zip(shown.chars()).filter(|((a, b), c)| a == b && a == c).map(|((a, _), _)| a).collect()
}

/// `empty`: when this box was left empty, its own column stayed empty and every other value stood in its own column. A number is stored as 0
/// then, so such a box must be filled.
pub fn required(empty: bool, stopped: bool, kind: &str) -> bool {
    !(empty && !stopped && !is_number(kind))
}

/// Where one record and one column stand in a dBase file: from which byte, how many.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Place {
    pub at: usize,
    pub len: usize,
}

/// The record with its mark in front, and each column.
pub fn places(files: &Files, table: &contract::Table, row: u32) -> Option<(Place, BTreeMap<String, Place>)> {
    let head = files.get(&table.file)?;
    let two = |i: usize| Some(usize::from(u16::from_le_bytes([*head.get(i)?, *head.get(i + 1)?])));
    let (start, len) = (two(8)?, two(10)?);
    let record = start + usize::try_from(row).ok()?.checked_sub(1)? * len;
    let mut at = record + 1;
    let columns = table
        .columns
        .iter()
        .map(|c| {
            let place = Place { at, len: c.len as usize };
            at += place.len;
            (c.name.clone(), place)
        })
        .collect();
    (at == record + len && head.len() >= at).then_some((Place { at: record, len }, columns))
}

/// The bytes of one stretch that are not the same in two files.
pub fn differ(a: &[u8], b: &[u8], from: usize, len: usize) -> Vec<Place> {
    let mut got: Vec<Place> = Vec::new();
    for i in from..from + len {
        if a.get(i) == b.get(i) {
            continue;
        }
        match got.last_mut().filter(|p| p.at + p.len == i) {
            Some(p) => p.len += 1,
            None => got.push(Place { at: i, len: 1 }),
        }
    }
    got
}
