//! The field list of a real book, damaged. A list that is not certain must close the book.
use book::Book;
use contract::{BookSource, BookTable, FileError, FileProblem, Folder, Reader};
use dbf::Dbf;

const FILE: &str = "BANCO.DBF";

fn accounts(damage: impl Fn(&mut Vec<u8>)) -> Result<Folder, FileError> {
    let mut data = std::fs::read("../../programs/fluxo/book/BANCO.DBF").expect("real book");
    damage(&mut data);
    Dbf::read(&BookSource {
        files: [(FILE.into(), data)].into(),
        tables: vec![BookTable { file: FILE.into(), reader: Reader::Dbf, key_column: "NCONTA".into(), layout: None }],
        storage_table: "cp850".into(),
    })
}

fn problem(damage: impl Fn(&mut Vec<u8>)) -> FileProblem {
    accounts(damage).expect_err("a damaged field list was believed").code
}

/// The second of two fields with one name would hide the first one, and nobody would check its bytes.
#[test]
fn a_field_name_is_there_and_is_there_once() {
    assert_eq!(accounts(|_| {}).expect("unchanged").tables[0].rows.len(), 22);
    assert_eq!(problem(|d| d.copy_within(32..43, 64)), FileProblem::BadHeader);
    assert_eq!(problem(|d| d[64..75].fill(0)), FileProblem::BadHeader);
}

/// Bytes between the field list and the rows are unknown to us, and a desk visit does not compare them.
#[test]
fn nothing_stands_between_the_fields_and_the_rows() {
    let extra = |d: &mut Vec<u8>| {
        let start = u16::from_le_bytes([d[8], d[9]]);
        d.splice(usize::from(start)..usize::from(start), [7; 5]);
        d[8..10].copy_from_slice(&(start + 5).to_le_bytes());
    };
    assert_eq!(problem(extra), FileProblem::BadHeader);
}

#[test]
fn a_field_has_a_size() {
    let empty = |d: &mut Vec<u8>| {
        let start = usize::from(u16::from_le_bytes([d[8], d[9]]));
        d.truncate(start);
        d[4] = 0; // no rows, so that only the size of the field is wrong
        d[10] -= d[64 + 16];
        d[64 + 16] = 0;
    };
    assert_eq!(problem(empty), FileProblem::BadHeader);
}
