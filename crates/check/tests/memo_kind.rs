//! A table says with its first byte how the texts in its memo file are kept. 0x03 says that it has none. These tests give such a
//! table a column for texts, put it beside a real save of S.C.C.V. and send the whole add through the check.
mod saves;

use check::{Input, Reason};
use contract::{BookSource, SideChange, SideKind};
use saves::{ask, replay};

const TABLE: &str = "NOTES.DBF";
const TEXTS: &str = "NOTES.DBT";

/// One row with a name and a text in block 1.
fn notes(version: u8) -> Vec<u8> {
    let mut d = vec![0; 32];
    (d[0], d[1], d[2], d[3], d[4], d[8], d[10]) = (version, 126, 12, 31, 1, 97, 19);
    for (name, kind, len) in [("NAME", b'C', 8), ("TEXT", b'M', 10)] {
        let mut column = [0; 32];
        column[..4].copy_from_slice(name.as_bytes());
        (column[11], column[16]) = (kind, len);
        d.extend(column);
    }
    d.push(13);
    d.extend(format!(" {:<8}{:>10}", "ANNA", 1).bytes());
    d.push(26);
    d
}

/// A memo file with this in block 1.
fn texts(block: &[u8]) -> Vec<u8> {
    let mut d = vec![0; 1024];
    d[0] = 2;
    d[512..512 + block.len()].copy_from_slice(block);
    d
}

/// The real save of S.C.C.V. in a book that has this table too, as a program of its own that may change the memo file.
fn save(version: u8, block: &[u8]) -> (Input, BookSource, BookSource) {
    let (mut i, mut before, mut after) = replay("sccv");
    for book in [&mut before, &mut after] {
        book.files.insert(TABLE.into(), notes(version));
        book.files.insert(TEXTS.into(), texts(block));
    }
    i.map.side_changes.push(SideChange { file: TEXTS.into(), kind: SideKind::Memo, column: None, note: "texts".into() });
    // The list names the table and its texts, as if somebody had read them. It is made from a good one with 0x83.
    let listed = |book: &BookSource| {
        let mut book = book.clone();
        book.files.insert(TABLE.into(), notes(0x83));
        book.files.insert(TEXTS.into(), texts(b"WORD\x1a\x1a"));
        book
    };
    saves::as_another(&mut i, &[&listed(&before), &listed(&after)]);
    (i, before, after)
}

fn said(i: &Input, before: &BookSource, after: &BookSource) -> Result<(), String> {
    let why = |e: Vec<Reason>| format!("{} {}: {}", e[0].code, e[0].about, e[0].why);
    ask(i, before, after, None).map(drop).map_err(why)
}

/// What FoxPro and dBASE IV write before a text of 26 and of 18 letters. The length holds a 1a, the end mark of dBASE III.
const FOXPRO: &[u8] = b"\0\0\0\x01\0\0\0\x1aTWENTY SIX LETTERS IN HERE\x1a";
const DBASE4: &[u8] = b"\xff\xff\x08\0\x1a\0\0\0EIGHTEEN  LETTERS.\x1a";

/// Nothing says how the texts of such a table are kept, so nobody can say where one of them ends.
#[test]
fn a_table_that_says_it_has_no_texts_is_not_judged() {
    for (block, at) in [(&b"WORD\x1a\x1a"[..], 512), (FOXPRO, 530), (DBASE4, 530)] {
        let (i, before, after) = save(0x03, block);
        let refused = Err(format!("file {TABLE}: cannot say: the table says that it has no texts, and it has a column for them"));
        assert_eq!(said(&i, &before, &after), refused, "with its texts");
        let mut bad = after.clone();
        bad.files.get_mut(TEXTS).expect("texts")[at] ^= 1;
        assert_eq!(said(&i, &before, &bad), refused, "a text changed");
        let (mut never, mut lost) = (before.clone(), after.clone());
        never.files.remove(TEXTS);
        lost.files.remove(TEXTS);
        // These two were refused before as well.
        assert!(said(&i, &before, &lost).is_err(), "the job lost the file");
        assert!(said(&i, &never, &lost).is_err(), "the file was never there");
    }
}

/// A list that was made from the table as it is: nobody can read it, so not one byte of it and of its texts may change.
#[test]
fn a_learned_program_can_have_such_a_table_when_it_stays_as_it_is() {
    let (mut i, before, after) = save(0x03, FOXPRO);
    i.map.side_changes.retain(|s| s.file != TEXTS);
    i.files = check::files_of(&[&before, &after], &i.map).expect("list");
    assert_eq!(said(&i, &before, &after), Ok(()));
    for (name, at) in [(TABLE, 98), (TEXTS, 512), (TEXTS, 530)] {
        let mut bad = after.clone();
        bad.files.get_mut(name).expect("file")[at] ^= 1;
        assert!(said(&i, &before, &bad).is_err(), "{name} {at}");
    }
}

/// dBASE III and Clipper end a text with 1a. FoxPro and dBASE IV write its length first, and that length can hold a 1a.
#[test]
fn a_memo_file_of_another_kind_is_not_read() {
    let (i, before, after) = save(0x83, b"WORD\x1a\x1a");
    assert_eq!(said(&i, &before, &after), Ok(()));
    let mut bad = after.clone();
    bad.files.get_mut(TEXTS).expect("texts")[512] ^= 1;
    assert!(said(&i, &before, &bad).is_err(), "this was refused before as well");
    for block in [FOXPRO, DBASE4] {
        let (i, before, after) = save(0x83, block);
        let mut bad = after.clone();
        bad.files.get_mut(TEXTS).expect("texts")[530] ^= 1;
        for book in [&after, &bad] {
            let why = said(&i, &before, book).expect_err("another kind");
            assert!(why.contains("cannot say: this memo file is of another kind than its table says"), "{why}");
        }
    }
}
