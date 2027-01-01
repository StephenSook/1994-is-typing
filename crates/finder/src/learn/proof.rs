//! The one proof about a record, for the learner on our computer and for the page. It gets raw things and no conclusions: the files before
//! and after, every screen with the key that went in on it, and which value each letter belongs to. It can say three things: what the
//! checker says about the record, whether the old program itself showed the record after a new start, and whether a wrong value changed a file.

use super::evidence::{Files, tables};
use super::keys::Press;
use super::look::Frame;
use super::saved::{self, Said, read_box, shown, stands_alone_at};
use contract::{BoxRule, FormMap, Vals};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// One key that the program took, and the screen that it went in on.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub on: Frame,
    pub press: Press,
    /// The box of the record whose value this letter belongs to. None: a key of the map, or a text of a person.
    #[serde(default)]
    pub from: Option<String>,
}

/// One run of the old program, from its start to its last screen. No last screen: the emulator broke.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Run {
    pub steps: Vec<Step>,
    pub last: Option<Frame>,
}

/// Everything that was seen of one record.
pub struct Raw<'a> {
    pub map: &'a FormMap,
    pub before: &'a Files,
    pub after: &'a Files,
    pub asked: &'a Vals,
    pub run: &'a Run,
    /// The run after a new start, and the form as it stands without a record.
    pub again: Option<(&'a Run, &'a Frame)>,
    /// A second record of our own, for a number that the program gives out itself.
    pub other: Option<&'a Other>,
    /// The box of a value that is wrong on purpose, and the files after somebody only opened the form and left it.
    pub bad: Option<(&'a str, &'a Files)>,
}

/// A second record of our own: the files before and after it, and the screen that showed it after a new start.
pub struct Other {
    pub before: Files,
    pub after: Files,
    pub screen: Frame,
}

/// What we can say about a wrong value. It is a piece of information and no proof of the form.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Fate {
    /// It was typed into its box, and every file is byte for byte as it was, or as it is after an empty visit to the form.
    Refused,
    /// Everything else.
    CannotSay,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proof {
    #[serde(flatten)]
    pub said: Said,
    pub opened_again: bool,
    pub fate: Option<Fate>,
}

pub fn prove(raw: &Raw) -> Proof {
    let seen = raw.again.map(|(run, form)| opened(raw, run, form));
    let said = saved::saved(raw.map, raw.before, raw.after, raw.asked, seen.as_ref().map(|s| s.as_ref().map_err(String::as_str)));
    Proof { opened_again: matches!(seen, Some(Ok(_))), fate: raw.bad.map(|(key, visit)| fate(raw, key, visit)), said }
}

fn bare(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_uppercase).collect()
}

/// Did the old program itself show the record? All values stand in the places of the form, and one of them, beside the one that names the
/// record, came from the program: no key went in while the cursor was in that place, and the empty form does not show the value.
fn opened(raw: &Raw, run: &Run, form: &Frame) -> Result<(Vals, i32), String> {
    let (map, asked) = (raw.map, raw.asked);
    let table = text::Table::by_name(&map.text.storage.table).ok_or("no such letter table")?;
    let last = run.last.as_ref().ok_or("the second start did not come to its end")?;
    let (shift, values) = shown(last, &table, map, asked)
        .ok_or("after a new start the screen did not show all values of the record in the places of the form")?;
    let empty =
        |b: &BoxRule| [0, shift].into_iter().all(|s| read_box(form, &table, b, s).is_some_and(|v| bare(&v) != bare(&asked[&b.key])));
    let touched = |b: &BoxRule| {
        let (r, c, n) = (i32::from(b.at.0), usize::from(b.at.1), usize::from(b.at.2));
        let here = |at: (usize, usize)| [r, r + shift].contains(&(at.0 as i32)) && (c..c + n).contains(&at.1);
        run.steps.iter().any(|s| here(s.on.cursor))
    };
    let own = |b: &&BoxRule| !bare(&asked[&b.key]).is_empty() && b.column != map.key_column && !touched(b) && empty(b);
    if !map.boxes.iter().any(|b| own(&b)) {
        return Err("could not tell: after a new start keys went into every box with a value, or the empty form shows the same".into());
    }
    if !map.boxes.iter().any(|b| b.column == map.key_column) && !numbered(raw, last, form, shift, &table) {
        return Err("could not tell: no place on the screen shows the number of the record, and another number for another record".into());
    }
    Ok((values, shift))
}

/// The key of the one new living row of the map's file.
fn new_key(map: &FormMap, before: &Files, after: &Files, table: &text::Table) -> Option<String> {
    let find = |files: &Files| tables(files, table.name()).into_iter().find(|t| t.file == map.file);
    let (old, new) = (find(before)?, find(after)?);
    let mut fresh = new.live().filter(|r| !old.live().any(|o| o.number == r.number));
    let key = fresh.next()?.values.get(&map.key_column)?.trim().to_owned();
    (fresh.next().is_none() && !key.is_empty()).then_some(key)
}

/// A number that no box holds, like one that the program gives out itself. It has to stand at one place outside the boxes where the empty
/// form shows something else, and where a second record of our own shows its own number.
fn numbered(raw: &Raw, last: &Frame, form: &Frame, shift: i32, table: &text::Table) -> bool {
    let Some(other) = raw.other.filter(|o| o.screen.rows == last.rows && form.rows == last.rows) else { return false };
    let mine = new_key(raw.map, raw.before, raw.after, table);
    let (Some(mine), Some(second)) = (mine, new_key(raw.map, &other.before, &other.after, table)) else { return false };
    let places = |f: &Frame, key: &str| -> BTreeSet<(usize, usize)> {
        let key: Vec<char> = key.chars().collect();
        let boxed = |row: usize, col: usize| {
            raw.map.boxes.iter().any(|b| {
                let (c, n) = (usize::from(b.at.1), usize::from(b.at.2));
                i32::from(b.at.0) + shift == row as i32 && col < c + n && c < col + key.len()
            })
        };
        let lines = (0..f.rows).map(|r| (r, f.letters(table, r)));
        lines
            .flat_map(|(r, line)| {
                let fits = |i: &usize| line[*i..].starts_with(&key) && stands_alone_at(&line, *i, key.len()) && !boxed(r, *i);
                (0..line.len()).filter(fits).map(|i| (r, i)).collect::<Vec<_>>()
            })
            .collect()
    };
    // A number grows to the left or to the right, so its first or its last place is the same.
    let same = |a: (usize, usize), b: (usize, usize)| a.0 == b.0 && (a.1 == b.1 || a.1 + mine.len() == b.1 + second.len());
    let (empty, two) = (places(form, &mine), places(&other.screen, &second));
    mine != second && places(last, &mine).into_iter().any(|at| !empty.contains(&at) && two.iter().any(|b| same(at, *b)))
}

/// Was the wrong value kept out of the files? Nobody reads half rows here: every byte of every file decides.
fn fate(raw: &Raw, key: &str, visit: &Files) -> Fate {
    let tried = raw.run.last.is_some() && raw.run.steps.iter().any(|s| s.from.as_deref() == Some(key));
    let names: BTreeSet<&String> = raw.before.keys().chain(raw.after.keys()).collect();
    let same = names.into_iter().all(|n| raw.after.get(n) == raw.before.get(n) || raw.after.get(n) == visit.get(n));
    if tried && same { Fate::Refused } else { Fate::CannotSay }
}
