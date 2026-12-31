//! Run the product's own checker on a real save. real <programs folder> <id> <book before> <book after> <values json>
use check::{Input, book_sha, check};
use contract::BookSource;
use serde_json::{Value, json};
use std::collections::BTreeMap;

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let read = |p: String| serde_json::from_slice::<Value>(&std::fs::read(&p).expect(&p)).expect("json");
    let (map, man) = (read(format!("{}/{}/map.json", a[0], a[1])), read(format!("{}/{}/manifest.json", a[0], a[1])));
    let fixed = man["fixedFiles"].as_object().expect("fixed").clone();
    let folder = |p: &str| -> BookSource {
        let mut files = BTreeMap::new();
        for e in std::fs::read_dir(p).expect("folder").flatten() {
            let name = e.file_name().to_string_lossy().to_uppercase();
            if e.path().is_file() && !fixed.contains_key(&name) && !name.ends_with(".EXE") && !name.ends_with(".BAT") {
                files.insert(name, std::fs::read(e.path()).expect("file"));
            }
        }
        BookSource {
            files,
            tables: serde_json::from_value(man["tables"].clone()).expect("tables"),
            storage_table: map["text"]["storage"]["table"].as_str().expect("table").into(),
        }
    };
    let (parent, new) = (folder(&a[2]), folder(&a[3]));
    let run = read(a[4].clone());
    let recorded = |s| serde_json::from_str::<Value>(s).expect("example")["value"].take();
    let mut job = recorded(include_str!("../../../packages/contract/recorded/requests/add.json"));
    let mut draft = recorded(include_str!("../../../packages/contract/recorded/shapes/receipt-draft-add.json"));
    job["values"] = run["values"].clone();
    job["formId"] = map["formId"].clone();
    job["formVersion"] = map["version"].clone();
    let after = match book::read_book(&new) {
        Ok(f) => f,
        Err(e) => {
            println!("REFUSED by the reader: {} {}", e.file, e.detail);
            std::process::exit(1)
        }
    };
    let before = book::read_book(&parent).expect("before");
    let file = map["file"].as_str().expect("file");
    let t = after.tables.iter().find(|t| t.file == file).expect("table");
    let b = before.tables.iter().find(|t| t.file == file).expect("table");
    let old: Vec<_> = b.live().map(|r| r.number).collect();
    let row = t.live().find(|r| !old.contains(&r.number)).expect("a new row");
    let storage: contract::LetterMap = serde_json::from_value(map["text"]["storage"].clone()).expect("map");
    let mut bytes = serde_json::Map::new();
    for x in map["boxes"].as_array().expect("boxes") {
        let v = row.values.get(x["column"].as_str().expect("column")).cloned().unwrap_or_default();
        bytes.insert(x["key"].as_str().expect("key").into(), json!(text::raw_hex(&text::encode(&v, &storage).unwrap_or_default())));
    }
    for k in ["asked", "found"] {
        draft[k] = run["values"].clone();
    }
    draft["screenReadback"] = run["again"].clone();
    for k in ["askedBytes", "foundBytes"] {
        draft[k] = Value::Object(bytes.clone());
    }
    for k in ["changedRowKey", "fileRowKey", "screenRowKey"] {
        draft[k] = json!(row.key);
    }
    draft["file"] = json!(file);
    draft["rowsBefore"] = json!(b.live().count());
    draft["rowsAfter"] = json!(t.live().count());
    draft["sha"] = json!(book_sha(&new.files));
    let others: Vec<_> = parent
        .files
        .keys()
        .chain(new.files.keys())
        .filter(|n| *n != file && parent.files.get(*n) != new.files.get(*n))
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();
    draft["otherFilesChanged"] = json!(others);
    let input: Input = serde_json::from_value(
        json!({"job":job,"map":map,"draft":draft,"parentRev":draft["parentRev"],"parentSha":book_sha(&parent.files)}),
    )
    .expect("input");
    match check(&input, &parent, &new, None) {
        Ok(a) => println!("ACCEPTED: {} old rows unchanged, added {}, receipt sha {}", a.unchanged, a.diff.added[0].key, a.receipt.sha),
        Err(e) => {
            for r in e {
                println!("REFUSED: {} / {} / {}", r.code, r.about, r.why)
            }
        }
    }
}
