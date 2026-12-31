//! The learner that runs on our own computer has these small rules in Python. Both must say the same about the same thing.
use finder::learn::look::Frame;
use std::{io::Write, process::Stdio};
use watch::walk;

const ASK: &str = r#"
import json, sys
sys.path[:0] = ["learn", "spikes/2a"]
from one import bare, moved
from walk import guess
q = json.load(sys.stdin)
print(json.dumps(dict(guess=[guess(c, l) for c, l in q["guess"]], bare=[bare(t) for t in q["bare"]], moved=[moved(a, b, i) for a, b, i in q["moved"]])))
"#;

const EMPTY: [&str; 25] = [
    "",
    " ",
    "     ",
    "  /  /  ",
    "  /  /    ",
    "31/12/26",
    "  .  .  ",
    "  /  /  /",
    "    .  ",
    "   0.00",
    "    ,  ",
    "  .   ",
    "   .   .   -  ",
    "     -   ",
    "(    )   -    ",
    "  :  ",
    "  :  :  ",
    "12",
    "0",
    "    0",
    "SP",
    "A.B",
    "1.234,56",
    "      0.000",
    "R$ 0,00",
];

fn frame(cells: Vec<u8>) -> serde_json::Value {
    let hex = |b: &[u8]| b.iter().map(|b| format!("{b:02x}")).collect::<String>();
    serde_json::json!({ "rows": 25, "cursor": [0, 0], "cells": hex(&cells), "colours": hex(&[7; 2000]) })
}

#[test]
fn the_rules_in_rust_and_python_say_the_same() {
    let screen = |n: usize| (0..2000).map(|i| if i % n == 0 { b'x' } else { b' ' }).collect::<Vec<u8>>();
    let moved = [(screen(3), screen(3), vec![]), (screen(3), screen(7), vec![0, 3, 21]), (screen(99), screen(100), vec![])];
    let words = ["Código novo!", "a_b-c 1", "", "ÇÃO", "(8182)555-0116", "straße"];
    let ask = serde_json::json!({
        "guess": EMPTY.map(|c| (c, "Label")),
        "bare": words,
        "moved": moved.iter().map(|(a, b, i)| (frame(a.clone()), frame(b.clone()), i)).collect::<Vec<_>>(),
    });
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let mut python = std::process::Command::new("python3")
        .args(["-B", "-c", ASK])
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("python3");
    python.stdin.take().expect("stdin").write_all(ask.to_string().as_bytes()).expect("the question");
    let out = python.wait_with_output().expect("an answer");
    assert!(out.status.success());
    let theirs: serde_json::Value = serde_json::from_slice(&out.stdout).expect("JSON");

    for (n, content) in EMPTY.iter().enumerate() {
        let ours = serde_json::to_value(walk::guess(content, "Label")).expect("JSON");
        // A rule that says nothing about a thing says it by leaving it out, in one of the two languages with an empty value.
        for (key, value) in theirs["guess"][n].as_object().expect("a guess") {
            assert_eq!(&ours[key], value, "{key} of {content:?}");
        }
        for key in ["mask", "places", "order"] {
            let empty = |v: &serde_json::Value| v.is_null() || v == "" || v == 0;
            assert!(!theirs["guess"][n][key].is_null() || empty(&ours[key]) || key == "order", "{key} of {content:?}: {}", ours[key]);
        }
    }
    for (n, word) in words.iter().enumerate() {
        assert_eq!(walk::bare(word), theirs["bare"][n], "{word}");
    }
    for (n, (a, b, idle)) in moved.into_iter().enumerate() {
        let read = |cells| serde_json::from_value::<Frame>(frame(cells)).expect("a frame");
        assert_eq!(serde_json::to_value(walk::moved(&read(a), &read(b), &idle)).expect("JSON"), theirs["moved"][n]);
    }
}

#[test]
fn a_form_ends_as_the_python_test_says() {
    assert!(walk::ends(&[(4, 0, 14), (4, 15, 24)], (4, 10, 20)).is_some_and(|why| why.contains("another page")));
    assert_eq!(walk::ends(&[(4, 0, 14), (4, 15, 24)], (5, 0, 14)), Some("the next row of a list"));
    assert_eq!(walk::ends(&[(4, 0, 14), (5, 0, 14)], (6, 0, 14)), None);
    assert_eq!(walk::ends(&[(4, 0, 14), (5, 0, 14)], (4, 0, 14)), Some("back in a box we had"));
}

/// The page carries a built copy of these rules. When a rule changes and the copy does not, the page would decide by the old one.
#[test]
fn the_page_has_the_rules_of_this_source() {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let out =
        std::process::Command::new("python3").args(["-B", "crates/watch/pack.py", "check"]).current_dir(root).output().expect("python3");
    assert!(out.status.success(), "run python3 crates/watch/pack.py: {}", String::from_utf8_lossy(&out.stderr));
}
