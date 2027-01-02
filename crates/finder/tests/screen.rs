use finder::screen::Frame;
use text::Table;

fn frame(lines: &[&str]) -> Frame {
    let table = Table::by_name("cp437").expect("a table");
    let cells: Vec<u8> =
        lines.iter().flat_map(|l| format!("{l:<80}").chars().map(|c| table.byte(c).expect("a letter")).collect::<Vec<_>>()).collect();
    let hex: String = cells.iter().map(|b| format!("{b:02x}")).collect();
    serde_json::from_value(serde_json::json!({ "rows": lines.len(), "cells": hex })).expect("a frame")
}

#[test]
fn a_key_comes_with_its_word() {
    let table = Table::by_name("cp437").expect("a table");
    let keys = |line| frame(&[line]).keys(&table).into_iter().map(|s| (s.key, s.word)).collect::<Vec<_>>();
    let one = |key: &str, word: &str| vec![(key.to_owned(), word.to_owned())];
    assert_eq!(keys("          OK<F10>"), one("F10", "OK"));
    assert_eq!(keys("F2-print"), one("F2", "print"));
    assert_eq!(keys("[F1]=Search"), one("F1", "Search"));
    assert_eq!(keys("│ ESC-go to main menu │"), one("Esc", "go to main menu"));
    assert_eq!(keys("F13 nothing, and a part of a name: BEND"), []);
    assert_eq!(keys("F5"), [], "a key without a word");
}

#[test]
fn a_screen_has_rows_of_80() {
    assert!(frame(&["a", "b"]).whole());
    let short = Frame { rows: 2, cells: vec![b' '; 159] };
    assert!(!short.whole() && !Frame { rows: 0, cells: Vec::new() }.whole());
}
