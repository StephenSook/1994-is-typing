//! Invented sample book. The writer is test code only.
use contract::{BookSource, BookTable, FixedColumn, FixedLayout, Reader, SideChange, SideKind};

pub const DBF: &str = "SAMPLE.DBF";
pub const FIXED: &str = "SAMPLE.DAT";

/// The list of its files, as the checker wants it.
#[allow(dead_code)]
pub const FILES: &str = include_str!("sample-files.json");

pub fn allow(file: &str, kind: SideKind) -> SideChange {
    SideChange { file: file.into(), kind, column: None, note: "sample".into() }
}

pub fn mixed() -> BookSource {
    let mut dbf = vec![0; 130];
    dbf[0] = 0x83;
    dbf[4] = 2;
    dbf[8] = 130;
    dbf[10] = 20;
    for (at, name, kind, width) in [(32, "ID", b'N', 3), (64, "NAME", b'C', 6), (96, "NOTE", b'M', 10)] {
        dbf[at..at + name.len()].copy_from_slice(name.as_bytes());
        dbf[at + 11] = kind;
        dbf[at + 16] = width;
    }
    dbf[128] = 13;
    dbf.extend_from_slice(b"   1sample         1  23sample          \x1a");
    let mut memo = vec![0; 512];
    // The next free block.
    memo[0] = 2;
    memo.extend_from_slice(b"sample\x1a");
    let layout = FixedLayout {
        record_bytes: 10,
        header_bytes: 2,
        columns: vec![
            FixedColumn { name: "ID".into(), at: 0, len: 2, kind: "i16-le".into(), places: None },
            FixedColumn { name: "NAME".into(), at: 3, len: 6, kind: "text".into(), places: None },
        ],
    };
    BookSource {
        files: [
            (DBF.into(), dbf),
            ("SAMPLE.DBT".into(), memo),
            ("SAMPLE.IDX".into(), vec![0; 8]),
            ("COUNT.DAT".into(), vec![1]),
            (FIXED.into(), b"HD\x01\x00.sample.".to_vec()),
        ]
        .into(),
        tables: vec![
            BookTable { file: DBF.into(), reader: Reader::Dbf, key_column: "ID".into(), layout: None },
            BookTable { file: FIXED.into(), reader: Reader::Fixed, key_column: "ID".into(), layout: Some(layout) },
        ],
        storage_table: "cp860".into(),
    }
}
