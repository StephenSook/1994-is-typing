//! Replay just the changed ranges of the captured files on the clean books.
//! Both hashes and the expected field bytes came from the captures, independently of the reader.
#[allow(dead_code)]
pub mod foxpro;

use check::{Answer, Input, book_sha, check};
use contract::{BookSource, ProgramManifest, Vals};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{collections::BTreeMap, fs, path::Path};

#[derive(Deserialize)]
struct Save {
    run: Value,
    rows: u32,
    key: String,
    parent: String,
    sha: String,
    fields: Vals,
    changes: BTreeMap<String, Vec<(usize, String)>>,
}

/// All captures were made on this day, and the old computer had the same day.
pub const DAY: &str = "20261231";

/// The captures stand beside the tests of `check`. The tests of `web` replay them too, and those run in another folder.
const HERE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../check/tests");

/// `fluxo-3` is the third capture of the program `fluxo`.
pub fn replay(id: &str) -> (Input, BookSource, BookSource) {
    let program = id.split_once('-').map_or(id, |(program, _)| program);
    // A program that we may not share has no folder in programs/. Only its book of invented records is here.
    let dir = Some(Path::new(HERE).join("books").join(program))
        .filter(|d| d.is_dir())
        .unwrap_or_else(|| Path::new("../../programs").join(program));
    let manifest: ProgramManifest = contract::read(&fs::read_to_string(dir.join("manifest.json")).expect("manifest")).expect("program");
    let map: contract::FormMap = contract::read(&fs::read_to_string(dir.join("map.json")).expect("map")).expect("form map");
    let save: Save = serde_json::from_slice(&fs::read(format!("{HERE}/saves/{id}.json")).expect("capture")).expect("save");
    let parent = BookSource {
        tables: manifest.tables,
        storage_table: map.text.storage.table.clone(),
        files: manifest
            .book_files
            .into_iter()
            .map(|name| {
                let bytes = fs::read(dir.join("book").join(&name)).expect("book file");
                (name, bytes)
            })
            .collect(),
    };
    assert_eq!(book_sha(&parent.files), save.parent);
    let mut after = parent.clone();
    for (file, ranges) in &save.changes {
        let data = after.files.get_mut(file).expect("existing book file");
        for (at, hex) in ranges {
            assert!(hex.len().is_multiple_of(2) && *at <= data.len());
            let end = at + hex.len() / 2;
            data.resize(data.len().max(end), 0);
            for (i, byte) in data[*at..end].iter_mut().enumerate() {
                *byte = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).expect("hex byte");
            }
        }
    }
    assert_eq!(book_sha(&after.files), save.sha);

    // Use the contract example for job identifiers. The clean book is revision zero.
    let example = |s| serde_json::from_str::<Value>(s).expect("example")["value"].take();
    let mut job = example(include_str!("../../../../packages/contract/recorded/requests/add.json"));
    job["values"] = save.run["values"].clone();
    job["formId"] = json!(map.form_id);
    job["formVersion"] = json!(map.version);
    let others: Vec<_> = save.changes.keys().filter(|name| **name != map.file).collect();
    let input = serde_json::from_value(json!({
        "job": job, "map": map, "parentRev": 0, "parentSha": save.parent,
        "machineDays": { "start": DAY, "end": DAY },
        "draft": {
            "kind": "add", "place": job["place"], "jobId": job["id"], "parentRev": 0,
            "sha": save.sha, "ms": save.run["ms"], "file": map.file, "otherFilesChanged": others,
            "changedRowKey": save.key, "fileRowKey": save.key, "screenRowKey": save.key,
            "rowsBefore": save.rows, "rowsAfter": save.rows + 1, "oldRowsSame": true,
            "asked": job["values"], "found": job["values"], "screenReadback": save.run["again"],
            "askedBytes": save.fields, "foundBytes": save.fields, "notSeenOnScreen": [], "reopenedSame": true
        }
    }))
    .expect("input");
    (input, parent, after)
}

/// One letter of the address in the saved record is corrected.
#[allow(dead_code)]
pub fn edited() -> (Input, BookSource, BookSource) {
    edit_of("sccv", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9")
}

/// The saved record of a capture gets other words in one box.
pub fn edit_of(id: &str, field: &str, old: &str, new: &str) -> (Input, BookSource, BookSource) {
    let (add, _, parent) = replay(id);
    let program = id.split_once('-').map_or(id, |(program, _)| program);
    let form: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(format!("../../programs/{program}/form.json")).expect("form file")).expect("form");
    let fields: Vec<contract::Field> = serde_json::from_value(form["fields"].clone()).expect("fields");
    let book = book::read_book(&parent).expect("parent");
    let key = serde_json::to_value(&add.draft).expect("draft")["fileRowKey"].as_str().expect("key").to_owned();
    let row = book.tables[0].rows.iter().find(|r| r.key == key).expect("saved row");
    let seen = fields
        .iter()
        .filter(|f| f.hidden_for.is_empty())
        .map(|f| (f.key.clone(), check::display(&f.rule, &row.values[&f.rule.column]).expect("shown")))
        .collect();
    let mut after = parent.clone();
    let data = after.files.get_mut(&add.map.file).expect("table");
    let table = text::Table::by_name(&add.map.text.storage.table).expect("letters");
    let stored = |words: &str| words.chars().map(|c| table.byte(c).expect("letter")).collect::<Vec<u8>>();
    let (was, now) = (stored(old), stored(new));
    let at = data.windows(was.len()).rposition(|w| w == was).expect("address");
    data[at..at + now.len()].copy_from_slice(&now);
    let mut i = serde_json::to_value(&add).expect("input");
    let bytes = text::raw_hex(&now);
    i["fields"] = form["fields"].clone();
    i["rowVersion"] = 1.into();
    i["parentSha"] = book_sha(&parent.files).into();
    i["job"]["kind"] = "edit".into();
    i["job"]["values"] = serde_json::json!({ field: new });
    i["job"]["editsRow"] = serde_json::json!({ "key": key, "rowVersion": 1, "seenHash": check::seen_hash(&seen) });
    let d = i["draft"].as_object_mut().expect("draft");
    d.remove("oldRowsSame");
    for (k, v) in [
        ("kind", "edit".into()),
        ("otherRowsSame", true.into()),
        ("sha", book_sha(&after.files).into()),
        ("rowsBefore", d["rowsAfter"].clone()),
        ("otherFilesChanged", serde_json::json!([])),
    ] {
        d.insert(k.into(), v);
    }
    for k in ["asked", "found", "screenReadback"] {
        d.insert(k.into(), serde_json::json!({ field: new }));
    }
    for k in ["askedBytes", "foundBytes"] {
        d.insert(k.into(), serde_json::json!({ field: bytes }));
    }
    (serde_json::from_value(i).expect("edit"), parent, after)
}

/// A job about the whole book, with the rows that changed: first the new ones, then the ones that are gone.
/// A restore goes back to `after`, which was revision 0 as well.
#[allow(dead_code)]
pub fn on_the_book(kind: &str, input: &Input, before: &BookSource, after: &BookSource, keys: &[&str]) -> Result<Answer, &'static str> {
    let mut i = serde_json::to_value(input).expect("input");
    let sha = book_sha(&after.files);
    let others: Vec<_> = after.files.iter().filter(|(n, b)| **n != input.map.file && before.files[*n] != **b).map(|(n, _)| n).collect();
    let job = i["job"].as_object_mut().expect("job");
    job.retain(|k, _| ["id", "deviceId", "shopId", "place", "placeVersion"].contains(&k.as_str()));
    let version = job["placeVersion"].as_u64().expect("version");
    let (more, proof) = match kind {
        "desk" => (json!({"sessionId": "visit"}), json!({"changedRowKeys": keys})),
        "restore" => (json!({"targetRev": 0, "expectedHead": 0}), json!({"sameAsRev": 0})),
        _ => (json!({"uploadSha": sha, "expectedHead": 0}), json!({"changedRowKeys": keys, "newPlaceVersion": version + 1})),
    };
    job.extend(more.as_object().expect("object").clone());
    job.insert("kind".into(), kind.into());
    let mut draft = json!({
        "kind": kind, "jobId": job["id"], "place": job["place"], "parentRev": 0, "ms": 1, "sha": sha, "otherFilesChanged": others
    });
    draft.as_object_mut().expect("draft").extend(proof.as_object().expect("proof").clone());
    i["draft"] = draft;
    i["parentSha"] = book_sha(&before.files).into();
    let target = (kind == "restore").then_some(&after.files);
    if target.is_some() {
        i["targetRev"] = 0.into();
    }
    check(&serde_json::from_value(i).expect("input"), before, after, target).map_err(|e| e[0].code)
}

#[allow(dead_code)]
pub fn whole_book(kind: &str, input: &Input, before: &BookSource, after: &BookSource, keys: &[&str]) -> Result<(), &'static str> {
    on_the_book(kind, input, before, after, keys).map(drop)
}
