//! One way to read any old book, and to say what changed between two of them.

use contract::{BookSource, BookTable, FileError, FileProblem, Folder, Reader, Table};
use std::collections::BTreeSet;

mod compare;
mod field;
pub mod ntx;
mod regions;
pub use compare::{compare, whole_book};
// The format crates depend on book. Compile their readers once here so the
// dispatcher can use both without adding a dependency in the other direction.
#[path = "../../dbf/src/reader.rs"]
mod dbf;
#[path = "../../fixed/src/reader.rs"]
mod fixed;
pub use dbf::Dbf;
pub use fixed::Fixed;

pub trait Book {
    fn read(source: &BookSource) -> Result<Folder, FileError>;
}

/// Read all tables in manifest order, keeping every file for comparison.
pub fn read_book(source: &BookSource) -> Result<Folder, FileError> {
    read_tables(source, |src, spec, data, letters| match spec.reader {
        Reader::Dbf => dbf::read(src, spec, data, letters),
        Reader::Fixed => fixed::read(src, spec, data, letters),
    })
}

fn read_tables(
    source: &BookSource,
    read: impl Fn(&BookSource, &BookTable, &[u8], &text::Table) -> Result<Table, FileError>,
) -> Result<Folder, FileError> {
    let mut seen = BTreeSet::new();
    let mut tables = Vec::new();
    for table in &source.tables {
        let file = &table.file;
        if !seen.insert(file) {
            return Err(error(file, FileProblem::BadHeader, None, "the file has two table descriptions"));
        }
        let data = source.files.get(file).ok_or_else(|| error(file, FileProblem::Missing, None, "the table is missing"))?;
        let letters = text::Table::by_name(&source.storage_table)
            .ok_or_else(|| error(file, FileProblem::UnknownLetter, None, "the letter table is unknown"))?;
        tables.push(read(source, table, data, &letters)?);
    }
    Ok(Folder { tables, files: source.files.clone() })
}

// DOS paths can use either separator, even on a host that only knows one.
fn split_extension(file: &str) -> (&str, &str) {
    file.rsplit_once('.').filter(|(_, ext)| !ext.contains(['/', '\\'])).unwrap_or((file, ""))
}

fn error(file: &str, code: FileProblem, at: Option<usize>, detail: &str) -> FileError {
    FileError { file: file.into(), code, at: at.map(|n| n as u64), detail: detail.into() }
}
