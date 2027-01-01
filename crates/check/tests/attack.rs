//! What the second reviewer found by running hostile and ordinary books through the checker: real postcodes, two people with one
//! name, and numbers that the program would not give.
mod saves;

use check::{Input, records};
use contract::BookSource;
use saves::{ask, edit_of, foxpro::index_again, job_on_the_book, replay, undo_of};
use serde_json::json;

const PEOPLE: &str = "ADDRESS.TRP";
const SOCIOS: &str = "SOCIOS.DBF";

fn file<'a>(book: &'a mut BookSource, name: &str) -> &'a mut Vec<u8> {
    book.files.get_mut(name).expect("file")
}

fn said(i: &Input, before: &BookSource, after: &BookSource, target: Option<&check::Files>) -> Result<(), String> {
    ask(i, before, after, target).map(drop).map_err(|e| e[0].code.to_owned())
}

/// The real save of S.C.C.V. with this postcode in the file, and this one approved on the phone.
fn postcode(asked: &str, stored: &str) -> Result<(), String> {
    let (i, before, mut after) = replay("sccv");
    let at = before.files["CVBCLIEN.DBF"].len() + 85;
    file(&mut after, "CVBCLIEN.DBF")[at..at + 8].copy_from_slice(format!("{stored:>8}").as_bytes());
    let mut i = serde_json::to_value(i).expect("input");
    i["job"]["values"]["postcode"] = asked.into();
    // A map that gives the box one place too many: the mask alone has to refuse nine digits.
    for b in i["map"]["boxes"].as_array_mut().expect("boxes").iter_mut().filter(|b| b["key"] == "postcode" && asked.len() == 9) {
        b["maxBytes"] = 9.into();
    }
    for part in ["asked", "found", "screenReadback"] {
        i["draft"][part]["postcode"] = asked.into();
    }
    for part in ["askedBytes", "foundBytes"] {
        i["draft"][part]["postcode"] = text::raw_hex(asked.as_bytes()).into();
    }
    said(&serde_json::from_value(i).expect("input"), &before, &after, None)
}

/// 01310-100 is a street in São Paulo. The column holds a number, so the zero is not there, and the phone sends 1310100.
#[test]
fn a_postcode_that_begins_with_zero_is_saved() {
    for good in ["1310100", "4001000", "8490999", "13010000", "99999999"] {
        assert_eq!(postcode(good, good), Ok(()), "{good}");
    }
    for (asked, stored) in [("13010000", "1310100"), ("13010000", "1301000"), ("1310100", "13010000"), ("1310100", "1310200")] {
        assert_eq!(postcode(asked, stored), Err("found".into()), "{asked} {stored}");
    }
    for bad in ["131010A", "-310100", "131.100", "1310 00", "113101000"] {
        assert_eq!(postcode(bad, &bad[..bad.len().min(8)]), Err("rule".into()), "{bad}");
    }
}

/// The other boxes with a mask or with zeros in front: they keep what was typed, or they are numbers without a mask.
#[test]
fn every_box_says_how_it_keeps_a_zero() {
    let mut found = Vec::new();
    for id in ["sccv", "alankar", "camera3", "dhpos", "fluxo-1"] {
        let map = replay(id).0.map;
        found.extend(map.boxes.iter().filter(|b| b.number.is_some() && b.mask.is_some()).map(|b| format!("{id} {}", b.key)));
    }
    assert_eq!(found, ["sccv postcode"]);
}

const ROW: usize = 450;

/// The name of the person at this place of the book of Alankar, counted from 0.
fn name(book: &BookSource, place: usize) -> Vec<u8> {
    let data = &book.files[PEOPLE];
    let width = usize::from(u16::from_le_bytes([data[10], data[11]]));
    data[ROW + place * width + 36..][..40].to_vec()
}

fn with(book: &BookSource, place: usize, at: usize, words: &[u8]) -> BookSource {
    let mut book = book.clone();
    let data = file(&mut book, PEOPLE);
    let width = usize::from(u16::from_le_bytes([data[10], data[11]]));
    data[ROW + place * width + at..][..words.len()].copy_from_slice(words);
    index_again(&mut book);
    book
}

fn words(name: &[u8]) -> String {
    String::from_utf8_lossy(name).trim().to_owned()
}

/// The second and the third person have one name.
fn pair(book: &BookSource) -> BookSource {
    with(book, 2, 36, &name(book, 1))
}

#[test]
fn two_people_with_one_name_do_not_stop_the_others() {
    let (add, before, after) = replay("alankar");
    let (two, two_after) = (pair(&before), pair(&after));
    assert_eq!(said(&add, &two, &two_after, None), Ok(()));
    let (edit, one, other) = edit_of("alankar", "address", "7 Example Road", "9 Example Road");
    assert_eq!(said(&edit, &pair(&one), &pair(&other), None), Ok(()));
    assert_eq!(said(&undo_of(&add, &before, &after), &two_after, &two, Some(&two_after.files)), Ok(()));
    let all = records(&two, &add.map, &add.files).expect("records");
    assert_eq!(all.iter().filter(|r| r.key == words(&name(&two, 1))).count(), 2);
    // A change of one of the two during a job of somebody else is a change of another record.
    for place in [1, 2] {
        assert!(said(&add, &two, &with(&two_after, place, 80, b"X"), None).is_err(), "{place}");
    }
}

/// Nobody can say which of the two a phone means.
#[test]
fn a_phone_job_about_one_of_the_two_cannot_be_judged() {
    let (add, before, after) = replay("alankar");
    let last = (after.files[PEOPLE].len() - ROW) / (after.files[PEOPLE].len() - before.files[PEOPLE].len()) - 1;
    let new = name(&after, last);
    // The add itself, when the name is there already.
    assert_eq!(said(&add, &with(&before, 1, 36, &new), &with(&after, 1, 36, &new), None), Err("key".into()));
    let (edit, one, other) = edit_of("alankar", "address", "7 Example Road", "9 Example Road");
    assert_eq!(said(&edit, &with(&one, 1, 36, &new), &with(&other, 1, 36, &new), None), Err("key".into()));
    let (left, gone) = (with(&after, 1, 36, &new), with(&before, 1, 36, &new));
    assert_eq!(said(&undo_of(&add, &before, &after), &left, &gone, Some(&left.files)), Err("key".into()));
}

#[test]
fn a_visit_at_the_desk_may_leave_change_or_end_a_pair_but_not_make_one() {
    let (add, before, after) = replay("alankar");
    let desk = |before: &BookSource, after: &BookSource, keys: &[&str]| {
        let job = job_on_the_book("desk", &add, before, after, keys);
        ask(&job, before, after, None).map_err(|e| e[0].code.to_owned())
    };
    let contract::Proof::Add { typed, .. } = &add.draft.proof else { panic!("an add") };
    let (new, twin) = (typed.file_row_key.as_str(), words(&name(&before, 1)));
    let (two, two_after) = (pair(&before), pair(&after));
    desk(&two, &two_after, &[new]).expect("somebody else is new");
    for place in [1, 2] {
        // One of the two gets another word, and the answer has its place.
        let said = desk(&two, &with(&two_after, place, 80, b"X"), &[new, &twin]).expect("another word");
        let [row] = &said.row_changes.changed[..] else { panic!("one row") };
        assert_eq!((row.row_number as usize, row.key == twin), (place + 1, true));
        // One of the two gets a name of its own, and then both can be meant again.
        let apart = with(&two_after, place, 36, format!("{:<40}", "SAMPLE, ZED").as_bytes());
        let said = desk(&two, &apart, &[new, "SAMPLE, ZED", &twin]).expect("another name");
        assert_eq!(said.row_changes.deleted.iter().map(|r| r.row_number as usize).collect::<Vec<_>>(), [place + 1]);
        let gone = with(&two_after, place, 0, b"*");
        desk(&two, &gone, &[new, &twin]).expect("one is deleted");
    }
    assert_eq!(desk(&before, &two_after, &[new, &twin]).map(drop), Err("key".into()), "a new pair");
}

/// Two people with the same words in every box: one of them can go, and the answer says so once.
#[test]
fn one_of_two_equal_records_is_not_lost_without_a_word() {
    let (add, before, _) = replay("alankar");
    let data = &before.files[PEOPLE];
    let width = usize::from(u16::from_le_bytes([data[10], data[11]]));
    let same = with(&before, 2, 0, &data[ROW + width..ROW + 2 * width]);
    let gone = with(&same, 1, 0, b"*");
    let twin = words(&name(&before, 1));
    let job = job_on_the_book("desk", &add, &same, &gone, &[&twin]);
    let changes = ask(&job, &same, &gone, None).expect("a visit").row_changes;
    assert_eq!((changes.added.len(), changes.deleted.len()), (0, 1));
}

/// Nobody types the number of a member. In every real save Camera 3 gave the next one after the highest.
#[test]
fn a_new_member_has_a_number_above_all_others() {
    let number = |number: &str, one_is_gone: bool| {
        let (i, mut before, mut after) = replay("camera3");
        let at = before.files[SOCIOS].len();
        file(&mut after, SOCIOS)[at..at + 5].copy_from_slice(format!("{number:>5}").as_bytes());
        for book in [&mut before, &mut after] {
            if one_is_gone {
                file(book, SOCIOS)[at - 1 - 11 * 300] = b'*';
            }
            index_again(book);
        }
        let mut i = serde_json::to_value(i).expect("input");
        for key in ["changedRowKey", "fileRowKey", "screenRowKey"] {
            i["draft"][key] = json!(number);
        }
        if one_is_gone {
            (i["draft"]["rowsBefore"], i["draft"]["rowsAfter"]) = (21.into(), 22.into());
        }
        said(&serde_json::from_value(i).expect("input"), &before, &after, None)
    };
    assert_eq!((number("23", false), number("99999", false)), (Ok(()), Ok(())));
    for bad in ["-5", "0"] {
        assert_eq!(number(bad, false), Err("key".into()), "{bad}");
    }
    // The member 12 was deleted. No real save has shown what the program does then, so only the higher number passes.
    assert_eq!((number("23", true), number("12", true)), (Ok(()), Err("key".into())));
}
