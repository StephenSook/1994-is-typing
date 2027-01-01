//! Two records with one key are found before any row is built.
use book::{read_book, twin_key};
use contract::{BookSource, BookTable, Reader};

/// A DBF file with one number column of this width and these rows.
fn one_column(width: u8, rows: &[Vec<u8>]) -> BookSource {
    let mut d = vec![0; 65];
    d[0] = 3;
    d[4..8].copy_from_slice(&(rows.len() as u32).to_le_bytes());
    (d[8], d[10]) = (65, 1 + width);
    d[32..34].copy_from_slice(b"ID");
    (d[43], d[48], d[64]) = (b'N', width, 13);
    d.extend(rows.concat());
    let table = BookTable { file: "ONE.DBF".into(), reader: Reader::Dbf, key_column: "ID".into(), layout: None };
    BookSource { files: [("ONE.DBF".into(), d)].into(), tables: vec![table], storage_table: "cp437".into() }
}

#[test]
fn a_second_key_is_found_and_a_deleted_one_is_none() {
    let rows = |rows: &[&[u8]]| one_column(2, &rows.iter().map(|r| r.to_vec()).collect::<Vec<_>>());
    assert_eq!(twin_key(&rows(&[b"  1", b"  2", b"  1"])), Some("ONE.DBF"));
    assert_eq!(twin_key(&rows(&[b"  1", b"* 1", b"* 1", b"  2"])), None);
    // Too many rows for the file, and no key column: the reader says what is wrong.
    let mut cut = rows(&[b"  1", b"  2"]);
    cut.files.get_mut("ONE.DBF").expect("file")[4] = 9;
    assert_eq!(twin_key(&cut), None);
    assert!(read_book(&cut).is_err());
    let mut other = rows(&[b"  1", b"  1"]);
    other.tables[0].key_column = "NO".into();
    assert_eq!(twin_key(&other), None);
}

/// It stops at the second row. Building the rows of this file takes about half a second and 70 MB.
#[test]
fn a_hundred_thousand_equal_keys_cost_nothing() {
    let book = one_column(1, &vec![b" 1".to_vec(); 100_000]);
    let start = std::time::Instant::now();
    for _ in 0..100 {
        assert_eq!(twin_key(&book), Some("ONE.DBF"));
    }
    assert!(start.elapsed().as_millis() < 500, "{:?}", start.elapsed());
}
