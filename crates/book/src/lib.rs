//! One way to read any old book, and to say what changed between two of them.

use contract::{BookSource, BookTable, FileError, FileProblem, Folder, Reader, Table};
use std::collections::BTreeSet;

pub mod cdx;
mod compare;
mod field;
pub mod ntx;
mod regions;
mod twins;
mod when;
pub use compare::{compare, is_stock_index, whole_book};
// The format crates depend on book. Compile their readers once here so the
// dispatcher can use both without adding a dependency in the other direction.
#[path = "../../dbf/src/reader.rs"]
mod dbf;
#[path = "../../fixed/src/reader.rs"]
mod fixed;
#[path = "../../dbf/src/whole.rs"]
mod whole;
pub use dbf::{Dbf, memo_name, texts_of};
pub use fixed::Fixed;
pub use twins::twin_key;
pub use when::{day_exists, is_day};
pub use whole::whole_table;

pub trait Book {
    fn read(source: &BookSource) -> Result<Folder, FileError>;
}

/// Read all tables in manifest order, keeping every file for comparison.
pub fn read_book(source: &BookSource) -> Result<Folder, FileError> {
    Ok(Folder { tables: read_these(source, &source.tables)?, files: source.files.clone() })
}

/// The same for tables that the book does not describe itself.
pub fn read_these(source: &BookSource, tables: &[BookTable]) -> Result<Vec<Table>, FileError> {
    read_tables(source, tables, |src, spec, data, letters, room| match spec.reader {
        Reader::Dbf => dbf::read(src, spec, data, letters, room),
        Reader::Fixed => fixed::read(src, spec, data, letters, room),
    })
}

/// What the rows of one book may take, counted in cells. A cell takes about 350 bytes of memory, however short it is, so a
/// file of 2 MB with a million tiny rows would need more than 1 GB. This is enough for 100,000 rows of 17 columns.
struct Room(u64);

impl Room {
    const CELLS: u64 = 2_000_000;
    /// A row by itself takes as much as three more cells.
    const ROW: u64 = 3;

    /// Asked before the first row is built.
    fn take(&mut self, file: &str, rows: u64, columns: usize) -> Result<(), FileError> {
        let cells = rows.checked_mul(columns as u64 + Self::ROW);
        self.0 = cells
            .and_then(|n| self.0.checked_sub(n))
            .ok_or_else(|| error(file, FileProblem::BadHeader, None, "the book has too many rows to read at once"))?;
        Ok(())
    }
}

fn read_tables(
    source: &BookSource,
    specs: &[BookTable],
    read: impl Fn(&BookSource, &BookTable, &[u8], &text::Table, &mut Room) -> Result<Table, FileError>,
) -> Result<Vec<Table>, FileError> {
    let mut seen = BTreeSet::new();
    let mut tables = Vec::new();
    let mut room = Room(Room::CELLS);
    for table in specs {
        let file = &table.file;
        if !seen.insert(file) {
            return Err(error(file, FileProblem::BadHeader, None, "the file has two table descriptions"));
        }
        let data = source.files.get(file).ok_or_else(|| error(file, FileProblem::Missing, None, "the table is missing"))?;
        let letters = text::Table::by_name(&source.storage_table)
            .ok_or_else(|| error(file, FileProblem::UnknownLetter, None, "the letter table is unknown"))?;
        tables.push(read(source, table, data, &letters, &mut room)?);
    }
    Ok(tables)
}

// DOS paths can use either separator, even on a host that only knows one.
fn split_extension(file: &str) -> (&str, &str) {
    file.rsplit_once('.').filter(|(_, ext)| !ext.contains(['/', '\\'])).unwrap_or((file, ""))
}

fn error(file: &str, code: FileProblem, at: Option<usize>, detail: &str) -> FileError {
    FileError { file: file.into(), code, at: at.map(|n| n as u64), detail: detail.into() }
}
