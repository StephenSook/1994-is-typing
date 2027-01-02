//! What a box shows, and what stands in the file for one typed record. These are plain facts. Nothing here says that a map is right.

use super::{evidence::Files, evidence::is_number, evidence::tables, look::Frame, look::border};
use contract::{BoxRule, Column, DateOrder, FormMap, Row, Rows, Table, Vals};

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

/// The bytes of the whole column for a typed value, with the fill. There is one form for each kind of column and no second one: a program
/// that stores it in another way gets a no. None: this value has no such form.
fn stored(b: &BoxRule, column: &Column, table: &text::Table, value: &str) -> Option<Vec<u8>> {
    let len = column.len as usize;
    let letters = |s: &str| s.chars().map(|c| table.byte(c)).collect::<Option<Vec<u8>>>();
    let filled = |mut bytes: Vec<u8>, with: u8| (bytes.len() <= len).then(|| (bytes.resize(len, with), bytes).1);
    if column.kind == "D" {
        let parts: Vec<&str> = value.split('/').collect();
        let (date, [a, m, z]) = (b.date.as_ref()?, <[&str; 3]>::try_from(parts).ok()?);
        let (day, month, year) = match date.order {
            DateOrder::Dmy => (a, m, z),
            DateOrder::Mdy => (m, a, z),
            DateOrder::Ymd => (z, m, a),
        };
        let century = if date.year_digits == 2 { "19" } else { "" };
        return letters(&format!("{century}{year}{month}{day}")).filter(|d| d.len() == len);
    }
    if is_number(&column.kind) {
        let places = usize::from(column.places);
        let (whole, part) = value.split_once(['.', ',']).unwrap_or((value, ""));
        let (whole, part) = (whole.parse::<u32>().ok()?, format!("{part:0<places$}"));
        let digits = format!("{whole}{part}");
        let text = match column.kind.as_str() {
            _ if part.len() != places => return None,
            "N" | "F" if places == 0 => format!("{whole:>len$}"),
            "N" | "F" => format!("{:>len$}", format!("{whole}.{part}")),
            "digits" => format!("{digits:>len$}"),
            _ => {
                let bytes = digits.parse::<u32>().ok()?.to_le_bytes();
                return (len <= 4 && bytes[len..].iter().all(|b| *b == 0)).then(|| bytes[..len].to_vec());
            }
        };
        return Some(text.into_bytes()).filter(|t| t.len() == len);
    }
    // The marks of a pattern stand in the box, so they belong to what was saved.
    let mut left = value.chars();
    let text = match &b.mask {
        Some(mask) => {
            letters(&mask.chars().map(|m| if matches!(m, '9' | 'A' | 'X') { left.next().unwrap_or(' ') } else { m }).collect::<String>())?
        }
        None => letters(value)?,
    };
    match column.kind.as_str() {
        "text-len" => filled([&[u8::try_from(text.len()).ok()?][..], &text].concat(), 0),
        "text-nul" => filled(text, 0),
        _ => filled(text, b' '),
    }
}

/// Does the file hold this record now? Exactly one row is new, every other row is as it was, and each box of the map has exactly the bytes of
/// its typed value in its column, with the fill. No letter is folded and no mark is left out. Gives back why not.
pub fn found(map: &FormMap, before: &Files, after: &Files, typed: &Vals) -> Result<(), String> {
    let letters = text::Table::by_name(&map.text.storage.table).ok_or("no such letter table")?;
    let table = |files: &Files| tables(files, letters.name()).into_iter().find(|t| t.file == map.file);
    let (Some(old), Some(new)) = (table(before), table(after)) else { return Err(format!("{} cannot be read", map.file)) };
    let row = one_new(&old, &new).ok_or_else(|| format!("{} does not hold exactly one more record beside the old ones", map.file))?;
    let holds = |b: &&BoxRule| {
        let column = new.columns.iter().find(|c| c.name == b.column);
        let want = column.and_then(|c| stored(b, c, &letters, typed.get(&b.key).map_or("", String::as_str)));
        want.is_some_and(|w| row.bytes.get(&b.column) == Some(&text::raw_hex(&w)))
    };
    let other: Vec<&str> = map.boxes.iter().filter(|b| !holds(b)).map(|b| b.key.as_str()).collect();
    if other.is_empty() { Ok(()) } else { Err(format!("other bytes than the typed ones stand in the file for: {}", other.join(", "))) }
}

/// The one living row that was not there before. It can stand in the place of a deleted one.
fn one_new<'a>(old: &Table, new: &'a Table) -> Option<&'a Row> {
    let mut fresh = new.rows.iter().enumerate().filter(|(i, r)| old.rows.get(*i) != Some(*r));
    let (at, row) = fresh.next().filter(|_| new.rows.len() >= old.rows.len())?;
    (fresh.next().is_none() && !row.deleted && old.rows.get(at).is_none_or(|o| o.deleted)).then_some(row)
}
