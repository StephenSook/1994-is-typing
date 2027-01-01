#[path = "../../../tests/books/sample.rs"]
mod sample;

use book::{compare, read_book};
use contract::{SideChange, SideKind};
use sample::*;

#[test]
fn compare_refuses_an_unsupported_dbf_header() {
    let mut book = read_book(&mixed()).expect("sample");
    book.files.get_mut(DBF).expect("table")[0] = 2;
    let diff = compare(&book, &book, &vec![allow(DBF, SideKind::Header)]);
    assert!(diff.refused.iter().any(|r| r.file == DBF));
}

#[test]
fn only_an_allowed_index_can_appear_or_disappear() {
    let mut source = mixed();
    source.files.get_mut(DBF).expect("table")[149] = b' ';
    let full = read_book(&source).expect("unreferenced memo");
    for (file, kind) in [("SAMPLE.DBT", SideKind::Memo), ("COUNT.DAT", SideKind::Counter), ("SAMPLE.IDX", SideKind::Index)] {
        let mut missing = full.clone();
        missing.files.remove(file).expect("present");
        for (a, b) in [(&full, &missing), (&missing, &full)] {
            assert_eq!(compare(a, b, &vec![]).refused[0].file, file);
            let diff = compare(a, b, &vec![allow(file, kind)]);
            if kind == SideKind::Index {
                assert!(diff.refused.is_empty());
                assert_eq!((diff.side[0].kind, diff.side[0].len), (kind, 8));
            } else {
                assert!(diff.refused.iter().any(|r| r.file == file), "{diff:?}");
                assert!(diff.side.is_empty());
                assert_eq!(compare(a, b, &vec![allow(file, SideKind::Index)]).refused[0].file, file);
            }
        }
    }
}

#[test]
fn only_the_last_filename_extension_decides_the_kind() {
    for ext in ["dbt", "FpT", "ntx", "nDx", "cdx", "idx"] {
        let kind = if matches!(ext, "dbt" | "FpT") { SideKind::Memo } else { SideKind::Index };
        for (file, expected) in [
            (format!("a.b/sales.{ext}"), kind),
            (format!(r"a.b\sales.{ext}"), kind),
            (ext.to_ascii_uppercase(), SideKind::Counter),
            (format!("a.{ext}/COUNT"), SideKind::Counter),
        ] {
            let mut a = read_book(&mixed()).expect("sample");
            a.files.insert(file.clone(), vec![1]);
            let mut b = a.clone();
            b.files.insert(file.clone(), vec![2]);
            let diff = compare(&a, &b, &vec![allow(&file, expected)]);
            assert!(diff.refused.is_empty(), "{file}: {diff:?}");
            assert_eq!(diff.side[0].kind, expected);
        }
    }
}

#[test]
fn unreadable_counter_or_date_is_a_changed_row() {
    let mut source = mixed();
    let before = read_book(&source).expect("sample");
    source.files.get_mut(FIXED).expect("fixed")[5] = 1;
    let after = read_book(&source).expect("dirty field");
    for kind in [SideKind::Counter, SideKind::Date] {
        let rule = SideChange { column: Some("NAME".into()), ..allow(FIXED, kind) };
        let diff = compare(&before, &after, &vec![rule]);
        assert_eq!(diff.changed.len(), 1, "{diff:?}");
        let row = &diff.changed[0];
        assert_eq!(row.before.as_ref().expect("before")["NAME"], "sample");
        assert!(!row.after.as_ref().expect("after").contains_key("NAME"));
        assert_eq!(row.after_bytes.as_ref().expect("bytes")["NAME"], "01616d706c65");
        assert!(diff.side.is_empty() && diff.refused.is_empty());
    }
}

#[test]
fn a_moved_memo_is_never_silent() {
    let mut source = mixed();
    let memo = source.files.get_mut("SAMPLE.DBT").expect("memo");
    memo.resize(1024, 0);
    memo.extend(b"sample\x1a");
    memo[0] = 3;
    let before = read_book(&source).expect("sample");
    source.files.get_mut(DBF).expect("table")[149] = b'2';
    let after = read_book(&source).expect("moved");
    let refused = compare(&before, &after, &vec![]).refused;
    assert_eq!(refused.len(), 1);
    assert!(refused[0].why.contains("Memo change at byte 140"), "{refused:?}");
    let mut rule = allow(DBF, SideKind::Memo);
    rule.column = Some("NOTE".into());
    let diff = compare(&before, &after, &vec![rule]);
    assert!(diff.refused.is_empty());
    assert_eq!((diff.side.len(), diff.side[0].at, diff.side[0].len), (1, 140, 10));
    assert_eq!(diff.changed.len(), 1);
    let row = &diff.changed[0];
    assert_eq!((row.file.as_str(), row.row_number), (DBF, 1));
    assert_eq!(row.before, row.after);
    assert_eq!(row.before_bytes, row.after_bytes);
    assert_eq!(row.after_bytes.as_ref().expect("bytes")["NOTE"], "73616d706c65");
}

#[test]
fn deletion_marks_must_agree_even_in_identical_or_unpaired_records() {
    let good = read_book(&mixed()).expect("sample");
    let mut shorter = good.clone();
    shorter.tables[0].rows.pop();
    let data = shorter.files.get_mut(DBF).expect("table");
    data[4] = 1;
    data.drain(150..170);
    let rules = vec![allow(DBF, SideKind::Header)];
    assert!(compare(&good, &shorter, &rules).refused.is_empty());
    for (mark, deleted) in [(b'*', false), (b' ', true), (b'X', false)] {
        let mut bad = good.clone();
        bad.files.get_mut(DBF).expect("table")[150] = mark;
        bad.tables[0].rows[1].deleted = deleted;
        for (a, b) in [(&bad, &bad), (&good, &bad), (&bad, &good), (&shorter, &bad), (&bad, &shorter)] {
            let diff = compare(a, b, &rules);
            assert!(diff.refused.iter().any(|r| r.file == DBF && r.why == "the deletion mark disagrees with the row"), "{diff:?}");
            assert!(diff.added.is_empty() && diff.changed.is_empty() && diff.deleted.is_empty());
        }
    }
}

#[test]
fn text_that_looks_like_an_unreadable_key_is_distinct() {
    let mut source = mixed();
    source.tables[0].key_column = "NOTE".into();
    let mut read = |body: &[u8]| {
        let memo = source.files.get_mut("SAMPLE.DBT").expect("memo");
        memo.truncate(512);
        memo.extend(body);
        memo.push(26);
        read_book(&source).expect("memo key")
    };
    let plain = read(b"hex:01");
    let nested = read(b"hex:hex:01");
    let dirty = read(&[1]);
    assert_ne!(plain.tables[0].rows[0].key, nested.tables[0].rows[0].key);
    assert_ne!(plain.tables[0].rows[0].key, dirty.tables[0].rows[0].key);
    for (a, b) in [(&plain, &dirty), (&dirty, &plain)] {
        let diff = compare(a, b, &vec![allow("SAMPLE.DBT", SideKind::Memo)]);
        assert!(diff.refused.iter().any(|r| r.file == DBF && r.why == "the key in live row 1 changed"));
    }
}

#[test]
fn a_reused_memo_block_affects_only_the_live_row() {
    let mut source = mixed();
    let table = source.files.get_mut(DBF).expect("table");
    table[150] = b'*';
    table[169] = b'1';
    let before = read_book(&source).expect("sample");
    source.files.get_mut("SAMPLE.DBT").expect("memo")[512] = b'S';
    let after = read_book(&source).expect("edited memo");
    let diff = compare(&before, &after, &vec![allow("SAMPLE.DBT", SideKind::Memo)]);
    assert!(diff.refused.is_empty(), "{diff:?}");
    assert_eq!(diff.changed.len(), 1);
    assert_eq!(diff.changed[0].row_number, 1);
    source.files.get_mut(DBF).expect("table")[169] = b'0';
    let edited = read_book(&source).expect("edited pointer");
    assert_eq!(compare(&after, &edited, &vec![]).refused[0].why, "deleted place 2 changed");
}
