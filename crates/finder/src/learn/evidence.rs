//! What a run did to the files: new rows, dead rows, and which box caused which column.
//! It helps the learner to find its way. It never calls a record saved: only `saved` does, with the real checker.

use super::words::plain;
use book::read_book;
use contract::{BookSource, BookTable, Column, Reader, Row, Table};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub type Files = BTreeMap<String, Vec<u8>>;

/// The layouts that a person gave go along with the files under a name that no old file can have.
pub const LAYOUTS: &str = "*LAYOUTS";

/// Every file that the real reader can open as a dBase table. The first column stands in as the key.
/// A table of another kind is read only when a person gave its layout. The learner never makes a layout up.
pub fn tables(files: &Files, letters: &str) -> Vec<Table> {
    let given: Vec<BookTable> = files.get(LAYOUTS).and_then(|j| serde_json::from_slice(j).ok()).unwrap_or_default();
    let read = |spec| {
        let mut files = files.clone();
        files.remove(LAYOUTS);
        read_book(&BookSource { files, tables: vec![spec], storage_table: letters.into() }).ok()?.tables.pop()
    };
    let mut got: Vec<Table> = given.into_iter().filter(|t| t.reader == Reader::Fixed).filter_map(read).collect();
    got.extend(dbase(files, letters));
    got
}

fn dbase(files: &Files, letters: &str) -> Vec<Table> {
    files
        .iter()
        .filter_map(|(name, data)| {
            let head = data.get(32..43)?;
            let end = head.iter().position(|&b| b == 0).unwrap_or(11);
            let key_column = std::str::from_utf8(&head[..end]).ok()?.trim_end().to_owned();
            // A memo field needs its own file, so the whole folder goes along.
            let spec = BookTable { file: name.clone(), reader: Reader::Dbf, key_column, layout: None };
            read_book(&BookSource { files: files.clone(), tables: vec![spec], storage_table: letters.into() }).ok()?.tables.pop()
        })
        .collect()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Landed {
    pub file: String,
    pub row: u32,
    /// New rows that live. Only one is a record.
    pub alive: usize,
    /// New rows with the deleted mark. They are no records.
    pub dead: usize,
    pub old_rows_same: bool,
    /// Box -> columns that hold its value.
    pub found: BTreeMap<String, Vec<String>>,
}

/// How a stored value relates to a typed one. None: it is something else.
pub fn same_value(kind: &str, stored: &str, typed: &str) -> Option<&'static str> {
    let (s, t) = (stored.trim(), typed.trim());
    if t.is_empty() || s.is_empty() {
        return None;
    }
    if kind == "D" {
        return date_order(s, t);
    }
    if s == t {
        return Some("same");
    }
    if is_number(kind) {
        return (number(s)? == number(t)?).then_some("number");
    }
    if plain(s) == plain(t) {
        return Some("capitals");
    }
    let bare = |x: &str| x.chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    (bare(s) == bare(t) && !bare(t).is_empty()).then_some("marks")
}

/// The kinds that the readers show as a number: dBase, and the numbers of a fixed layout.
pub fn is_number(kind: &str) -> bool {
    !matches!(kind, "C" | "D" | "L" | "M" | "text" | "text-nul" | "text-len" | "padding")
}

fn number(s: &str) -> Option<String> {
    let s = s.replace(',', ".");
    let (whole, part) = s.split_once('.').unwrap_or((&s, ""));
    let digits = |x: &str| x.bytes().all(|b| b.is_ascii_digit());
    (digits(whole) && digits(part) && !(whole.is_empty() && part.is_empty()))
        .then(|| format!("{}.{}", whole.trim_start_matches('0'), part.trim_end_matches('0')))
}

/// 19620305 against 05/03/62: which order did the typing have?
fn date_order(stored: &str, typed: &str) -> Option<&'static str> {
    let t: String = typed.chars().filter(char::is_ascii_digit).collect();
    if stored.len() != 8 || !stored.is_ascii() || !matches!(t.len(), 6 | 8) {
        return None;
    }
    let (m, d) = (&stored[4..6], &stored[6..]);
    let y = if t.len() == 8 { &stored[..4] } else { &stored[2..4] };
    [("dmy", format!("{d}{m}{y}")), ("mdy", format!("{m}{d}{y}")), ("ymd", format!("{y}{m}{d}"))]
        .into_iter()
        .find(|(_, x)| *x == t)
        .map(|(o, _)| o)
}

fn new_rows<'a>(before: &[Table], after: &'a Table) -> (bool, Vec<&'a Row>) {
    let old = before.iter().find(|t| t.file == after.file).map_or(&[][..], |t| &t.rows);
    let same = after.rows.len() >= old.len() && old.iter().zip(&after.rows).all(|(a, b)| a == b);
    // A new row can also take the place of a dead one.
    let new = after.rows.iter().enumerate().filter(|(i, r)| old.get(*i).is_none_or(|o| o != *r && o.deleted && !r.deleted)).map(|(_, r)| r);
    (same || after.rows.iter().zip(old).all(|(b, a)| a == b || a.deleted), new.collect())
}

/// Look for the new record of one run. Tables with a living row first, then those with the most typed values. Once the file of the record
/// is known, `file` names it, and a row somewhere else says nothing.
pub fn landed(before: &[Table], after: &[Table], file: Option<&str>, typed: &BTreeMap<String, String>) -> Vec<Landed> {
    let mut got: Vec<Landed> = after
        .iter()
        .filter(|t| file.is_none_or(|f| f == t.file))
        .filter_map(|t| {
            let (old_rows_same, new) = new_rows(before, t);
            let live: Vec<_> = new.iter().filter(|r| !r.deleted).collect();
            let row = live.first().copied().or(new.first())?;
            let found = typed.iter().map(|(b, v)| (b.clone(), columns_with(t, row, v))).filter(|(_, c)| !c.is_empty()).collect();
            Some(Landed { file: t.file.clone(), row: row.number, alive: live.len(), dead: new.len() - live.len(), old_rows_same, found })
        })
        .collect();
    got.sort_by_key(|l| std::cmp::Reverse((l.alive > 0, l.found.len())));
    got
}

fn columns_with(t: &Table, row: &Row, typed: &str) -> Vec<String> {
    let holds = |c: &&Column| row.values.get(&c.name).is_some_and(|v| same_value(&c.kind, v, typed).is_some());
    t.columns.iter().filter(holds).map(|c| c.name.clone()).collect()
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Causes {
    /// Columns that differ between two runs with the same keys: a clock or a counter, never the box.
    pub noise: BTreeSet<String>,
    /// Box -> columns that changed when only this box changed.
    pub by_box: BTreeMap<String, Vec<String>>,
}

/// Two equal runs first, then one run for each box in which only that box is different.
pub fn causes(one: &Row, two: &Row, changed: &[(String, Row)]) -> Causes {
    let differ =
        |a: &Row, b: &Row| a.bytes.iter().filter(|(k, v)| b.bytes.get(*k) != Some(v)).map(|(k, _)| k.clone()).collect::<BTreeSet<_>>();
    let noise = differ(one, two);
    let by_box = changed.iter().map(|(b, row)| (b.clone(), differ(one, row).difference(&noise).cloned().collect())).collect();
    Causes { noise, by_box }
}

/// The columns that can name a row: filled and different in every living row. The first is the best guess.
pub fn keys(t: &Table) -> Vec<String> {
    t.columns
        .iter()
        .filter(|c| {
            let mut seen = BTreeSet::new();
            t.live().count() > 0 && t.live().all(|r| r.values.get(&c.name).is_some_and(|v| !v.trim().is_empty() && seen.insert(v)))
        })
        .map(|c| c.name.clone())
        .collect()
}

/// The column that names the new row for good. A number that the program gives out itself, one more than the highest,
/// comes first: nobody typed it, and a name can come twice. Then a typed column, then one that the program fills.
pub fn key_column(t: &Table, row: u32, typed: &[String]) -> Option<String> {
    let new = t.rows.iter().find(|r| r.number == row)?;
    let value = |r: &Row, c: &str| r.values.get(c).filter(|v| !v.is_empty()).cloned();
    let counted = |c: &str| {
        let old: Option<Vec<u64>> = t.live().filter(|r| r.number != row).map(|r| value(r, c)?.parse().ok()).collect();
        let next = old.filter(|o| o.len() >= 2).and_then(|o| o.into_iter().max()).and_then(|m| m.checked_add(1));
        next.is_some() && next == value(new, c).and_then(|v| v.parse().ok())
    };
    let rank = |c: &String| match (typed.contains(c), counted(c)) {
        (false, true) => Some(0),
        (true, _) => Some(1),
        (false, false) => value(new, c).map(|_| 2),
    };
    keys(t).into_iter().filter_map(|c| Some((rank(&c)?, c))).min_by_key(|(r, _)| *r).map(|(_, c)| c)
}

/// Files that are not the same in two folders.
pub fn changed_files(a: &Files, b: &Files) -> Vec<String> {
    a.keys().chain(b.keys()).collect::<BTreeSet<_>>().into_iter().filter(|n| a.get(*n) != b.get(*n)).cloned().collect()
}

/// How much of the record we understand. Places count from 0 inside the record.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Understood {
    pub bytes: usize,
    pub of: usize,
    pub unknown: Vec<Gap>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Gap {
    pub at: usize,
    pub len: usize,
}

/// `known` names the columns with an explanation: a box fills them, or the program does and we saw how.
pub fn understood(columns: &[Column], mark: usize, known: &BTreeSet<String>) -> Understood {
    let (mut at, mut bytes, mut unknown) = (mark, mark, Vec::<Gap>::new());
    for c in columns {
        let len = c.len as usize;
        if !c.name.is_empty() && known.contains(&c.name) {
            bytes += len;
        } else if let Some(last) = unknown.last_mut().filter(|g| g.at + g.len == at) {
            last.len += len;
        } else {
            unknown.push(Gap { at, len });
        }
        at += len;
    }
    Understood { bytes, of: at, unknown }
}

/// Values the shop used before for a box like this one: the column whose name starts most like the label first,
/// then the first column of small tables, which are lists to pick from. The caller types them and never writes them down.
pub fn borrow(tables: &[Table], label: &str, slots: usize) -> Vec<String> {
    let bare = |s: &str| plain(s).chars().filter(char::is_ascii_alphanumeric).collect::<String>();
    let label = bare(label);
    let mut got: Vec<(usize, String)> = Vec::new();
    for t in tables {
        for (i, c) in t.columns.iter().enumerate().filter(|(_, c)| matches!(c.kind.as_str(), "C" | "N")) {
            let name = bare(&c.name);
            let near = label.chars().zip(name.chars()).take_while(|(a, b)| a == b).count();
            let rank = if near >= 3 || (near > 0 && near == name.len().min(label.len())) {
                40 - near.min(20)
            } else if i == 0 {
                50
            } else {
                continue;
            };
            for r in t.live().take(3) {
                if let Some(v) = r.values.get(&c.name).filter(|v| !v.is_empty() && v.chars().count() <= slots) {
                    got.push((rank, v.clone()));
                }
            }
        }
    }
    got.sort_by_key(|g| g.0);
    let mut seen = BTreeSet::new();
    got.into_iter().map(|g| g.1).filter(|v| seen.insert(v.clone())).take(8).collect()
}

/// Which of these texts are a value of an old record? Such a text is never written down.
pub fn old_values(tables: &[Table], texts: &[String]) -> Vec<bool> {
    let old: BTreeSet<String> =
        tables.iter().flat_map(|t| &t.rows).flat_map(|r| r.values.values()).map(|v| plain(v)).filter(|v| v.chars().count() >= 3).collect();
    texts
        .iter()
        .map(|t| {
            let t = plain(t);
            old.contains(&t) || old.iter().any(|v| v.chars().count() >= 5 && t.contains(v.as_str()))
        })
        .collect()
}

/// Is this number the next one of a list: one more than the highest that a column holds? Then the program counts, and the box keeps it.
pub fn next_number(tables: &[Table], value: &str) -> bool {
    let Ok(n) = value.trim().parse::<u64>() else { return false };
    tables.iter().any(|t| {
        t.columns.iter().any(|c| {
            let all: Vec<u64> = t.live().filter_map(|r| r.values.get(&c.name)?.parse().ok()).collect();
            all.len() >= 2 && all.len() == t.live().count() && all.iter().max().and_then(|m| m.checked_add(1)) == Some(n)
        })
    })
}

/// Does an old record hold exactly this value? Typing it as a new key would open that record.
pub fn taken(tables: &[Table], value: &str) -> bool {
    let bare = |s: &str| s.trim().trim_start_matches('0').to_owned();
    tables.iter().flat_map(|t| &t.rows).any(|r| r.values.values().any(|v| bare(v) == bare(value)))
}

/// The values of one row that was not there before. A row of the shop is never handed out.
pub fn mine(before: &[Table], after: &[Table], file: &str, row: u32) -> Option<std::collections::BTreeMap<String, String>> {
    let find = |tables: &[Table]| tables.iter().find(|t| t.file == file).and_then(|t| t.rows.iter().find(|r| r.number == row).cloned());
    let new = find(after)?;
    let old = find(before);
    (!new.deleted && old.is_none_or(|o| o.deleted)).then(|| new.values.into_iter().collect())
}
