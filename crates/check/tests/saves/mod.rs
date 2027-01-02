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

/// `fluxo-3` is the third capture of the program `fluxo`. `marjan-1-plain` is the first one of Marjan without its accents: what
/// that program makes of them nobody can say, and the checker does not either.
pub fn replay(id: &str) -> (Input, BookSource, BookSource) {
    if let Some(real) = id.strip_suffix("-plain").filter(|id| id.starts_with("marjan")) {
        return without_accents(replay(real));
    }
    let program = id.split_once('-').map_or(id, |(program, _)| program);
    // A program that we may not share has no folder in programs/. Only its book of invented records is here.
    let dir = Some(Path::new(HERE).join("books").join(program))
        .filter(|d| d.is_dir())
        .unwrap_or_else(|| Path::new("../../programs").join(program));
    let manifest: ProgramManifest = contract::read(&fs::read_to_string(dir.join("manifest.json")).expect("manifest")).expect("program");
    let map: contract::FormMap = contract::read(&fs::read_to_string(dir.join("map.json")).expect("map")).expect("form map");
    // The checker has the lists of our own programs inside, and takes no other one for them.
    let files: Value = if dir.starts_with(HERE) {
        serde_json::from_str(&fs::read_to_string(dir.join("files.json")).expect("files")).expect("list")
    } else {
        json!([])
    };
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
    // Eight saves of Camera 3 were typed after another one. docs/spikes/eac.md names them.
    let parent = match id {
        "camera3-eac-pair-2" | "camera3-eac-pair-5" | "camera3-eac-pair-6" => replay("camera3-eac-pair-1").2,
        "camera3-eac-pair-4" => replay("camera3-eac-pair-3").2,
        "camera3-eac-sign-pair-2" => replay("camera3-eac-sign-pair-1").2,
        "camera3-eac-sign-pair-4" => replay("camera3-eac-sign-pair-3").2,
        "camera3-eac-sign-pair-5" => replay("camera3-eac-sign-10").2,
        "camera3-eac-sign-pair-6" => replay("camera3-eac-sign-9").2,
        _ => parent,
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
    // A capture gives the bytes of a box without the spaces at their front. The file has them.
    let front = save.run["values"]["name"].as_str().map_or(0, |name| name.len() - name.trim_start_matches(' ').len());
    let mut fields = save.fields;
    fields.entry("name".into()).and_modify(|hex| hex.insert_str(0, &"20".repeat(front)));
    let input = serde_json::from_value(json!({
        "job": job, "map": map, "parentRev": 0, "parentSha": save.parent,
        "machineDays": { "start": DAY, "end": DAY },
        "files": files,
        "draft": {
            "kind": "add", "place": job["place"], "jobId": job["id"], "parentRev": 0,
            "sha": save.sha, "ms": save.run["ms"], "file": map.file, "otherFilesChanged": others,
            "changedRowKey": save.key, "fileRowKey": save.key, "screenRowKey": save.key,
            "rowsBefore": save.rows, "rowsAfter": save.rows + 1, "oldRowsSame": true,
            "asked": job["values"], "found": job["values"], "screenReadback": save.run["again"],
            "askedBytes": fields, "foundBytes": fields, "notSeenOnScreen": [], "reopenedSame": true
        }
    }))
    .expect("input");
    (input, parent, after)
}

/// Every letter outside ASCII in the new row becomes a Z, in the row and in its keys.
fn without_accents((input, parent, mut after): (Input, BookSource, BookSource)) -> (Input, BookSource, BookSource) {
    let mut i = serde_json::to_value(&input).expect("input");
    let name = i["draft"]["askedBytes"]["name"].as_str().expect("name").to_owned();
    let name: Vec<u8> = (0..name.len() / 2).map(|n| u8::from_str_radix(&name[2 * n..2 * n + 2], 16).expect("byte")).collect();
    let plain: Vec<u8> = name.iter().map(|b| if b.is_ascii() { *b } else { b'Z' }).collect();
    for data in after.files.values_mut() {
        for (was, now) in [(&name, &plain), (&name.to_ascii_uppercase(), &plain.to_ascii_uppercase())] {
            while let Some(at) = data.windows(was.len()).position(|w| w == was.as_slice()).filter(|_| was != now) {
                data[at..at + now.len()].copy_from_slice(now);
            }
        }
    }
    let words = String::from_utf8(plain.clone()).expect("ASCII");
    for place in ["/job/values", "/draft/asked", "/draft/found", "/draft/screenReadback"] {
        i.pointer_mut(place).expect("place")["name"] = json!(words);
    }
    for place in ["/draft/askedBytes", "/draft/foundBytes"] {
        i.pointer_mut(place).expect("place")["name"] = json!(text::raw_hex(&plain));
    }
    for key in ["changedRowKey", "fileRowKey", "screenRowKey"] {
        i["draft"][key] = json!(words);
    }
    i["draft"]["sha"] = json!(book_sha(&after.files));
    let proven = i["map"]["text"]["provenLetters"].as_str().expect("letters").to_owned();
    i["map"]["text"]["provenLetters"] = json!(proven + "Z");
    (serde_json::from_value(i).expect("plain"), parent, after)
}

/// A book that a test made by hand is one of another program, and the list of its files comes from the books themselves.
#[allow(dead_code)]
pub fn as_another(input: &mut Input, books: &[&BookSource]) {
    input.files = check::files_of(books, &input.map).expect("list");
    input.map.program_id = "another".into();
}

/// Writes the one page of Marjan's index of diskettes again, after a test changed the list by hand.
#[allow(dead_code)]
pub fn disks_again(book: &mut BookSource) {
    let (list, two) = (&book.files["DISKNRS.DBF"], |d: &[u8], at: usize| usize::from(u16::from_le_bytes([d[at], d[at + 1]])));
    let (head, width) = (two(list, 8), two(list, 10));
    let mut keys: Vec<(Vec<u8>, u8)> = (0..list[4]).map(|n| (list[head + usize::from(n) * width + 1..][..5].to_vec(), n + 1)).collect();
    keys.sort();
    let index = book.files.get_mut("DISKNR.NTX").expect("index");
    assert_eq!(index.len(), 2048);
    index[1024] = keys.len() as u8;
    for (n, (key, record)) in keys.iter().enumerate() {
        let at = 1024 + two(index, 1026 + 2 * n);
        index[at..at + 8].copy_from_slice(&[0, 0, 0, 0, *record, 0, 0, 0]);
        index[at + 8..at + 13].copy_from_slice(key);
    }
}

/// The book of this program gets the files of the sample book without the one with fixed places. Our own programs have their
/// lists in the checker, so this is a program of its own, and it brings a list of both.
#[allow(dead_code)]
pub fn and_more(map: &mut contract::FormMap, more: &str) -> Vec<check::BookFile> {
    let own = fs::read_to_string(format!("../../programs/{}/files.json", map.program_id)).expect("own list");
    let mut files: Vec<check::BookFile> = serde_json::from_str(&own).expect("list");
    files.extend(serde_json::from_str::<Vec<check::BookFile>>(more).expect("more").into_iter().filter(|f| f.file != "SAMPLE.DAT"));
    map.program_id.push_str("-and-more");
    files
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
    // No save of ours shows an edit in the register. The program starts for it too, so it counts one more run.
    if let Some(totals) = after.files.get_mut("KEYSHOP.POS") {
        [0, 627].into_iter().for_each(|at| totals[at] += 1);
    }
    let others: Vec<_> = after.files.iter().filter(|(n, b)| **n != add.map.file && parent.files[*n] != **b).map(|(n, _)| n).collect();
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
        ("otherFilesChanged", serde_json::json!(others)),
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
    let target = (kind == "restore").then_some(&after.files);
    check(&job_on_the_book(kind, input, before, after, keys), before, after, target).map_err(|e| e[0].code)
}

#[allow(dead_code)]
pub fn job_on_the_book(kind: &str, input: &Input, before: &BookSource, after: &BookSource, keys: &[&str]) -> Input {
    let mut i = serde_json::to_value(input).expect("input");
    let sha = book_sha(&after.files);
    let others: Vec<_> =
        after.files.iter().filter(|(n, b)| **n != input.map.file && before.files.get(*n) != Some(*b)).map(|(n, _)| n).collect();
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
    if kind == "restore" {
        i["targetRev"] = 0.into();
    }
    serde_json::from_value(i).expect("input")
}

#[allow(dead_code)]
pub fn whole_book(kind: &str, input: &Input, before: &BookSource, after: &BookSource, keys: &[&str]) -> Result<(), &'static str> {
    on_the_book(kind, input, before, after, keys).map(drop)
}

/// The same request about other books, from a runner that hashes and lists what is there. Only the checker can see that
/// something is wrong. `target` is the book that the undone add left.
#[allow(dead_code)]
pub fn ask(input: &Input, parent: &BookSource, child: &BookSource, target: Option<&check::Files>) -> Result<Answer, Vec<check::Reason>> {
    let mut v = serde_json::to_value(input).expect("input");
    let other = |name: &&String| **name != input.map.file && parent.files.get(*name) != child.files.get(*name);
    let names: std::collections::BTreeSet<_> = parent.files.keys().chain(child.files.keys()).filter(other).collect();
    v["draft"]["otherFilesChanged"] = json!(names);
    v["draft"]["sha"] = json!(book_sha(&child.files));
    v["parentSha"] = json!(book_sha(&parent.files));
    if v["job"]["uploadSha"].is_string() {
        v["job"]["uploadSha"] = v["draft"]["sha"].clone();
    }
    if let Some(files) = target.filter(|_| v["undoes"].is_object()) {
        v["undoes"]["receipt"]["sha"] = json!(book_sha(files));
    }
    check(&serde_json::from_value(v).expect("input"), parent, child, target)
}

/// The undo of an add that nothing came after. The caller says the hashes with `ask`.
#[allow(dead_code)]
pub fn undo_of(add: &Input, before: &BookSource, after: &BookSource) -> Input {
    let example: Value = serde_json::from_str(include_str!("../../../../packages/contract/recorded/requests/undo.json")).expect("example");
    let mut job = example["value"].clone();
    job["targetJobId"] = json!(add.draft.job_id);
    job["expectedHead"] = json!(1);
    let contract::Proof::Add { typed, .. } = &add.draft.proof else { panic!("an add") };
    let said = serde_json::to_value(check(add, before, after, None).expect("the add")).expect("answer");
    serde_json::from_value(json!({
        "machineDays": { "start": DAY, "end": DAY }, "job": job, "map": add.map, "files": add.files, "parentRev": 1, "parentSha": "",
        "rowVersion": 1, "targetRev": 1,
        "undoes": { "receipt": add.draft, "rowVersion": 1, "otherRows": said["otherRows"] },
        "draft": {
            "kind": "undo", "jobId": job["id"], "place": job["place"], "parentRev": 1, "ms": 1, "sha": "",
            "otherFilesChanged": [], "goneRowKey": typed.file_row_key, "laterJobsSame": true
        }
    }))
    .expect("undo")
}
