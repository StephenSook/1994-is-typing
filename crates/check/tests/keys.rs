//! One record, one key. A number can be written in many ways, and all of them are the same customer.
mod saves;

use check::{Input, book_sha, check};
use contract::{BookSource, Proof};
use saves::{edited, replay};

/// A runner that believes what the file says: its hash, its list of files and its three keys all follow the file.
#[track_caller]
fn answer(input: &Input, before: &BookSource, after: &BookSource, key: &str) -> Result<(), &'static str> {
    let mut i = input.clone();
    i.parent_sha = book_sha(&before.files);
    i.draft.sha = book_sha(&after.files);
    i.draft.other_files_changed = after
        .files
        .iter()
        .filter(|(name, bytes)| **name != i.map.file && before.files.get(*name) != Some(bytes))
        .map(|(name, _)| name.clone())
        .collect();
    if let Proof::Add { typed, .. } | Proof::Edit { typed, .. } = &mut i.draft.proof {
        for k in [&mut typed.changed_row_key, &mut typed.file_row_key, &mut typed.screen_row_key] {
            *k = key.to_owned();
        }
    }
    check(&i, before, after, None).map(drop).map_err(|e| e[0].code)
}

const SOCIOS: &str = "SOCIOS.DBF";

/// The new member of camera3. No box shows the number, so only the key itself can tell.
fn member(number: &[u8; 5]) -> (Input, BookSource, BookSource) {
    let (input, parent, mut after) = replay("camera3");
    let at = parent.files[SOCIOS].len(); // the old end mark is the delete mark of the new row
    after.files.get_mut(SOCIOS).expect("members")[at..at + 5].copy_from_slice(number);
    (input, parent, after)
}

#[test]
fn a_number_written_in_another_way_is_not_a_new_customer() {
    let (input, parent, after) = member(b"   23");
    assert_eq!(answer(&input, &parent, &after, "23"), Ok(()));
    for number in [b"00022", b"  022", b"22   ", b" 22  ", b"  +22", b" 22.0", b"  22.", b"   22"] {
        let (input, parent, after) = member(number);
        let key = String::from_utf8_lossy(number).trim().to_owned();
        assert_eq!(answer(&input, &parent, &after, &key), Err("key"), "{key:?}");
    }
}

#[test]
fn a_new_number_must_be_written_as_the_program_writes_it() {
    for number in [b"00024", b"24   ", b"  +24", b" 24.0", b"   -0", b"   00", b"  1e3", b"   .5", b"*****", b"     "] {
        let (input, parent, after) = member(number);
        let key = String::from_utf8_lossy(number).trim().to_owned();
        assert_eq!(answer(&input, &parent, &after, &key), Err("key"), "{key:?}");
    }
    // Zero is a number like any other.
    let (input, parent, after) = member(b"    0");
    assert_eq!(answer(&input, &parent, &after, "0"), Ok(()));
}

/// The case of the review: the runner and the file agree on 023, and 23 is there already.
#[test]
fn the_same_number_with_a_zero_in_front_is_refused() {
    let (input, parent, after) = member(b"  022");
    assert_eq!(answer(&input, &parent, &after, "022"), Err("key"));
    assert_eq!(answer(&input, &parent, &after, "22"), Err("key"));
}

#[test]
fn two_old_rows_with_one_number_stop_the_book() {
    let (input, mut parent, mut after) = replay("camera3");
    let last = parent.files[SOCIOS].len() - 1 - 300;
    for book in [&mut parent, &mut after] {
        book.files.get_mut(SOCIOS).expect("members")[last + 1..last + 6].copy_from_slice(b"00021");
    }
    assert_eq!(answer(&input, &parent, &after, "23"), Err("key"));
}

/// Names are keys too. The program looks for them in capitals, and nobody sees a space at the end.
#[test]
fn a_name_that_looks_the_same_is_refused() {
    let (input, parent, after) = replay("alankar");
    let at = parent.files["ADDRESS.TRP"].len() - 1 + 36;
    for name in ["Sample, Anil Mango", "sample, anil mango", " SAMPLE, ANIL MANGO", "SAMPLE, ANIL MANGO\u{a0}"] {
        let mut i = serde_json::to_value(&input).expect("input");
        i["job"]["values"]["name"] = name.into();
        for k in ["asked", "found", "screenReadback"] {
            i["draft"][k]["name"] = name.into();
        }
        let table = text::Table::by_name(&input.map.text.storage.table).expect("table");
        let Some(bytes) = name.chars().map(|c| table.byte(c)).collect::<Option<Vec<u8>>>() else {
            continue;
        };
        for k in ["askedBytes", "foundBytes"] {
            i["draft"][k]["name"] = text::raw_hex(&bytes).into();
        }
        let mut twin = after.clone();
        let cell = &mut twin.files.get_mut("ADDRESS.TRP").expect("people")[at..at + 40];
        cell.fill(b' ');
        cell[..bytes.len()].copy_from_slice(&bytes);
        assert_eq!(answer(&serde_json::from_value(i).expect("input"), &parent, &twin, name), Err("key"), "{name:?}");
    }
}

#[test]
fn an_edit_names_its_row_as_the_file_does() {
    let (input, parent, after) = edited();
    assert_eq!(answer(&input, &parent, &after, "23"), Ok(()));
    for other in ["023", "+23", "23.0", " 23", "23 "] {
        assert_eq!(answer(&input, &parent, &after, other), Err("key"), "{other:?}");
        let mut i = serde_json::to_value(&input).expect("input");
        i["job"]["editsRow"]["key"] = other.into();
        assert_eq!(answer(&serde_json::from_value(i).expect("input"), &parent, &after, "23"), Err("key"), "{other:?}");
    }
    // The number of the edited row moves to the other end of its column. Its text is the same, its bytes are not.
    let mut moved = after.clone();
    let row = 418 + 22 * 178 + 1;
    let cell = &mut moved.files.get_mut("CVBCLIEN.DBF").expect("customers")[row..row + 5];
    assert_eq!(cell, b"   23");
    cell.copy_from_slice(b"23   ");
    assert!(answer(&input, &parent, &moved, "23").is_err());
}

/// The person approves 007 in a number box. The program would write 7, so a file with 007 was not written by it.
#[test]
fn a_number_in_a_box_is_written_as_the_program_writes_it() {
    let (input, parent, after) = replay("sccv");
    let at = parent.files["CVBCLIEN.DBF"].len();
    for (stored, asked) in [(b"01301000", "01301000"), (b"      -0", "-0")] {
        let mut i = serde_json::to_value(&input).expect("input");
        i["map"]["boxes"][4]["mask"].take();
        i["map"]["boxes"][4]["readBack"] = "trimmed".into();
        i["map"]["boxes"][4].as_object_mut().expect("box").remove("mask");
        i["job"]["values"]["postcode"] = asked.into();
        for k in ["asked", "found", "screenReadback"] {
            i["draft"][k]["postcode"] = asked.into();
        }
        for k in ["askedBytes", "foundBytes"] {
            i["draft"][k]["postcode"] = text::raw_hex(asked.as_bytes()).into();
        }
        let mut other = after.clone();
        other.files.get_mut("CVBCLIEN.DBF").expect("customers")[at + 85..at + 93].copy_from_slice(stored);
        assert_eq!(answer(&serde_json::from_value(i).expect("input"), &parent, &other, "23"), Err("found"), "{asked}");
    }
}

/// A visit at the desk changes many rows at once. A number that only looks different there would become two records.
#[test]
fn a_desk_visit_does_not_respell_a_number() {
    let (input, parent, after) = replay("camera3");
    let desk = |number: &[u8; 5], gone: &str, added: &str| {
        let mut after = after.clone();
        let data = after.files.get_mut(SOCIOS).expect("members");
        let last = parent.files[SOCIOS].len() - 1 - 300;
        assert_eq!(&data[last + 1..last + 6], b"   22");
        data[last + 1..last + 6].copy_from_slice(number);
        let mut i = serde_json::to_value(&input).expect("input");
        let job = i["job"].as_object_mut().expect("job");
        job.retain(|k, _| ["id", "deviceId", "shopId", "place", "placeVersion"].contains(&k.as_str()));
        job.insert("kind".into(), "desk".into());
        job.insert("sessionId".into(), "visit".into());
        let keys: Vec<_> = [added, "23", gone].into_iter().filter(|k| !k.is_empty()).collect();
        i["draft"] = serde_json::json!({
            "kind": "desk", "jobId": i["job"]["id"], "place": i["job"]["place"], "parentRev": 0, "ms": 1,
            "sha": book_sha(&after.files), "otherFilesChanged": i["draft"]["otherFilesChanged"], "changedRowKeys": keys
        });
        check(&serde_json::from_value(i).expect("input"), &parent, &after, None).map(drop).map_err(|e| e[0].code)
    };
    assert_eq!(desk(b"   22", "", ""), Ok(()));
    // Another number is another customer. The same number in other clothes is not.
    assert_eq!(desk(b"  122", "22", "122"), Ok(()));
    assert_eq!(desk(b"00022", "22", "00022"), Err("key"));
    assert_eq!(desk(b" 22.0", "22", "22.0"), Err("key"));
}

/// Every table we ship gives one letter to one byte, so two names that read the same are stored the same.
#[test]
fn no_letter_has_two_bytes() {
    for name in text::Table::names() {
        let table = text::Table::by_name(name).expect("table");
        for byte in 0x20..=0xffu8 {
            if let Some(letter) = table.letter(byte) {
                assert_eq!(table.byte(letter), Some(byte), "{name} {letter:?}");
            }
        }
    }
}
