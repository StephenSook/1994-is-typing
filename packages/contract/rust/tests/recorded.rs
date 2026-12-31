//! Rust and TypeScript read the same example files.
#![allow(clippy::unwrap_used)]

use contract::*;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use std::{collections::BTreeSet, fs, path::PathBuf};

/// Only the web and the Gatekeeper use these. They live in TypeScript alone.
const WEB_ONLY: [&str; 9] =
    ["DoorRequest", "DoorAnswer", "CutRequest", "CutAnswer", "CutStatus", "WakeRequest", "WakeAnswer", "GuestShop", "UndoPreview"];

fn round<T: DeserializeOwned + Serialize + Checked>(v: &Value) -> Result<Value, String> {
    let t: T = contract::read(&v.to_string())?;
    serde_json::to_value(t).map_err(|e| e.to_string())
}

fn go(schema: &str, v: &Value) -> Option<Result<Value, String>> {
    Some(match schema {
        "LetterMap" => round::<LetterMap>(v),
        "TextRule" => round::<TextRule>(v),
        "DateRule" => round::<DateRule>(v),
        "NumberRule" => round::<NumberRule>(v),
        "BoxRule" => round::<BoxRule>(v),
        "Field" => round::<Field>(v),
        "Form" => round::<Form>(v),
        "Key" => round::<Key>(v),
        "KeyStep" => round::<KeyStep>(v),
        "SideChange" => round::<SideChange>(v),
        "FormMap" => round::<FormMap>(v),
        "FixedLayout" => round::<FixedLayout>(v),
        "BookTable" => round::<BookTable>(v),
        "ProgramManifest" => round::<ProgramManifest>(v),
        "CloudJob" => round::<CloudJob>(v),
        "PracticeJob" => round::<PracticeJob>(v),
        "OldPcJob" => round::<OldPcJob>(v),
        "Receipt" => round::<Receipt>(v),
        "ReceiptDraft" => round::<ReceiptDraft>(v),
        "ReceiptView" => round::<ReceiptView>(v),
        "RecordRow" => round::<RecordRow>(v),
        "LiveEvent" => round::<LiveEvent>(v),
        "ClientMessage" => round::<ClientMessage>(v),
        "Diff" => round::<Diff>(v),
        "ScreenError" => round::<ScreenError>(v),
        "FileError" => round::<FileError>(v),
        "BadByte" => round::<BadByte>(v),
        "BadLetter" => round::<BadLetter>(v),
        "Phase" => round::<Phase>(v),
        "ScreenEvidence" => round::<ScreenEvidence>(v),
        s if WEB_ONLY.contains(&s) => return None,
        s => panic!("no Rust type for {s}"),
    })
}

fn examples(dir: &str) -> Vec<(String, String, Value)> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../recorded").join(dir);
    let mut out: Vec<_> = fs::read_dir(root)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .map(|p| {
            let v: Value = serde_json::from_str(&fs::read_to_string(&p).unwrap()).unwrap();
            (format!("{dir}/{}", p.file_name().unwrap().to_string_lossy()), v["schema"].as_str().unwrap().to_owned(), v["value"].clone())
        })
        .collect();
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

#[test]
fn good_examples_come_back_the_same() {
    let mut seen = BTreeSet::new();
    let mut n = 0;
    for (name, schema, value) in ["events", "requests", "shapes"].into_iter().flat_map(examples) {
        let Some(got) = go(&schema, &value) else { continue };
        assert_eq!(got.as_ref().map_err(|e| format!("{name}: {e}")), Ok(&value), "{name}");
        seen.insert(schema);
        n += 1;
    }
    assert!(n >= 70, "walked only {n} examples");
    assert_eq!(seen.len(), 30, "every Rust type has an example");
}

#[test]
fn bad_examples_are_refused() {
    let mut n = 0;
    for (name, schema, value) in examples("bad") {
        let Some(got) = go(&schema, &value) else { continue };
        assert!(got.is_err(), "{name} was accepted");
        n += 1;
    }
    assert!(n >= 22, "walked only {n} examples");
}
