#[path = "../../../tests/books/generated.rs"]
mod generated;
#[path = "../../../tests/books/sample.rs"]
mod sample;

use book::{compare, read_book};
use contract::{BookSource, SideChange, SideKind};
use sample::*;

#[test]
fn every_changed_byte_is_accounted_for() {
    let source = mixed();
    let before = read_book(&source).expect("sample");
    let rules = vec![
        allow(DBF, SideKind::Header),
        allow("SAMPLE.DBT", SideKind::Memo),
        allow("SAMPLE.IDX", SideKind::Index),
        allow("COUNT.DAT", SideKind::Counter),
    ];
    assert_eq!(compare(&before, &before, &rules), contract::Diff { rows_before: 3, rows_after: 3, ..Default::default() });
    let mut parsed = 0;
    for (name, bytes) in &source.files {
        for at in 0..bytes.len() {
            let mut changed = source.clone();
            changed.files.get_mut(name).expect("present")[at] ^= 1;
            let Ok(after) = read_book(&changed) else { continue };
            parsed += 1;
            let diff = compare(&before, &after, &rules);
            let row = match name.as_str() {
                DBF if (130..170).contains(&at) => Some(1 + (at - 130) / 20),
                FIXED if at >= 2 => Some(1 + (at - 2) / 10),
                _ => None,
            };
            let covered = diff.refused.iter().any(|r| r.file == *name && !r.why.is_empty())
                || diff.side.iter().any(|s| s.file == *name && (s.at..s.at + s.len).contains(&(at as u64)))
                || diff
                    .changed
                    .iter()
                    .chain(&diff.added)
                    .chain(&diff.deleted)
                    .any(|r| r.file == *name && Some(r.row_number as usize) == row && r.before_bytes != r.after_bytes);
            assert!(covered, "silent byte {name} {at}: {diff:?}");
        }
    }
    assert!(parsed > 550, "too few successful reads: {parsed}");
}

fn change(source: &BookSource, file: &str, at: usize, byte: u8, rules: &[SideChange]) -> contract::Diff {
    let mut other = source.clone();
    other.files.get_mut(file).expect("present")[at] = byte;
    compare(&read_book(source).expect("before"), &read_book(&other).expect("after"), &rules.to_vec())
}

fn between(a: &BookSource, b: &BookSource, rules: &[SideChange]) -> contract::Diff {
    compare(&read_book(a).expect("before"), &read_book(b).expect("after"), &rules.to_vec())
}

#[test]
fn one_row_added_old_same() {
    let before = mixed();
    let mut after = before.clone();
    let dbf = after.files.get_mut(DBF).expect("sample");
    dbf[4] = 3;
    dbf[1..4].copy_from_slice(&[99, 12, 31]);
    dbf.pop();
    dbf.extend_from_slice(b"  24sample          \x1a");
    let diff = between(&before, &after, &[allow(DBF, SideKind::Header)]);
    assert_eq!((diff.rows_before, diff.rows_after), (3, 4));
    assert!(diff.changed.is_empty() && diff.deleted.is_empty() && diff.refused.is_empty(), "{diff:?}");
    assert_eq!(diff.added.len(), 1);
    let row = &diff.added[0];
    assert_eq!((row.row_number, row.key.as_str()), (3, "24"));
    assert!(row.before.is_none() && row.before_bytes.is_none());
    assert_eq!(row.after.as_ref().expect("values")["NAME"], "sample");
    assert_eq!(row.after_bytes.as_ref().expect("bytes")["ID"], "203234");
    assert_eq!(diff.side.len(), 1);
    assert_eq!((diff.side[0].at, diff.side[0].len, diff.side[0].kind), (1, 7, SideKind::Header));
    assert!(!between(&before, &after, &[allow(DBF, SideKind::Date)]).refused.is_empty());
    // The old header has no day at all, and that may stay. A new one with only a year in it was not written by a program.
    after.files.get_mut(DBF).expect("sample")[1..4].copy_from_slice(&[99, 0, 0]);
    assert_eq!(between(&before, &after, &[allow(DBF, SideKind::Header)]).refused.len(), 1);
    after.files.get_mut(DBF).expect("sample")[1..4].fill(0);
    assert!(between(&before, &after, &[allow(DBF, SideKind::Header)]).refused.is_empty());
}

#[test]
fn older_look_alike_row_refused() {
    let before = mixed();
    let mut after = before.clone();
    after.files.get_mut(FIXED).expect("sample").extend_from_slice(b"\x01\x00.sample.");
    let diff = between(&before, &after, &[]);
    assert_eq!(diff.added.len(), 1);
    assert_eq!(diff.added[0].row_number, 2);
    assert!(diff.changed.is_empty());
}

#[test]
fn one_item_added_other_bytes_same() {
    let before = mixed();
    let mut after = before.clone();
    after.files.get_mut(FIXED).expect("sample").extend_from_slice(b"\x02\x00.sample.");
    let diff = between(&before, &after, &[]);
    assert!(diff.refused.is_empty() && diff.changed.is_empty() && diff.deleted.is_empty() && diff.side.is_empty());
    assert_eq!(diff.added.len(), 1);
    assert_eq!(diff.added[0].key, "2");
    for at in [0, 4, 11] {
        let mut dirty = after.clone();
        dirty.files.get_mut(FIXED).expect("fixed")[at] ^= 1;
        assert!(!between(&before, &dirty, &[]).refused.is_empty());
    }
    let diff = change(&before, FIXED, 5, b'S', &[]);
    assert_eq!(diff.changed.len(), 1);
    let row = &diff.changed[0];
    assert_eq!(row.before.as_ref().expect("old")["NAME"], "sample");
    assert_eq!(row.after.as_ref().expect("new")["NAME"], "Sample");
    assert_eq!(row.before_bytes.as_ref().expect("old hex")["NAME"], "73616d706c65");
    assert_eq!(row.after_bytes.as_ref().expect("new hex")["NAME"], "53616d706c65");
}

#[test]
fn reused_deleted_place_is_added() {
    let live = mixed();
    let mut gone = live.clone();
    gone.files.get_mut(DBF).expect("sample")[130] = b'*';
    let diff = between(&live, &gone, &[]);
    assert_eq!(diff.deleted.len(), 1);
    assert_eq!(diff.deleted[0].key, "1");
    assert!(diff.deleted[0].after.is_none());
    assert_eq!((diff.rows_before, diff.rows_after), (3, 2));
    assert!(!change(&gone, DBF, 134, b'S', &[]).refused.is_empty());
    let mut new = live.clone();
    new.files.get_mut(DBF).expect("sample")[133] = b'2';
    let diff = between(&gone, &new, &[]);
    assert_eq!(diff.added.len(), 1);
    assert_eq!((diff.added[0].row_number, diff.added[0].key.as_str()), (1, "2"));
    assert!(diff.refused.is_empty() && diff.changed.is_empty());
    let replaced = between(&live, &new, &[]);
    assert!(!replaced.refused.is_empty());
    assert_eq!(replaced.changed.len(), 1);
}

#[test]
fn memo_and_index_changes_listed() {
    let before = mixed();
    let mut after = before.clone();
    after.files.get_mut("SAMPLE.DBT").expect("memo")[512] = b'S';
    let mut rules = vec![allow("SAMPLE.DBT", SideKind::Memo)];
    for ext in ["IDX", "CDX", "NTX", "NDX"] {
        let name = format!("SAMPLE.{ext}");
        rules.push(allow(&name, SideKind::Index));
        after.files.insert(name, vec![7; 8]);
    }
    let diff = between(&before, &after, &rules);
    assert_eq!(diff.side.len(), 5);
    assert!(diff.refused.is_empty());
    for s in &diff.side {
        if s.file == "SAMPLE.DBT" {
            assert_eq!(s.kind, SideKind::Memo);
        } else {
            assert_eq!((s.kind, s.at, s.len), (SideKind::Index, 0, 8));
        }
    }
    assert_eq!(diff.changed.len(), 1);
    let row = &diff.changed[0];
    assert_eq!(row.after.as_ref().expect("memo")["NOTE"], "Sample");
    assert_ne!(row.before_bytes, row.after_bytes);
    assert_eq!(between(&before, &after, &[allow("SAMPLE.IDX", SideKind::Counter)]).refused.len(), 5);
}

#[test]
fn an_edit_inside_an_unreadable_memo_is_seen() {
    let mut before = mixed();
    before.files.get_mut("SAMPLE.DBT").expect("memo")[513] = 7;
    let mut after = before.clone();
    after.files.get_mut("SAMPLE.DBT").expect("memo")[512] = b'S';
    let diff = between(&before, &after, &[allow("SAMPLE.DBT", SideKind::Memo)]);
    assert_eq!(diff.changed.len(), 1);
    assert_eq!(diff.changed[0].after.as_ref().expect("row").get("NOTE"), None);
}

#[test]
fn extra_file_is_refused() {
    let a = mixed();
    let mut b = a.clone();
    b.files.insert("EXTRA.DAT".into(), vec![]);
    for (old, new) in [(&a, &b), (&b, &a)] {
        let refused = between(old, new, &[]).refused;
        assert_eq!(refused.len(), 1);
        assert_eq!(refused[0].file, "EXTRA.DAT");
        assert!(!refused[0].why.is_empty());
        let counter = between(old, new, &[allow("EXTRA.DAT", SideKind::Counter)]);
        assert_eq!(counter.refused.len(), 1);
        assert_eq!(counter.refused[0].file, "EXTRA.DAT");
        assert!(counter.side.is_empty());
    }
}

#[test]
fn permissions_stop_at_the_named_bytes() {
    let a = mixed();
    let header = allow(DBF, SideKind::Header);
    for at in [12, 63, 129] {
        assert!(!change(&a, DBF, at, 1, std::slice::from_ref(&header)).refused.is_empty());
    }
    let mut b = a.clone();
    b.files.get_mut(DBF).expect("sample").pop();
    assert!(!between(&a, &b, &[header]).refused.is_empty());
    assert_eq!(change(&a, DBF, 1, 1, &[allow(DBF, SideKind::Date)]).side[0].kind, SideKind::Date);
    assert!(!change(&a, DBF, 1, 1, &[allow(FIXED, SideKind::Header)]).refused.is_empty());
    assert_eq!(change(&a, FIXED, 1, 1, &[allow(FIXED, SideKind::Header)]).side.len(), 1);
    let mut counter = allow(DBF, SideKind::Counter);
    counter.column = Some("ID".into());
    assert!(!change(&a, DBF, 133, b'7', &[counter]).refused.is_empty());
}

#[test]
fn a_raw_change_with_stale_rows_is_refused() {
    let a = read_book(&mixed()).expect("sample");
    let mut b = a.clone();
    b.files.get_mut(FIXED).expect("present")[5] = b'S';
    assert!(!compare(&a, &b, &vec![]).refused.is_empty());
}

#[test]
fn only_named_counter_columns_are_side_changes() {
    let mut source = mixed();
    let field = &mut source.tables[1].layout.as_mut().expect("layout").columns[1];
    field.kind = "i16-le".into();
    field.len = 2;
    field.name = "COUNT".into();
    let mut rule = allow(FIXED, SideKind::Counter);
    let unlisted = change(&source, FIXED, 5, 1, std::slice::from_ref(&rule));
    assert_eq!(unlisted.changed.len(), 1);
    rule.column = Some("COUNT".into());
    let listed = change(&source, FIXED, 5, 1, &[rule]);
    assert!(listed.changed.is_empty() && listed.refused.is_empty());
    assert_eq!(listed.side.len(), 1);
    assert_eq!((listed.side[0].at, listed.side[0].len), (5, 2));
    assert_eq!(listed.side[0].column.as_deref(), Some("COUNT"));
}

#[test]
fn equal_text_does_not_hide_a_byte_change() {
    let mut source = mixed();
    source.tables[1].layout.as_mut().expect("layout").columns[1].kind = "text-nul".into();
    source.files.get_mut(FIXED).expect("file")[7] = 0;
    let diff = change(&source, FIXED, 9, b'X', &[]);
    let row = &diff.changed[0];
    assert_eq!(row.before, row.after);
    assert_ne!(row.before_bytes, row.after_bytes);
}

#[test]
fn a_new_row_cannot_hide_bytes_that_no_column_names() {
    let mut a = mixed();
    let layout = a.tables[1].layout.as_mut().expect("layout");
    let (width, start) = (layout.record_bytes as usize, layout.header_bytes as usize);
    layout.columns.truncate(1); // only the key has a name now
    let gap = layout.columns[0].len as usize..width;
    let mut record = a.files[FIXED][start..start + width].to_vec();
    record[0] ^= 1; // another key
    for (fill, good) in [(0, true), (b' ', true), (b'X', false)] {
        record[gap.clone()].fill(fill);
        let mut b = a.clone();
        b.files.get_mut(FIXED).expect("present").extend_from_slice(&record);
        let diff = between(&a, &b, &[]);
        assert_eq!(diff.added.len(), 1);
        assert_eq!(diff.refused.is_empty(), good, "{fill}: {:?}", diff.refused);
    }
}
