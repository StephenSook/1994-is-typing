#[path = "../../../tests/books/sample.rs"]
mod sample;

use check::{Input, book_sha, check};
use contract::{BookSource, Proof, SideKind};
use sample::*;
use serde_json::{Value, json};

fn add() -> (Input, BookSource, BookSource) {
    let parent = mixed();
    let mut new = parent.clone();
    let rows = new.files.get_mut(DBF).expect("rows");
    rows[1..5].copy_from_slice(&[26, 12, 31, 3]);
    rows.pop();
    rows.extend_from_slice(b"  24AL    ");
    rows.extend_from_slice(b"          \x1a");
    let recorded = |s| serde_json::from_str::<Value>(s).expect("example")["value"].take();
    let mut map = recorded(include_str!("../../../packages/contract/recorded/shapes/form-map.json"));
    let mut job = recorded(include_str!("../../../packages/contract/recorded/requests/add.json"));
    let mut draft = recorded(include_str!("../../../packages/contract/recorded/shapes/receipt-draft-add.json"));
    map["boxes"][0]["column"] = json!("NAME");
    map["boxes"].as_array_mut().expect("boxes").truncate(1);
    map["file"] = json!(DBF);
    map["programId"] = json!("sample");
    map["keyColumn"] = json!("ID");
    map["sideChanges"] = json!([allow(DBF, SideKind::Header)]);
    job["values"] = json!({"name":"AL"});
    for k in ["asked", "screenReadback", "found"] {
        draft[k] = job["values"].clone();
    }
    for k in ["askedBytes", "foundBytes"] {
        draft[k] = json!({"name":"414c"});
    }
    for k in ["changedRowKey", "fileRowKey", "screenRowKey"] {
        draft[k] = json!("24");
    }
    draft["file"] = json!(DBF);
    draft["otherFilesChanged"] = json!([]);
    draft["rowsBefore"] = json!(3);
    draft["rowsAfter"] = json!(4);
    draft["sha"] = json!(book_sha(&new.files));
    let input = serde_json::from_value(json!({
        "job":job,"map":map,"files":serde_json::from_str::<Value>(FILES).expect("list"),"draft":draft,"parentRev":draft["parentRev"],"parentSha":book_sha(&parent.files),
        "machineDays":{"start":"20261231","end":"20261231"}
    }))
    .expect("input");
    (input, parent, new)
}

#[test]
fn one_row_added_old_same() {
    let (input, parent, new) = add();
    let answer = check(&input, &parent, &new, None).expect("valid add");
    assert_eq!(answer.unchanged, 3);
    assert_eq!(answer.diff.added[0].key, "24");
    assert_eq!(answer.receipt, input.draft);
    assert_eq!(answer.row_changes.added[0].after_bytes.as_ref().expect("bytes")["NAME"], "414c20202020");
    assert_eq!(answer.table_sha, text::Table::by_name("cp860").expect("table").sha_hex());
}

#[test]
fn a_new_hash_does_not_excuse_an_old_row_change() {
    let (mut input, parent, mut new) = add();
    new.files.get_mut(FIXED).expect("other")[5] = b'X';
    input.draft.sha = book_sha(&new.files);
    assert_eq!(check(&input, &parent, &new, None).expect_err("old row changed")[0].code, "rows");
}

#[test]
fn cut_short_file_is_an_error() {
    let (mut input, parent, mut new) = add();
    let data = new.files[DBF].clone();
    for n in 0..data.len() - 1 {
        new.files.insert(DBF.into(), data[..n].to_vec());
        input.draft.sha = book_sha(&new.files);
        assert_eq!(check(&input, &parent, &new, None).expect_err("cut")[0].code, "file");
    }
}

#[test]
fn random_bytes_and_large_counts_do_not_panic() {
    let (mut input, parent, mut new) = add();
    if let Proof::Add { typed, .. } = &mut input.draft.proof {
        typed.rows_before = u32::MAX;
    }
    assert!(check(&input, &parent, &new, None).is_err());
    let mut seed = 1994u32;
    for n in 0..512 {
        let file = if n % 2 == 0 { DBF } else { FIXED };
        let bytes = (0..n)
            .map(|_| {
                seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                (seed >> 24) as u8
            })
            .collect();
        new.files.insert(file.into(), bytes);
        input.draft.sha = book_sha(&new.files);
        assert!(check(&input, &parent, &new, None).is_err());
        new = add().2;
    }
}
