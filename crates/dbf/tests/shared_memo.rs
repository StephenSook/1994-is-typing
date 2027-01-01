//! Many rows may point at one text. How much of that is allowed grows with the files of the shop.
use contract::{BookSource, BookTable, Reader};
use dbf::{Book, Dbf};

/// 22 rows that all point at one note of 1 MB, and another file of this size beside them.
fn shop(other: usize) -> BookSource {
    let mut data = vec![0x83, 126, 12, 31, 22, 0, 0, 0, 97, 0, 14, 0];
    data.resize(32, 0);
    for (name, kind, len) in [(b"ID", b'N', 3), (b"NO", b'M', 10)] {
        let mut field = [0; 32];
        field[..2].copy_from_slice(name);
        (field[11], field[16]) = (kind, len);
        data.extend(field);
    }
    data.push(13);
    for id in 1..=22 {
        data.extend(format!(" {id:>3}{:>10}", 1).bytes());
    }
    data.push(26);
    let mut memo = vec![0; 512];
    memo.extend(vec![b'x'; 1 << 20]);
    memo.push(26);
    BookSource {
        files: [("SHOP.DBF".into(), data), ("SHOP.DBT".into(), memo), ("PICTURE.DAT".into(), vec![0; other])].into(),
        tables: vec![BookTable { file: "SHOP.DBF".into(), reader: Reader::Dbf, key_column: "ID".into(), layout: None }],
        storage_table: "cp437".into(),
    }
}

#[test]
fn a_shop_with_large_other_files_can_still_open_its_book() {
    let rows = Dbf::read(&shop(8 << 20)).expect("a large shop").tables.remove(0).rows;
    assert_eq!(rows.len(), 22);
    assert!(rows.iter().enumerate().all(|(i, r)| r.key == (i + 1).to_string() && r.values["NO"].len() == 1 << 20));
    // The same rows in a small folder ask for more text than all its files could hold.
    assert!(Dbf::read(&shop(0)).expect_err("a small shop").detail.contains("too many rows share one memo"));
}
