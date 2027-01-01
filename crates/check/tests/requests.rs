//! The request, the map and the revision around a real save. Each case changes one thing only.
mod saves;

use check::{Answer, Input, book_sha, check};
use contract::{BookSource, BookTable, FixedColumn, FixedLayout, Reader};
use saves::replay;
use serde_json::{Value, json};

fn run(i: &Value, before: &BookSource, after: &BookSource, target: Option<&BookSource>) -> Result<Answer, &'static str> {
    let input: Input = serde_json::from_value(i.clone()).expect("input");
    check(&input, before, after, target.map(|b| &b.files)).map_err(|e| e[0].code)
}

fn code(i: &Value, before: &BookSource, after: &BookSource, target: Option<&BookSource>) -> &'static str {
    run(i, before, after, target).map(drop).expect_err("accepted")
}

#[test]
fn a_request_with_one_fault_is_refused() {
    let (input, parent, after) = replay("sccv");
    let good = serde_json::to_value(&input).expect("input");
    let other = "0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a03";
    let cases: [(&[&str], Value, &str); 9] = [
        (&["/job/placeVersion"], json!(0), "request"),
        (&["/job/place", "/draft/place"], json!("old_pc"), "request"),
        (&["/draft/jobId"], json!(other), "request"),
        (&["/draft/place"], json!("practice"), "request"),
        (&["/map/keyColumn"], json!("NOMCLI"), "map"),
        (&["/map/text/screen/tableSha"], json!("0".repeat(64)), "map"),
        (&["/map/version"], json!(0), "map"),
        (&["/draft/parentRev"], json!(1), "parent"),
        (&["/parentSha"], json!("0".repeat(64)), "parent"),
    ];
    assert!(run(&good, &parent, &after, None).is_ok());
    for (places, value, why) in cases {
        let mut i = good.clone();
        for place in places {
            *i.pointer_mut(place).expect("place") = value.clone();
        }
        assert_eq!(code(&i, &parent, &after, None), why, "{places:?}");
    }
}

#[test]
fn both_books_have_one_shape_and_names_in_capitals() {
    let (input, parent, after) = replay("sccv");
    let good = serde_json::to_value(&input).expect("input");
    let refused = |change: &dyn Fn(&mut BookSource, &mut BookSource)| {
        let (mut a, mut b, mut i) = (parent.clone(), after.clone(), good.clone());
        change(&mut a, &mut b);
        i["parentSha"] = book_sha(&a.files).into();
        i["draft"]["sha"] = book_sha(&b.files).into();
        code(&i, &a, &b, None)
    };
    // The key of the old book is another column.
    assert_eq!(refused(&|a, _| a.tables[0].key_column = "NOMCLI".into()), "map");
    // One of the books, or both, is read with letters that the map does not name.
    assert_eq!(refused(&|a, _| a.storage_table = "cp850".into()), "map");
    assert_eq!(refused(&|a, b| [a, b].into_iter().for_each(|x| x.storage_table = "cp850".into())), "map");
    for name in ["", "cviold.ntx"] {
        assert_eq!(refused(&|a, b| [a, b].into_iter().for_each(|x| drop(x.files.insert(name.into(), vec![])))), "map", "{name:?}");
    }
}

/// A job about the whole book, made from the input of an add.
fn whole(input: &Input, before: &BookSource, after: &BookSource, job: Value, proof: Value) -> Value {
    let mut i = serde_json::to_value(input).expect("input");
    let old = i["job"].take();
    i["job"] = job;
    i["draft"] = proof;
    for k in ["id", "deviceId", "shopId", "place", "placeVersion"] {
        i["job"][k] = old[k].clone();
    }
    let others: Vec<_> =
        after.files.iter().filter(|(n, b)| **n != input.map.file && before.files.get(*n) != Some(b)).map(|x| x.0).collect();
    i["draft"]["kind"] = i["job"]["kind"].clone();
    i["draft"]["jobId"] = old["id"].clone();
    i["draft"]["place"] = old["place"].clone();
    i["draft"]["otherFilesChanged"] = json!(others);
    i["draft"]["sha"] = book_sha(&after.files).into();
    i["draft"]["ms"] = 1.into();
    i["draft"]["parentRev"] = 5.into();
    i["parentRev"] = 5.into();
    i["parentSha"] = book_sha(&before.files).into();
    i
}

fn desk(input: &Input, before: &BookSource, after: &BookSource, keys: &[&str]) -> Value {
    whole(input, before, after, json!({"kind": "desk", "sessionId": "visit"}), json!({ "changedRowKeys": keys }))
}

fn restore(input: &Input, before: &BookSource, after: &BookSource) -> Value {
    let mut i = whole(input, before, after, json!({"kind": "restore", "targetRev": 3, "expectedHead": 5}), json!({"sameAsRev": 3}));
    i["targetRev"] = 3.into();
    i
}

#[test]
fn a_restore_gives_back_the_chosen_revision() {
    let (input, old, head) = replay("sccv");
    let good = restore(&input, &head, &old);
    let answer = run(&good, &head, &old, Some(&old)).expect("restore");
    assert_eq!(answer.row_changes.deleted.len(), 1);
    // The head itself may be the target, and nothing changes then.
    let mut same = restore(&input, &old, &old);
    for place in ["/job/targetRev", "/draft/sameAsRev", "/targetRev"] {
        *same.pointer_mut(place).expect("place") = 5.into();
    }
    assert!(run(&same, &old, &old, Some(&old)).is_ok());
    let cases: [(&[&str], u32); 4] = [
        (&["/job/expectedHead"], 4),
        (&["/job/targetRev", "/draft/sameAsRev", "/targetRev"], 6),
        (&["/draft/sameAsRev"], 2),
        (&["/targetRev"], 2),
    ];
    for (places, value) in cases {
        let mut i = good.clone();
        for place in places {
            *i.pointer_mut(place).expect("place") = value.into();
        }
        assert_eq!(code(&i, &head, &old, Some(&old)), "restore", "{places:?}");
    }
    assert_eq!(code(&good, &head, &old, None), "restore");
    assert_eq!(code(&good, &head, &old, Some(&head)), "restore");
}

/// The shop had two names that look alike. To go back to that book is right.
#[test]
fn a_restore_may_bring_back_two_names_that_look_alike() {
    let (input, head, mut old) = replay("alankar");
    let at = head.files["ADDRESS.TRP"].len() - 1 + 36;
    let cell = &mut old.files.get_mut("ADDRESS.TRP").expect("people")[at..at + 40];
    cell.fill(b' ');
    cell[..18].copy_from_slice(b"sample, anil mango");
    saves::foxpro::index_again(&mut old);
    assert!(run(&restore(&input, &head, &old), &head, &old, Some(&old)).is_ok());
}

#[test]
fn a_desk_visit_has_a_session_and_an_import_its_upload() {
    let (input, parent, after) = replay("sccv");
    let mut visit = desk(&input, &parent, &after, &["23"]);
    let answer = run(&visit, &parent, &after, None).expect("visit");
    assert_eq!((answer.unchanged, answer.diff.rows_before, answer.diff.rows_after), (22, 22, 23));
    visit["job"]["sessionId"] = "".into();
    assert_eq!(code(&visit, &parent, &after, None), "request");

    let job = json!({"kind": "import", "uploadSha": book_sha(&after.files), "expectedHead": 5});
    let good = whole(&input, &parent, &after, job, json!({"changedRowKeys": ["23"], "newPlaceVersion": 2}));
    assert!(run(&good, &parent, &after, None).is_ok());
    for (place, value) in [("/job/expectedHead", json!(4)), ("/job/uploadSha", json!("0".repeat(64))), ("/draft/newPlaceVersion", json!(3))]
    {
        let mut i = good.clone();
        *i.pointer_mut(place).expect("place") = value;
        assert_eq!(code(&i, &parent, &after, None), "upload", "{place}");
    }
}

/// -23 and 23 are two numbers, -0 and 0 are one.
#[test]
fn the_minus_of_a_number_counts() {
    let (input, parent, after) = replay("camera3");
    let end = parent.files["SOCIOS.DBF"].len() - 1;
    let answer = |old: &[u8; 5], new: &[u8; 5], key: &str| {
        let (mut a, mut b) = (parent.clone(), after.clone());
        for book in [&mut a, &mut b] {
            book.files.get_mut("SOCIOS.DBF").expect("members")[end - 299..end - 294].copy_from_slice(old);
        }
        b.files.get_mut("SOCIOS.DBF").expect("members")[end + 1..end + 6].copy_from_slice(new);
        // The program would have written these numbers into its indexes as well.
        [&mut a, &mut b].into_iter().for_each(saves::foxpro::index_again);
        run(&desk(&input, &a, &b, &[key]), &a, &b, None).map(drop)
    };
    assert_eq!(answer(b"  -23", b"   23", "23"), Ok(()));
    assert_eq!(answer(b"  -50", b"   50", "50"), Ok(()));
    assert_eq!(answer(b"   -0", b"    0", "0"), Err("key"));
}

/// A changed row goes to the database as text. More than 64 columns or 2000 letters do not fit there.
#[test]
fn a_changed_row_that_is_too_large_is_refused() {
    let (input, parent, after) = replay("sccv");
    let answer = |columns: u32, len: u32| {
        let (mut a, mut b) = (parent.clone(), after.clone());
        let columns = (0..columns).map(|n| FixedColumn { name: format!("C{n}"), kind: "text".into(), at: n * len, len, places: None });
        let layout = FixedLayout { record_bytes: columns.len() as u32 * len, header_bytes: 0, columns: columns.collect() };
        let row = vec![b'A'; layout.record_bytes as usize];
        let table = BookTable { file: "NOTES.DAT".into(), reader: Reader::Fixed, key_column: "C0".into(), layout: Some(layout) };
        [&mut a, &mut b].into_iter().for_each(|x| x.tables.push(table.clone()));
        a.files.insert("NOTES.DAT".into(), vec![]);
        b.files.insert("NOTES.DAT".into(), row);
        let mut input = input.clone();
        input.files = saves::and_more(&mut input.map, r#"[{ "file": "NOTES.DAT", "role": "table" }]"#);
        run(&desk(&input, &a, &b, &["23", &"A".repeat(len as usize)]), &a, &b, None).map(drop)
    };
    assert_eq!((answer(64, 1), answer(1, 2000)), (Ok(()), Ok(())));
    assert_eq!((answer(65, 1), answer(1, 2001)), (Err("file"), Err("file")));
}
