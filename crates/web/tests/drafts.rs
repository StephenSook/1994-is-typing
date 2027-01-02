//! A captured save goes through the checker in the way that the page and the server ask it.
//! What comes back has to be what packages/contract/recorded/drafts.json says, and the contract has to read it.
#[path = "../../check/tests/saves/mod.rs"]
#[allow(dead_code)]
mod saves;

use check::Input;
use contract::{BookSource, ReceiptDraft};
use serde_json::{Value, json};

/// The question about one save, and the files of both books one after the other.
fn question(input: &Input, parent: &BookSource, new: &BookSource) -> (Value, Vec<u8>) {
    let (mut meta, mut bytes) = (json!({ "tables": new.tables, "storageTable": new.storage_table, "input": input }), Vec::new());
    for (name, book) in [("parent", parent), ("files", new)] {
        meta[name] = book.files.iter().map(|(file, data)| json!([file, data.len()])).collect();
        bytes.extend(book.files.values().flatten());
    }
    (meta, bytes)
}

fn sccv() -> (Value, Vec<u8>) {
    let (input, parent, after) = saves::replay("sccv");
    let (mut meta, bytes) = question(&input, &parent, &after);
    // The capture typed the number that the program offered. Nobody is asked for it today, so no request has it.
    let input = &mut meta["input"];
    for list in ["/job/values", "/draft/asked", "/draft/found", "/draft/screenReadback", "/draft/askedBytes", "/draft/foundBytes"] {
        input.pointer_mut(list).and_then(Value::as_object_mut).expect(list).remove("code").expect("the offered number");
    }
    (meta, bytes)
}

fn refused(meta: &Value, bytes: &[u8]) -> String {
    web::check(&meta.to_string(), bytes).expect_err("the contract refuses this")
}

#[test]
fn the_checker_gives_what_the_contract_says_and_takes_nothing_that_it_refuses() {
    let (meta, bytes) = sccv();
    let answer: Value = serde_json::from_str(&web::check(&meta.to_string(), &bytes).expect("a packet")).expect("json");
    let given = &answer["Ok"]["receipt"];
    contract::read::<ReceiptDraft>(&given.to_string()).expect("the contract reads what the checker gives");
    let file: Value = serde_json::from_str(include_str!("../../../packages/contract/recorded/drafts.json")).expect("drafts");
    let recorded = &file["cases"].as_array().expect("cases").iter().find(|c| c["name"] == "S.C.C.V., add").expect("the same save")["value"];
    // The numbers of the job and of the revision, and the milliseconds, are examples there.
    for (key, value) in recorded.as_object().expect("a draft") {
        if !["jobId", "parentRev", "ms"].contains(&key.as_str()) {
            assert_eq!(&given[key], value, "{key}");
        }
    }
    assert_eq!(given.as_object().expect("a draft").len(), recorded.as_object().expect("a draft").len());

    type Wrong = (&'static str, fn(&mut Value));
    let wrong: [Wrong; 8] = [
        ("draft", |m| m["input"]["draft"]["extra"] = json!(false)),
        ("draft", |m| m["input"]["draft"]["ms"] = json!(2_147_483_648_u32)),
        ("draft", |m| m["input"]["draft"]["restored"] = Value::Null),
        ("job", |m| m["input"]["job"]["extra"] = json!(1)),
        ("map", |m| m["input"]["map"]["extra"] = json!(1)),
        ("map", |m| {
            let boxes = m["input"]["map"]["boxes"].as_array_mut().expect("boxes");
            let date = boxes.iter_mut().find_map(|b| b.get_mut("date")?.as_object_mut()).expect("a box with a date");
            assert!(date.remove("century").is_some());
        }),
        ("tables", |m| m["tables"][0]["extra"] = json!(1)),
        ("allowed", |m| m["allowed"] = json!([{ "file": "X", "extra": 1 }])),
    ];
    for (about, change) in wrong {
        let mut one = meta.clone();
        change(&mut one);
        assert!(refused(&one, &bytes).starts_with(&format!("{about}: ")), "{about}: {}", refused(&one, &bytes));
    }
}

/// The draft that goes in is what the runner saw, and the old program can do something else than it was asked. That is a refusal of the
/// checker, with its code and its box, and not a packet that nobody can read.
#[test]
fn what_the_runner_saw_goes_to_the_checker_also_when_it_is_not_what_was_asked() {
    let (meta, bytes) = sccv();
    let seen = [
        ("/found/name", json!("ANA"), "draft"),
        ("/foundBytes/name", json!("414e41"), "draft"),
        ("/askedBytes/name", json!("414e41"), "bytes"),
        ("/screenReadback/name", json!("ANA"), "screen"),
        ("/screenReadback", json!({}), "screen"),
        ("/screenRowKey", json!("1"), "key"),
        ("/reopenedSame", json!(false), "screen"),
        ("/oldRowsSame", json!(false), "draft"),
        ("/rowsAfter", json!(1), "draft"),
    ];
    for (at, value, code) in seen {
        let mut one = meta.clone();
        *one["input"]["draft"].pointer_mut(at).expect(at) = value;
        let answer: Value = serde_json::from_str(&web::check(&one.to_string(), &bytes).expect(at)).expect("json");
        assert_eq!(answer["Err"][0]["code"], code, "{at}: {answer}");
        assert!(answer["Err"][0]["about"].is_string() && answer["Err"][0]["why"].is_string(), "{at}: {answer}");
    }
}
