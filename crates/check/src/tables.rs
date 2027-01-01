//! The tables that the map does not describe. The same reader reads them as the ones that it does describe.
use crate::{Reason, keys, reason};
use contract::{BookSource, BookTable, Reader, Table};

/// `CODCLI N5, VALOR N12.2`: what the program expects to find in a DBF table. None for a file with fixed places.
pub fn columns(t: &Table) -> Option<String> {
    let one = |c: &contract::Column| {
        let places = if c.places > 0 { format!(".{}", c.places) } else { String::new() };
        format!("{} {}{}{places}", c.name, c.kind, c.len)
    };
    is_dbf(t).then(|| t.columns.iter().map(one).collect::<Vec<_>>().join(", "))
}

pub fn is_dbf(t: &Table) -> bool {
    t.columns.first().is_some_and(|c| matches!(c.kind.as_str(), "C" | "N" | "F" | "D" | "L" | "M"))
}

/// Whether a column can hold these bytes, which are written as hex. Stars stand for a number that did not fit.
pub fn can_hold(c: &contract::Column, hex: &str) -> bool {
    let cell: Vec<u8> = (0..hex.len() / 2).filter_map(|n| u8::from_str_radix(hex.get(2 * n..2 * n + 2)?, 16).ok()).collect();
    let only = |signs: &[u8]| cell.iter().all(|b| signs.contains(b));
    match c.kind.as_str() {
        "N" | "F" => only(b" ") || std::str::from_utf8(&cell).is_ok_and(|s| keys::number(s).is_some_and(|n| part(&n) <= c.places.into())),
        "L" => only(b" ?TtFfYyNn"),
        "digits" => only(b" \x000123456789"),
        _ => true,
    }
}

/// How many digits stand behind the point, without zeros at the end.
fn part(number: &str) -> usize {
    number.split_once('.').map_or(0, |(_, part)| part.len())
}

/// Nobody said what their key is. The number of the place in the file stands in for it.
pub fn read<'a>(book: &BookSource, files: impl IntoIterator<Item = &'a String>) -> Result<Vec<Table>, Reason> {
    let spec = |file: &String| {
        let name = book.files.get(file).and_then(|d| d.get(32..43)).unwrap_or_default();
        let name: Vec<u8> = name.iter().copied().take_while(|b| *b != 0).collect();
        let letters = text::Table::by_name(&book.storage_table);
        let key = name.iter().filter_map(|b| letters.as_ref()?.letter(*b)).collect::<String>();
        BookTable { file: file.clone(), reader: Reader::Dbf, key_column: key.trim_end_matches(' ').into(), layout: None }
    };
    let specs: Vec<_> = files.into_iter().map(spec).collect();
    let mut tables = book::read_these(book, &specs).map_err(|e| reason("file", &e.file, &e.detail))?;
    tables.iter_mut().flat_map(|t| &mut t.rows).for_each(|r| r.key = r.number.to_string());
    Ok(tables)
}
