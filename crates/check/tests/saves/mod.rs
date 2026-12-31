//! Replay just the changed ranges of the captured files on the clean books.
//! Both hashes and the expected field bytes came from the captures, independently of the reader.
use check::{Input, book_sha};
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

/// `fluxo-3` is the third capture of the program `fluxo`.
pub fn replay(id: &str) -> (Input, BookSource, BookSource) {
    let program = id.split_once('-').map_or(id, |(program, _)| program);
    // A program that we may not share has no folder in programs/. Only its book of invented records is here.
    let dir =
        Some(Path::new("tests/books").join(program)).filter(|d| d.is_dir()).unwrap_or_else(|| Path::new("../../programs").join(program));
    let manifest: ProgramManifest = contract::read(&fs::read_to_string(dir.join("manifest.json")).expect("manifest")).expect("program");
    let map: contract::FormMap = contract::read(&fs::read_to_string(dir.join("map.json")).expect("map")).expect("form map");
    let save: Save = serde_json::from_slice(&fs::read(format!("tests/saves/{id}.json")).expect("capture")).expect("save");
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
