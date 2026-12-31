//! The whole way to "saved", with the real checker, for a file of records of one length.

use contract::Checked;
use finder::learn::evidence::{Files, LAYOUTS, landed, tables};
use finder::learn::look::Frame;
use finder::learn::map::{Seen, build};
use finder::learn::saved::{Said, saved};
use std::collections::BTreeMap;

const LAYOUT: &str = r#"[{"file":"B.DAT","reader":"fixed","keyColumn":"NAME","layout":{"recordBytes":14,"headerBytes":0,"columns":[
 {"name":"NAME","at":0,"len":11,"type":"text-len"},{"name":"BERTH","at":11,"len":2,"type":"i16-le"},{"name":"CREW","at":13,"len":1,"type":"u8"}]}}]"#;

fn row(name: &str, berth: i16, crew: u8) -> Vec<u8> {
    let mut got = vec![name.len() as u8];
    got.extend(name.bytes());
    got.resize(11, 0);
    got.extend(berth.to_le_bytes());
    got.push(crew);
    got
}

fn files(rows: &[Vec<u8>]) -> Files {
    Files::from([("B.DAT".into(), rows.concat()), (LAYOUTS.into(), LAYOUT.into())])
}

fn asked() -> BTreeMap<String, String> {
    [("name", "Marlin"), ("berth", "312"), ("crew", "7")].map(|(a, b)| (a.to_owned(), b.to_owned())).into()
}

/// The form with these three values in it.
fn shown(values: [&str; 3]) -> Frame {
    let mut f = Frame { rows: 25, cursor: (0, 0), cells: vec![32; 2000], colours: vec![7; 2000] };
    for (r, words) in [(0, "Boats of the harbour"), (3, "Name"), (4, "Berth"), (5, "Crew")] {
        f.cells[r * 80..r * 80 + words.len()].copy_from_slice(words.as_bytes());
    }
    for (r, v) in values.iter().enumerate() {
        f.cells[(r + 3) * 80 + 10..(r + 3) * 80 + 10 + v.len()].copy_from_slice(v.as_bytes());
    }
    f
}

fn check(new: Vec<u8>, screen: [&str; 3]) -> Said {
    after_the_map(new, screen, |after| after)
}

/// `spoil`: what happens to the files after the map is made and before anybody asks whether the record is saved.
fn after_the_map(new: Vec<u8>, screen: [&str; 3], spoil: impl Fn(Files) -> Files) -> Said {
    let old = row("Pike", 11, 2);
    let (before, after) = (files(std::slice::from_ref(&old)), files(&[old, new]));
    let one = |at: (u8, u8, u8), column: &str| serde_json::json!({ "at": at, "column": column, "required": true, "capitals": false });
    let name = |key: &str| serde_json::json!({ "key": key, "label": key, "oldLabel": key, "at": (3, 10, 10), "byPerson": false });
    let seen: Seen = serde_json::from_value(serde_json::json!({
        "formId": "b-new", "formName": "Boats", "programId": "b", "language": "en", "table": "cp437", "tableProof": "person", "keyboard": "us",
        "evidenceId": "e", "provenLetters": "Marlin0123456789", "startKeys": [], "pathKeys": [{ "press": { "key": "Enter" } }],
        "boxes": [one((3, 10, 10), "NAME"), one((4, 10, 5), "BERTH"), one((5, 10, 3), "CREW")], "names": [name("name"), name("berth"), name("crew")],
        "endKeys": [{ "press": { "key": "F10" } }], "leaveKeys": [], "afterSaveAnswers": [], "title": { "row": 0, "col": 0, "text": "Boats of the harbour" },
        "screenPrint": "0".repeat(64), "maskedCells": [], "file": "B.DAT", "keyColumn": "NAME", "openRow": { "by": "last", "keys": [{ "press": { "key": "End" } }] }, "dangerKeys": []
    }))
    .expect("what was seen");
    let built = build(seen, &before, std::slice::from_ref(&after)).expect("a map");
    assert!(built.map.problems().is_empty(), "{:?}", built.map.problems());
    assert_eq!(built.map.boxes[0].max_bytes, 10, "the first byte of the text is its length");
    assert!(built.map.boxes[0].number.is_none() && built.map.boxes[1].number.is_some());
    let row = landed(&tables(&before, "cp437"), &tables(&after, "cp437"), &asked()).remove(0);
    assert_eq!(row.found.contains_key("name"), screen[0] == "Marlin", "the learner finds the column of a text");
    saved(&built.map, &before, &spoil(after), &asked(), Some(&shown(screen)))
}

#[test]
fn texts_with_a_length_and_small_numbers_are_a_record() {
    let said = check(row("Marlin", 312, 7), ["Marlin", "312", "7"]);
    assert!(said.saved, "{:?}", said.why);
}

#[test]
fn one_wrong_value_is_no_record() {
    let why = |new: Vec<u8>, screen: [&str; 3]| {
        let said = check(new, screen);
        assert!(!said.saved);
        said.why.unwrap_or_default()
    };
    let whole = ["Marlin", "312", "7"];
    let mut rest = row("Marlin", 312, 7);
    rest[9] = b'x'; // letters behind the end of the text
    let said = [
        why(row("Marlin", 313, 7), whole), // another number in the file
        why(row("Marlin", 312, 8), whole),
        why(row("Marlin", 312, 7), ["Marlin", "312", ""]), // the screen does not show all of it
        why(rest, whole),
    ];
    for (n, w) in said.iter().enumerate() {
        assert!(!w.is_empty() && !w.contains("check file names"), "{n}: {w}");
    }
    assert!(said[3].starts_with("the checker:"), "{}", said[3]);
}

#[test]
fn a_file_that_nobody_can_read_is_not_a_file_without_a_new_row() {
    let (good, screen) = (row("Marlin", 312, 7), ["Marlin", "312", "7"]);
    assert!(!check(good.clone(), screen).unread);
    let said = after_the_map(good, screen, |mut files| {
        files.get_mut("B.DAT").expect("the file").pop();
        files
    });
    assert!(said.unread && said.rows == 0 && !said.saved, "{said:?}");
}
