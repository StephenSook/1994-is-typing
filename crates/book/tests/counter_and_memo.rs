#[path = "../../../tests/books/sample.rs"]
mod sample;

use book::{compare, read_book};
use contract::{SideChange, SideKind};
use sample::*;

/// A column that the program moves by itself must not cover another change in the same row.
#[test]
fn a_moving_counter_does_not_hide_an_edit_in_an_unreadable_memo() {
    let mut old = mixed();
    old.files.get_mut("SAMPLE.DBT").expect("memo")[513] = 7;
    let mut new = old.clone();
    new.files.get_mut("SAMPLE.DBT").expect("memo")[512] = b'S';
    new.files.get_mut(DBF).expect("table")[134] = b'S';
    let rules = vec![SideChange { column: Some("NAME".into()), ..allow(DBF, SideKind::Counter) }, allow("SAMPLE.DBT", SideKind::Memo)];
    let diff = compare(&read_book(&old).expect("old"), &read_book(&new).expect("new"), &rules);
    assert!(diff.refused.is_empty(), "{diff:?}");
    assert_eq!(diff.changed.len(), 1, "the edit of the memo is silent");
}
