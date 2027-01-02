//! Rust and TypeScript read the same example files.
#![allow(clippy::unwrap_used)]

use contract::*;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use std::{collections::BTreeSet, fs, path::PathBuf};

/// Only the web page cuts the power, so these live in TypeScript alone.
const WEB_ONLY: [&str; 3] = ["CutRequest", "CutAnswer", "CutStatus"];

fn round<T: DeserializeOwned + Serialize + Checked>(text: &str) -> Result<Value, String> {
    serde_json::to_value(contract::read::<T>(text)?).map_err(|e| e.to_string())
}

fn go(schema: &str, v: &Value) -> Option<Result<Value, String>> {
    go_text(schema, &v.to_string())
}

fn go_text(schema: &str, v: &str) -> Option<Result<Value, String>> {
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
        "JobAnswer" => round::<JobAnswer>(v),
        "AddJob" => round::<AddJob>(v),
        "ReadJob" => round::<ReadJob>(v),
        "FindRecords" => round::<FindRecords>(v),
        "KeepMine" => round::<KeepMine>(v),
        "TakeKeyboard" => round::<TakeKeyboard>(v),
        "PreviewUndo" => round::<PreviewUndo>(v),
        "RequestUndo" => round::<RequestUndo>(v),
        "RestoreCopy" => round::<RestoreCopy>(v),
        "PauseLine" => round::<PauseLine>(v),
        "ResumeLine" => round::<ResumeLine>(v),
        "LiveEvent" => round::<LiveEvent>(v),
        "ClientMessage" => round::<ClientMessage>(v),
        "Diff" => round::<Diff>(v),
        "ScreenError" => round::<ScreenError>(v),
        "FileError" => round::<FileError>(v),
        "BadByte" => round::<BadByte>(v),
        "BadLetter" => round::<BadLetter>(v),
        "Phase" => round::<Phase>(v),
        "ScreenEvidence" => round::<ScreenEvidence>(v),
        "DoorRequest" => round::<DoorRequest>(v),
        "DoorAnswer" => round::<DoorAnswer>(v),
        "WakeRequest" => round::<WakeRequest>(v),
        "WakeAnswer" => round::<WakeAnswer>(v),
        "GuestShop" => round::<GuestShop>(v),
        "UndoPreview" => round::<UndoPreview>(v),
        "PreviewAnswer" => round::<PreviewAnswer>(v),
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
    assert_eq!(seen.len(), 48, "every Rust type has an example");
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

#[test]
fn sccv_shows_the_generated_key_and_every_submitted_value() {
    let job = contract::read::<CloudJob>(
        &include_str!("../../recorded/requests/sccv-customer.json").parse::<Value>().unwrap()["value"].to_string(),
    )
    .unwrap();
    let full =
        contract::read::<Receipt>(&include_str!("../../recorded/shapes/sccv-receipt.json").parse::<Value>().unwrap()["value"].to_string())
            .unwrap();
    let flow: Value = serde_json::from_str(include_str!("../../recorded/flows/sccv-add-customer.json")).unwrap();
    let saved = contract::read::<LiveEvent>(&flow["value"].as_array().unwrap().last().unwrap().to_string()).unwrap();
    let Said::Job { id, state: JobState::Saved, receipt: Some(view), .. } = saved.said else { panic!("expected saved") };
    let Proof::Add { typed, .. } = full.draft.proof else { panic!("expected add") };
    let mut values = job.0.values().unwrap().clone();
    assert_eq!(id, job.0.id());
    assert_eq!(full.draft.job_id, id);
    assert!(!values.contains_key("code"));
    // The form has N for the group, and the database writes it into the stored request.
    assert_eq!(values.insert("group".into(), "N".into()), None);
    assert_eq!(typed.asked, values);
    assert_eq!([typed.changed_row_key, typed.file_row_key, typed.screen_row_key], ["23", "23", "23"]);
    assert_eq!(view.fields.len(), values.len() + 1);
    let code = view.fields.iter().find(|f| f.key == "code").unwrap();
    assert_eq!(code.asked, None);
    assert_eq!(code.shown.as_deref(), Some("23"));
    assert_eq!(code.found.as_deref(), Some("23"));
    for (key, value) in &values {
        let field = view.fields.iter().find(|f| &f.key == key).unwrap();
        assert_eq!(field.asked.as_ref(), Some(value));
        assert_eq!(field.found.as_ref(), Some(value));
    }
}

/// `{"repeat": x, "times": n}` is x written n times, at any depth.
fn whole(v: &Value) -> Value {
    match v {
        Value::Object(o) if o.contains_key("repeat") && o.contains_key("times") => {
            Value::String(o["repeat"].as_str().unwrap().repeat(usize::try_from(o["times"].as_u64().unwrap()).unwrap()))
        }
        Value::Object(o) => Value::Object(o.iter().map(|(k, x)| (k.clone(), whole(x))).collect()),
        Value::Array(all) => Value::Array(all.iter().map(whole).collect()),
        plain => plain.clone(),
    }
}

/// The object or list that holds the last step of a path like `fields.0.key`, and that step.
fn at<'v, 'p>(value: &'v mut Value, path: &'p str) -> (&'v mut Value, &'p str) {
    let (front, last) = path.rsplit_once('.').map_or((None, path), |(front, last)| (Some(front), last));
    let holder = front.into_iter().flat_map(|f| f.split('.')).fold(value, |v, step| match step.parse::<usize>() {
        Ok(n) => &mut v[n],
        Err(_) => &mut v[step],
    });
    (holder, last)
}

#[test]
fn odd_cases_get_the_same_answer_as_on_every_other_side() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../recorded");
    let read = |file: &str| -> Value { serde_json::from_str(&fs::read_to_string(root.join(file)).unwrap()).unwrap() };
    let all = read("odd.json");
    let (mut ran, mut wrong) = (0, vec![]);
    for case in all["cases"].as_array().unwrap() {
        let mut value = read(case["from"].as_str().unwrap())["value"].take();
        for path in case["drop"].as_array().into_iter().flatten() {
            let (holder, last) = at(&mut value, path.as_str().unwrap());
            holder.as_object_mut().unwrap().remove(last).unwrap();
        }
        for (path, new) in case["set"].as_object().into_iter().flatten() {
            let (holder, last) = at(&mut value, path);
            holder.as_object_mut().unwrap().insert(last.to_owned(), whole(new));
        }
        let Some(got) = go(case["schema"].as_str().unwrap(), &value) else { continue };
        ran += 1;
        if got.is_ok() != case["good"].as_bool().unwrap() {
            wrong.push(format!("{}: {:?}", case["name"], got.err()));
        }
    }
    assert!(ran >= 400, "walked only {ran}");
    assert!(wrong.is_empty(), "{} of {ran}:\n{}", wrong.len(), wrong.join("\n"));
}

/// The same cases as in `test/wire.test.ts`.
#[test]
fn a_number_has_digits_only() {
    for (at, good) in [
        ("8.0", false),
        ("8e0", false),
        ("8E0", false),
        ("1e-333", false),
        ("22.0000000000000001", false),
        ("2147483647.00000001", false),
        ("-0", false),
        ("-0.0", false),
        ("1e400", false),
        ("0", true),
        ("8", true),
        ("2147483647", true),
    ] {
        let text = format!(r#"{{"step":"start","at":{at},"tries":0}}"#);
        assert_eq!(contract::read::<Phase>(&text).is_ok(), good, "{at}");
    }
}

#[test]
fn a_picture_holds_so_many_entries() {
    let mut picture: Value = serde_json::from_str(include_str!("../../recorded/events/snapshot.json")).unwrap();
    for (open, settled, good) in [(61, 0, true), (62, 0, false), (0, 50, true), (0, 51, false), (61, 50, true)] {
        let waiting = (0..open).map(|n| {
            serde_json::json!({"id": format!("0c6a1d8e-3f57-4c9b-8a61-{n:012}"), "kind": "add", "state": "waiting", "stateVersion": 1, "queuePosition": n})
        });
        let refused = (0..settled).map(
            |n| serde_json::json!({"id": format!("1c6a1d8e-3f57-4c9b-8a61-{n:012}"), "kind": "add", "state": "refused", "stateVersion": 1}),
        );
        picture["value"]["jobs"] = waiting.chain(refused).collect();
        assert_eq!(contract::read::<LiveEvent>(&picture["value"].to_string()).is_ok(), good, "{open} open, {settled} settled");
    }
}

#[test]
fn a_message_has_so_many_bytes() {
    let text = |letter: &str, letters: usize| format!(r#"{{"step":"start","at":0,"tries":0,"x":"{}"}}"#, letter.repeat(letters));
    let around = text("", 0).len();
    let why = |text: &str| contract::read::<Phase>(text).unwrap_err();
    // Every one of them has a key too many. A message that is too large is not even looked at.
    assert!(!why(&text("x", 1_048_576 - around)).contains("too large"));
    assert!(why(&text("x", 1_048_577 - around)).contains("message is too large"));
    assert!(why(&text("\u{e9}", 1_048_576 / 2)).contains("message is too large"));
}

/// What the checker gave back for real saves of five programs. The same file runs in TypeScript.
#[test]
fn the_drafts_of_the_checker_come_back_the_same() {
    let file: Value = serde_json::from_str(include_str!("../../recorded/drafts.json")).unwrap();
    let cases = file["cases"].as_array().unwrap();
    assert_eq!(cases.len(), 15);
    for case in cases {
        let back = round::<ReceiptDraft>(&case["value"].to_string());
        assert_eq!(back.as_ref(), Ok(&case["value"]), "{}", case["name"]);
    }
    let sccv = &cases.iter().find(|c| c["name"] == "S.C.C.V., add").unwrap()["value"];
    for key in ["changedRowKey", "fileRowKey", "screenRowKey"] {
        assert_eq!(sccv[key], "23");
    }
    for list in ["asked", "screenReadback", "found", "askedBytes", "foundBytes"] {
        assert!(sccv[list].get("code").is_none(), "{list}");
        // A key that only one of the lists has is no proof.
        let mut wrong = sccv.clone();
        wrong[list]["code"] = "23".into();
        assert!(round::<ReceiptDraft>(&wrong.to_string()).is_err(), "{list}");
    }
    let mut wrong = sccv.clone();
    wrong["screenRowKey"] = "24".into();
    assert!(round::<ReceiptDraft>(&wrong.to_string()).is_err());
}

/// The text of a message after its changes, the same as in `test/random.test.ts`. A change that finds no place any more does nothing.
fn changed(mut value: Value, changes: &[(&str, &str)]) -> String {
    for (n, (path, text)) in changes.iter().enumerate() {
        let (front, last) = path.rsplit_once('.').map_or((None, *path), |(front, last)| (Some(front), last));
        let holder = front.into_iter().flat_map(|f| f.split('.')).try_fold(&mut value, |v, step| match v {
            Value::Object(all) => all.get_mut(step),
            Value::Array(all) => all.get_mut(step.parse::<usize>().ok()?),
            _ => None,
        });
        let mark = Value::from(format!("@{n}@"));
        match holder {
            Some(Value::Object(all)) if text.is_empty() => drop(all.remove(last)),
            Some(Value::Object(all)) => drop(all.insert(last.to_owned(), mark)),
            Some(Value::Array(all)) => match last.parse::<usize>() {
                Ok(at) if at < all.len() && text.is_empty() => drop(all.remove(at)),
                Ok(at) if at < all.len() => all[at] = mark,
                _ => {}
            },
            _ => {}
        }
    }
    changes.iter().enumerate().fold(value.to_string(), |out, (n, (_, text))| {
        let long = text.strip_prefix('~').and_then(|rest| rest.split_once(':'));
        let text = long.map_or_else(|| (*text).to_owned(), |(times, x)| format!("\"{}\"", x.repeat(times.parse().unwrap())));
        out.replacen(&format!("\"@{n}@\""), &text, 1)
    })
}

/// `recorded/random.json` holds what TypeScript says of 5,000 messages that a small change made odd.
#[test]
fn rust_says_yes_and_no_to_the_same_messages_as_typescript() {
    let all: Vec<Vec<Value>> = serde_json::from_str(include_str!("../../recorded/random.json")).unwrap();
    assert_eq!(all.len(), 5000);
    let good: std::collections::BTreeMap<_, _> =
        ["events", "requests", "shapes"].into_iter().flat_map(examples).map(|(name, schema, value)| (name, (schema, value))).collect();
    let (mut wrong, mut yes) = (vec![], 0);
    for case in &all {
        let (schema, value) = &good[case[0].as_str().unwrap()];
        let changes: Vec<_> = case[2..].iter().map(|c| (c[0].as_str().unwrap(), c[1].as_str().unwrap())).collect();
        let said = go_text(schema, &changed(value.clone(), &changes)).unwrap();
        yes += usize::from(said.is_ok());
        if said.is_ok() != (case[1] == 1) {
            wrong.push(format!("TypeScript {}, Rust {:?}: {}", case[1], said.err(), serde_json::to_string(case).unwrap()));
        }
    }
    assert!(wrong.is_empty(), "{} of {} differ:\n{}", wrong.len(), all.len(), wrong.join("\n"));
    assert!(yes > 500 && yes < 4500, "{yes} yes");
}
