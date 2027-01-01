//! Two rows may share one text, and two texts may stand side by side. But no text starts in the middle of another one: the next
//! change of the one would write over the other.
use contract::{BookSource, BookTable, Reader};
use dbf::{Book, Dbf, whole_table};

/// Two rows. The first one has a text of 600 bytes that starts at block 1, and the second one the text at this block.
fn book(second: u32) -> BookSource {
    let mut data = vec![0x83, 126, 12, 31, 2, 0, 0, 0, 97, 0, 14, 0];
    data.resize(32, 0);
    for (name, kind, len) in [(b"ID", b'N', 3), (b"NO", b'M', 10)] {
        let mut field = [0; 32];
        field[..2].copy_from_slice(name);
        (field[11], field[16]) = (kind, len);
        data.extend(field);
    }
    data.push(13);
    for (id, block) in [(1, 1), (2, second)] {
        data.extend(format!(" {id:>3}{block:>10}").bytes());
    }
    data.push(26);
    // Block 1 and 2 hold the first text, block 3 the other one. Block 4 is the next free one.
    let mut memo = vec![4, 0, 0, 0];
    memo.resize(512, 0);
    memo.extend([b'x'; 600]);
    memo.push(26);
    memo.resize(3 * 512, 0);
    memo.extend(b"short\x1a");
    BookSource {
        files: [("TWO.DBF".into(), data), ("TWO.DBT".into(), memo)].into(),
        tables: vec![BookTable { file: "TWO.DBF".into(), reader: Reader::Dbf, key_column: "ID".into(), layout: None }],
        storage_table: "cp437".into(),
    }
}

#[test]
fn no_text_starts_inside_another_one() {
    let whole = |second: u32| {
        let book = book(second);
        let table = Dbf::read(&book).expect("rows").tables.remove(0);
        whole_table(&book, &table).map_err(|e| e.detail)
    };
    assert_eq!(whole(3), Ok(()), "side by side");
    assert_eq!(whole(1), Ok(()), "shared");
    assert_eq!(whole(2), Err("two texts of the memo file overlap".into()));
}
