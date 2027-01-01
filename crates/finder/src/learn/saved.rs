//! Is the record saved? Only the real checker in `crates/check` says so. It is asked when there is one new living row and when
//! `proof` found that the old program itself showed the record after a new start.

use super::{evidence::Files, evidence::LAYOUTS, evidence::same_value, evidence::tables, look::Frame, look::border};
use check::{Input, book_sha};
use contract::*;
use serde::{Deserialize, Serialize};

/// What the real checker said. Only it can lead away from `NotSaved`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Saved,
    /// The program wrote a date by itself, into the record or into the head of its file. Nobody tells us which day its computer
    /// had, so the record is saved and the date is not proven, also when it looks right.
    SavedDateNotProven,
    #[default]
    NotSaved,
}

/// Facts for the caller.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Said {
    pub state: State,
    /// The checker's own reason when it said no.
    pub why: Option<String>,
    /// Every difference between a typed value and the stored one, also those that the marks explain.
    pub differences: Vec<Difference>,
    pub key: Option<String>,
    /// The old program showed the record, this many lines away from where it was typed.
    pub shown_at: Option<i32>,
    pub row: Option<u32>,
    /// New living rows in the file, whatever they hold.
    pub rows: usize,
    /// Nobody could read the file, so `rows` says nothing. The old program can leave a row there that breaks its own layout.
    pub unread: bool,
    pub other_files: Vec<String>,
    /// The files with such a date, for `SavedDateNotProven`.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub undated: Vec<String>,
    /// Files that the save changed and that nobody has read as a whole.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub not_read: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Difference {
    pub field: String,
    /// Our own typed value, never one of an old record.
    pub typed: String,
    pub stored: String,
    /// "marks", "capitals", "number", a date order, or "wrong".
    pub kind: String,
}

/// What a box shows, without fill and without the printed marks of its pattern.
pub fn read_box(frame: &Frame, table: &text::Table, b: &BoxRule, shift: i32) -> Option<String> {
    let row = usize::try_from(i32::from(b.at.0) + shift).ok().filter(|r| *r < frame.rows)?;
    let (c, n) = (usize::from(b.at.1), usize::from(b.at.2));
    let start = row * Rows::COLS + c;
    let shown: String = frame.cells.get(start..start + n)?.iter().map(|&x| fill_as_space(x, table)).collect();
    Some(without_marks(b.mask.as_deref(), b.date.is_some(), &shown))
}

pub fn fill_as_space(byte: u8, table: &text::Table) -> char {
    match table.picture(byte) {
        Some(p) if byte >= 32 && !border(p) && p != '\u{a0}' => p,
        _ => ' ',
    }
}

pub fn without_marks(mask: Option<&str>, date: bool, shown: &str) -> String {
    let bare = match mask {
        Some(m) => m
            .chars()
            .zip(shown.chars().chain(std::iter::repeat(' ')))
            .filter(|(m, _)| matches!(m, '9' | 'A' | 'X'))
            .map(|(_, c)| c)
            .collect(),
        None => shown.to_owned(),
    };
    if date && !bare.chars().any(|c| c.is_ascii_digit()) {
        return String::new();
    }
    bare.trim().to_owned()
}

/// Look for the whole record on the screen: the same boxes, all on the same number of lines up or down.
pub fn shown(frame: &Frame, table: &text::Table, map: &FormMap, asked: &Vals) -> Option<(i32, Vals)> {
    let mut shifts: Vec<i32> = (-24..=24).collect();
    shifts.sort_by_key(|s| s.abs());
    shifts.into_iter().find_map(|s| {
        let got: Vals = map.boxes.iter().filter_map(|b| Some((b.key.clone(), read_box(frame, table, b, s)?))).collect();
        (got == *asked).then_some((s, got))
    })
}

/// The bytes that the approved value must become. Two forms, because some programs keep the marks in the file.
fn bytes_for(b: &BoxRule, kind: &str, table: &text::Table, value: &str) -> Vec<String> {
    let hex = |s: &str| text::raw_hex(&s.chars().filter_map(|c| table.byte(c)).collect::<Vec<_>>());
    if value.is_empty() {
        return vec![String::new()];
    }
    if let Some(d) = &b.date {
        let p: Vec<&str> = value.split('/').collect();
        let [a, m, z] = p[..] else { return Vec::new() };
        let (day, month, year) = match d.order {
            DateOrder::Dmy => (a, m, z),
            DateOrder::Mdy => (m, a, z),
            DateOrder::Ymd => (z, m, a),
        };
        let year = if d.year_digits == 2 { format!("19{year}") } else { year.to_owned() };
        return vec![hex(&format!("{year}{month}{day}"))];
    }
    if let (Some(n), "digits" | "i32-le") = (&b.number, kind) {
        // The point is not stored: 12.50 is 1250 cents.
        let (whole, part) = value.split_once('.').unwrap_or((value, ""));
        let cents = format!("{whole}{part:0<width$}", width = usize::from(n.places));
        let digits = cents.trim_start_matches('0').to_owned();
        return match cents.parse::<i32>() {
            Ok(c) if kind == "i32-le" => vec![text::raw_hex(&c.to_le_bytes())],
            Ok(_) => vec![hex(&cents), hex(&digits)],
            Err(_) => Vec::new(),
        };
    }
    if let (Some(n), "u8" | "i16-le") = (&b.number, kind) {
        // These count whole things, and the reader never moves a point in them.
        return match (n.places, value.parse::<i16>()) {
            (0, Ok(v)) if kind == "i16-le" => vec![text::raw_hex(&v.to_le_bytes())],
            (0, Ok(v)) => u8::try_from(v).map(|v| vec![text::raw_hex(&[v])]).unwrap_or_default(),
            _ => Vec::new(),
        };
    }
    // The screen can show a comma. The file always has a point.
    let mark = b.number.as_ref().map(|n| n.decimal.as_str()).filter(|_| kind == "N" || kind == "F");
    let mut got = vec![hex(&mark.map_or(value.to_owned(), |mark| value.replace(mark, ".")))];
    if let Some(mask) = &b.mask {
        let mut left = value.chars();
        let marked: String = mask.chars().map(|m| if matches!(m, '9' | 'A' | 'X') { left.next().unwrap_or(' ') } else { m }).collect();
        got.push(hex(marked.trim_end()));
    }
    got
}

/// The one place that can say "saved". `seen`: what `proof` says about the new start: the values on the screen, how many lines away from
/// the form, and the screen.
pub(super) fn saved(map: &FormMap, before: &Files, after: &Files, asked: &Vals, seen: Option<Result<&(Vals, i32, Frame), &str>>) -> Said {
    let mut said = Said { other_files: super::evidence::changed_files(before, after), ..Said::default() };
    said.other_files.retain(|f| *f != map.file);
    let no = |mut said: Said, why: &str| {
        said.why = Some(why.into());
        said
    };
    let Some(letters) = text::Table::by_name(&map.text.storage.table) else {
        return no(Said { unread: true, ..said }, "no such letter table");
    };
    let (old, new) = (tables(before, letters.name()), tables(after, letters.name()));
    let find = |t: &[Table]| t.iter().find(|t| t.file == map.file).cloned();
    let (Some(old), Some(new)) = (find(&old), find(&new)) else { return no(Said { unread: true, ..said }, "the table cannot be read") };
    let fresh: Vec<&Row> = new.live().filter(|r| !old.live().any(|o| o.number == r.number)).collect();
    said.rows = fresh.len();
    let [row] = fresh[..] else { return no(said, &format!("{} new living rows, and one is wanted", fresh.len())) };
    said.row = Some(row.number);
    let Some(key) = row.values.get(&map.key_column).cloned().filter(|k| !k.is_empty()) else { return no(said, "the new row has no key") };
    said.key = Some(key.clone());
    let mut bytes = Vals::new();
    for b in &map.boxes {
        let want = asked.get(&b.key).cloned().unwrap_or_default();
        let stored = row.values.get(&b.column).cloned().unwrap_or_default();
        if stored != want {
            let kind = new.columns.iter().find(|c| c.name == b.column).and_then(|c| same_value(&c.kind, &stored, &want)).unwrap_or("wrong");
            said.differences.push(Difference { field: b.key.clone(), typed: want.clone(), stored, kind: kind.into() });
        }
        let column = row.bytes.get(&b.column).cloned().unwrap_or_default();
        let kind = new.columns.iter().find(|c| c.name == b.column).map_or("", |c| c.kind.as_str());
        let ways = bytes_for(b, kind, &letters, &want);
        bytes.insert(
            b.key.clone(),
            ways.iter().find(|w| trimmed(&column) == **w || column == **w).or(ways.first()).cloned().unwrap_or_default(),
        );
    }
    let (readback, shift, frame) = match seen {
        None => return no(said, "the old program was not opened again"),
        Some(Err(why)) => return no(said, why),
        Some(Ok(seen)) => seen,
    };
    said.shown_at = Some(*shift);
    // The key must stand on that screen too, in its box or where the program prints it.
    // Its box was read already. Any other place counts only outside the boxes: a house number is no number of a record.
    let boxed = map.boxes.iter().any(|b| b.column == map.key_column);
    let mut lines: Vec<Vec<char>> = (0..frame.rows).map(|r| frame.letters(&letters, r)).collect();
    for b in &map.boxes {
        let row = usize::try_from(i32::from(b.at.0) + shift).ok().and_then(|r| lines.get_mut(r));
        row.into_iter().flatten().skip(b.at.1.into()).take(b.at.2.into()).for_each(|c| *c = ' ');
    }
    let on_screen = boxed || lines.iter().any(|line| stands_alone(line, key.trim()));
    if !on_screen {
        return no(said, "the screen after the new start does not show the key of the row");
    }
    let given = before.get(LAYOUTS).and_then(|j| serde_json::from_slice::<Vec<BookTable>>(j).ok()).unwrap_or_default();
    let dbase = BookTable { file: map.file.clone(), reader: Reader::Dbf, key_column: map.key_column.clone(), layout: None };
    let spec = vec![given.into_iter().find(|t| t.file == map.file).unwrap_or(dbase)];
    let real = |files: &Files| files.iter().filter(|(n, _)| *n != LAYOUTS).map(|(n, d)| (n.clone(), d.clone())).collect();
    let book = |files: &Files| BookSource { files: real(files), tables: spec.clone(), storage_table: letters.name().into() };
    let (parent, saved) = (book(before), book(after));
    let id = |n: u8| format!("00000000-0000-4000-8000-0000000000{n:02x}");
    let rows = old.live().count() as u32;
    let typed = Typed {
        file: map.file.clone(),
        changed_row_key: key.clone(),
        file_row_key: key.clone(),
        screen_row_key: key,
        asked: asked.clone(),
        screen_readback: readback.clone(),
        found: asked.clone(),
        asked_bytes: bytes.clone(),
        found_bytes: bytes,
        not_seen_on_screen: Vec::new(),
        reopened_same: true,
        rows_before: rows,
        rows_after: rows + 1,
    };
    // Nobody described a program that we are learning, also when it is one of ours: the learner has to find the same by itself.
    // Its files are taken as they were before the save, the program itself among them, and a tag that the save changed does not
    // count as known. The lists inside the checker know only the files of the book.
    let map = &FormMap { program_id: format!("learned-{}", map.program_id), ..map.clone() };
    let files = check::files_of(&[&parent, &saved], map);
    let files = match files {
        Ok(files) => files,
        Err(r) => return no(said, &format!("the checker: {} {}: {}", r.code, r.about, r.why)),
    };
    let input = Input {
        job: Job::Add {
            id: id(1),
            device_id: id(2),
            shop_id: id(3),
            place: Place::Cloud,
            place_version: 1,
            form_id: map.form_id.clone(),
            form_version: map.version,
            values: asked.clone(),
            draft: None,
        },
        map: map.clone(),
        fields: Vec::new(),
        files,
        parent_rev: 0,
        parent_sha: book_sha(&parent.files),
        row_version: None,
        target_rev: None,
        undoes: None,
        machine_days: None,
        draft: ReceiptDraft {
            job_id: id(1),
            place: Place::Cloud,
            parent_rev: 0,
            sha: book_sha(&saved.files),
            ms: 1,
            other_files_changed: said.other_files.clone(),
            proof: Proof::Add { typed, old_rows_same: true },
        },
    };
    // Nobody tells us which day the old computer had, and we do not take it from this computer's clock.
    match check::check_but_the_days(&input, &parent, &saved) {
        Ok(rest) => {
            said.state = if rest.days.is_empty() { State::Saved } else { State::SavedDateNotProven };
            (said.undated, said.not_read) = (rest.days, rest.files);
        }
        Err(e) => said.why = e.first().map(|r| format!("the checker: {} {}: {}", r.code, r.about, r.why)),
    }
    said
}

/// Does this key stand in the line by itself? 12 is no part of 312, of 12.50, of 12/05/26 or of 12A. 00012 is the same number.
pub fn stands_alone(line: &[char], key: &str) -> bool {
    let key: Vec<char> = key.chars().collect();
    let number = !key.is_empty() && key.iter().all(char::is_ascii_digit);
    let part = |at: Option<usize>, next: Option<usize>| {
        let c = |i: Option<usize>| i.and_then(|i| line.get(i)).copied().unwrap_or(' ');
        c(at).is_alphanumeric() || (number && matches!(c(at), '.' | ',' | '/' | ':' | '-') && c(next).is_ascii_digit())
    };
    !key.is_empty()
        && line.windows(key.len()).enumerate().any(|(i, w)| {
            let end = i + key.len();
            let zeros = if number { line[..i].iter().rev().take_while(|c| **c == '0').count() } else { 0 };
            let first = i - zeros;
            w == key && !part(first.checked_sub(1), first.checked_sub(2)) && !part(Some(end), Some(end + 1))
        })
}

/// Stored bytes without the spaces that fill the column.
fn trimmed(hex: &str) -> &str {
    let mut h = hex;
    while let Some(rest) = h.strip_suffix("20").filter(|r| r.len().is_multiple_of(2)) {
        h = rest;
    }
    while let Some(rest) = h.strip_prefix("20") {
        h = rest;
    }
    h
}
