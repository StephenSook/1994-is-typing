//! The tables that the map does not describe. The same reader reads them as the ones that it does describe.
use crate::{Reason, reason};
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

/// Nobody said what their key is. The first column stands in for it, and no question about these tables asks for a key.
pub fn read<'a>(book: &BookSource, files: impl IntoIterator<Item = &'a String>) -> Result<Vec<Table>, Reason> {
    let spec = |file: &String| {
        let name = book.files.get(file).and_then(|d| d.get(32..43)).unwrap_or_default();
        let name: Vec<u8> = name.iter().copied().take_while(|b| *b != 0).collect();
        let letters = text::Table::by_name(&book.storage_table);
        let key = name.iter().filter_map(|b| letters.as_ref()?.letter(*b)).collect::<String>();
        BookTable { file: file.clone(), reader: Reader::Dbf, key_column: key.trim_end_matches(' ').into(), layout: None }
    };
    let specs: Vec<_> = files.into_iter().map(spec).collect();
    book::read_these(book, &specs).map_err(|e| reason("file", &e.file, &e.detail))
}
