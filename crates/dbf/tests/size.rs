//! How many rows a book may have. The rows take far more memory than the file, so they are counted before they are built.
use contract::{BookSource, BookTable, FileProblem, Reader};
use dbf::{Book, Dbf};
use std::collections::BTreeMap;

/// A table with these text columns, and `rows` rows that hold one letter in the first column.
fn book(columns: &[u8], rows: u32) -> BookSource {
    let width = 1 + columns.iter().map(|n| u16::from(*n)).sum::<u16>();
    let head = 33 + 32 * columns.len() as u16;
    let mut data = vec![3, 126, 12, 31];
    data.extend(rows.to_le_bytes());
    data.extend(head.to_le_bytes());
    data.extend(width.to_le_bytes());
    data.resize(32, 0);
    for (i, len) in columns.iter().enumerate() {
        let mut field = [0; 32];
        field[..3].copy_from_slice(format!("C{i:02}").as_bytes());
        (field[11], field[16]) = (b'C', *len);
        data.extend(field);
    }
    data.push(13);
    let mut row = vec![b' '; usize::from(width)];
    row[1] = b'A';
    data.extend(row.repeat(rows as usize));
    data.push(26);
    BookSource {
        tables: vec![BookTable { file: "BIG.DBF".into(), reader: Reader::Dbf, key_column: "C00".into(), layout: None }],
        storage_table: "cp437".into(),
        files: BTreeMap::from([("BIG.DBF".into(), data)]),
    }
}

/// 2 MB on the disk.
#[test]
fn a_million_tiny_rows_are_refused() {
    let Err(why) = Dbf::read(&book(&[1], 1_000_000)) else { panic!("a million rows were read") };
    assert_eq!((why.code, why.file.as_str()), (FileProblem::BadHeader, "BIG.DBF"));
    assert!(why.detail.contains("too many rows"), "{}", why.detail);
}

/// Two tables of one book share the room, so many files with many rows do not help either.
#[test]
fn the_tables_of_a_book_share_the_room() {
    let mut two = book(&[1], 300_000);
    assert!(Dbf::read(&two).is_ok());
    let data = two.files["BIG.DBF"].clone();
    two.files.insert("MORE.DBF".into(), data);
    two.tables.push(BookTable { file: "MORE.DBF".into(), ..two.tables[0].clone() });
    assert_eq!(Dbf::read(&two).map(|_| ()).map_err(|e| e.file), Err("MORE.DBF".into()));
}

/// Twelve columns and 178 bytes, like a customer of S.C.C.V.
#[test]
fn a_hundred_thousand_normal_rows_open() {
    let normal = [5, 35, 30, 14, 8, 2, 15, 11, 18, 2, 29, 8];
    assert_eq!(Dbf::read(&book(&normal, 100_000)).expect("a large shop").tables[0].rows.len(), 100_000);
}
