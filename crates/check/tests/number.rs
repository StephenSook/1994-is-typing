//! The person does not know the next free customer number, so the phone does not send one. The machine picks it.
mod saves;

use check::{Input, book_sha, check};
use contract::{BookSource, Proof};
use saves::replay;
use serde_json::Value;

const TABLE: &str = "CVBCLIEN.DBF";
const PARTS: [&str; 5] = ["asked", "found", "screenReadback", "askedBytes", "foundBytes"];

/// The real save, asked for without some of its boxes.
fn without(input: &Input, boxes: &[&str]) -> Input {
    let mut i = serde_json::to_value(input).expect("input");
    let leave_out = |v: &mut Value| v.as_object_mut().expect("values").retain(|k, _| !boxes.contains(&k.as_str()));
    leave_out(&mut i["job"]["values"]);
    PARTS.iter().for_each(|part| leave_out(&mut i["draft"][part]));
    serde_json::from_value(i).expect("input")
}

/// The runner says what the file says: its hash, and `key` three times.
fn answer(input: &Input, parent: &BookSource, after: &BookSource, key: &str) -> Result<contract::Typed, &'static str> {
    let mut i = input.clone();
    i.draft.sha = book_sha(&after.files);
    let Proof::Add { typed, .. } = &mut i.draft.proof else { panic!("an add") };
    for k in [&mut typed.changed_row_key, &mut typed.file_row_key, &mut typed.screen_row_key] {
        *k = key.to_owned();
    }
    let answer = check(&i, parent, after, None).map_err(|e| e[0].code)?;
    let Proof::Add { typed, .. } = answer.receipt.proof else { panic!("an add") };
    Ok(typed)
}

/// Another number for the new customer, in the row and in the index.
fn numbered(after: &BookSource, stored: &[u8; 5], key: &[u8; 5]) -> BookSource {
    let mut book = after.clone();
    let table = book.files.get_mut(TABLE).expect("customers");
    let row = table.len() - 1 - 178;
    assert_eq!(&table[row + 1..row + 6], b"   23");
    table[row + 1..row + 6].copy_from_slice(stored);
    let index = book.files.get_mut("CVICLI1.NTX").expect("index");
    let at = index.windows(5).rposition(|w| w == b"00023").expect("entry");
    index[at..at + 5].copy_from_slice(key);
    book
}

#[test]
fn a_number_that_nobody_asked_for_comes_from_the_new_row() {
    let (input, parent, after) = replay("sccv");
    let input = without(&input, &["code"]);
    let typed = answer(&input, &parent, &after, "23").expect("accepted");
    assert_eq!([&typed.changed_row_key, &typed.file_row_key, &typed.screen_row_key], ["23"; 3]);
    // The receipt shows the number as the key of the row, and does not say that anybody asked for it.
    for part in [&typed.asked, &typed.found, &typed.screen_readback, &typed.asked_bytes, &typed.found_bytes] {
        assert!(!part.contains_key("code") && part.contains_key("name"));
    }
    assert_eq!(answer(&input, &parent, &numbered(&after, b"   57", b"00057"), "57").expect("another free one").file_row_key, "57");
    assert_eq!(answer(&input, &parent, &after, "24"), Err("key"), "the runner names another row");
    let mut screen = input.clone();
    let Proof::Add { typed, .. } = &mut screen.draft.proof else { panic!("an add") };
    typed.screen_row_key = "24".into();
    assert_eq!(check(&screen, &parent, &after, None).expect_err("another row on the screen")[0].code, "key");
}

#[test]
fn a_picked_number_that_is_taken_or_strange_is_refused() {
    let (input, parent, after) = replay("sccv");
    let input = without(&input, &["code"]);
    for (stored, index, key) in [
        (b"    7", b"00007", "7"),
        (b"   22", b"00022", "22"),
        (b"00024", b"00024", "00024"),
        (b"24   ", b"00024", "24"),
        (b"*****", b"*****", "*****"),
    ] {
        assert_eq!(answer(&input, &parent, &numbered(&after, stored, index), key), Err("key"), "{key:?}");
    }
    // The number must also fit the box that the program shows it in.
    let mut small = input.clone();
    small.map.boxes.iter_mut().find(|b| b.key == "code").expect("box").max_bytes = 1;
    assert_eq!(answer(&small, &parent, &after, "23"), Err("rule"));
}

#[test]
fn only_the_number_may_be_missing() {
    let (input, parent, after) = replay("sccv");
    let keys: Vec<String> = input.map.boxes.iter().map(|b| b.key.clone()).filter(|k| k != "code").collect();
    assert!(keys.len() > 5, "{keys:?}");
    for key in &keys {
        assert_eq!(answer(&without(&input, &["code", key]), &parent, &after, "23"), Err("field"), "{key}");
        assert_eq!(answer(&without(&input, &[key]), &parent, &after, "23"), Err("field"), "{key}");
    }
}

#[test]
fn a_number_that_was_asked_for_must_be_the_one_in_the_file() {
    let (input, parent, after) = replay("sccv");
    assert!(answer(&input, &parent, &after, "23").expect("as before").asked.contains_key("code"));
    assert_eq!(answer(&input, &parent, &numbered(&after, b"   57", b"00057"), "57"), Err("found"));
}

/// A name is a key in words, and only the person knows it. The number on the label of an item is stored as words too.
#[test]
fn a_key_in_words_is_always_asked_for() {
    for (id, key) in [("alankar", "name"), ("dhpos", "stock")] {
        let (input, parent, after) = replay(id);
        let Proof::Add { typed, .. } = &input.draft.proof else { panic!("an add") };
        let row = typed.file_row_key.clone();
        assert!(answer(&input, &parent, &after, &row).is_ok(), "{id}");
        assert_eq!(answer(&without(&input, &[key]), &parent, &after, &row), Err("field"), "{id}");
    }
}

#[test]
fn a_map_without_a_box_for_the_key_is_as_before() {
    let (input, parent, after) = replay("sccv");
    let mut input = without(&input, &["code"]);
    input.map.boxes.retain(|b| b.key != "code");
    assert!(answer(&input, &parent, &after, "23").is_ok());
    assert_eq!(answer(&input, &parent, &numbered(&after, b"   22", b"00022"), "22"), Err("key"));
    assert_eq!(answer(&without(&input, &["name"]), &parent, &after, "23"), Err("field"));
    let (input, parent, after) = replay("camera3");
    assert!(answer(&input, &parent, &after, "23").is_ok());
}
