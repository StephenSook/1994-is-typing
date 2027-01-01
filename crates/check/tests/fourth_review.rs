//! The inputs of the fourth review and of the attack after it, one test for each finding. On the checker of that review every
//! one of them failed, but for the parts that say so.
mod saves;

use check::{Answer, Input, Reason};
use contract::{BookSource, SideChange, SideKind};
use saves::foxpro::index_again;
use saves::{ask, job_on_the_book, replay, undo_of};
use serde_json::{Value, json};

type Said = Result<(), &'static str>;

fn code(said: Result<Answer, Vec<Reason>>) -> Said {
    said.map(drop).map_err(|e| e[0].code)
}

fn file<'a>(book: &'a mut BookSource, name: &str) -> &'a mut Vec<u8> {
    book.files.get_mut(name).expect("file")
}

const TOTALS: &str = "KEYSHOP.POS";
const SIGN: &str = "POLE.DAT";
const SLIP: &str = "WLSDFKJN.DRY";
const ITEMS: &str = "KEYSHOP.TBL";

/// The real save in a shop with another name. The program writes the last 20 letters to the right over the second line of the sign.
fn shop(name: &str) -> (Input, BookSource, BookSource) {
    let (i, mut before, mut after) = replay("dhpos");
    for book in [&mut before, &mut after] {
        file(book, TOTALS)[26..52].copy_from_slice(format!("{name:<26}").as_bytes());
    }
    file(&mut after, SIGN)[20..40].copy_from_slice(&format!("{name:>20}").as_bytes()[name.len().saturating_sub(20)..]);
    (i, before, after)
}

#[test]
fn a_shop_with_another_name_can_save() {
    for name in ["SAMPLE SHOP", "MARIAS SHOP", "A", "TWENTY LETTERS SHOP1", "A NAME THAT IS TOO LONG"] {
        let (i, before, good) = shop(name);
        assert_eq!(code(ask(&i, &before, &good, None)), Ok(()), "{name}");
        // These were refused before as well. Another name on the sign, or a new one in the totals, is no work of this job.
        let mut other = good.clone();
        file(&mut other, SIGN)[39] ^= 1;
        assert_eq!(code(ask(&i, &before, &other, None)), Err("side"), "{name}: the sign");
        let mut other = good.clone();
        file(&mut other, TOTALS)[26] ^= 1;
        assert_eq!(code(ask(&i, &before, &other, None)), Err("side"), "{name}: the totals");
    }
    // The setup program keeps no space in front of a name.
    for name in ["", " SAMPLE SHOP", " A NAME THAT IS TOO LONG"] {
        let (i, before, after) = shop(name);
        assert_eq!(code(ask(&i, &before, &after, None)), Err("side"), "{name:?}");
    }
}

/// Only a 9 of our own list stands for any digit. One in the name of the shop is a 9.
#[test]
fn a_digit_in_the_name_of_the_shop_is_that_digit() {
    let (i, before, good) = shop("SHOP 9");
    assert_eq!(code(ask(&i, &before, &good, None)), Ok(()));
    let mut other = good.clone();
    file(&mut other, SIGN)[39] = b'0';
    assert_eq!(code(ask(&i, &before, &other, None)), Err("side"));
}

/// The sign showed one name and the totals say another one. Nobody can say which of the two is right.
#[test]
fn a_book_with_two_names_of_the_shop_is_not_judged() {
    let (i, mut before, after) = replay("dhpos");
    file(&mut before, SIGN)[..40].copy_from_slice(b"WELCOME TO                   MARIAS SHOP");
    assert_eq!(code(ask(&i, &before, &after, None)), Err("side"));
    file(&mut before, SIGN)[29..40].copy_from_slice(b"SAMPLE SHOP");
    assert_eq!(code(ask(&i, &before, &after, None)), Ok(()));
}

#[test]
fn the_day_on_the_slip_has_two_two_and_four_digits() {
    let (i, before, mut after) = replay("dhpos");
    let mut v = serde_json::to_value(&i).expect("input");
    v["machineDays"] = json!({"start": "20260112", "end": "20260112"});
    let i: Input = serde_json::from_value(v).expect("input");
    for (day, said) in [("01-12-2026", Ok(())), ("1-2-202601", Err("side")), ("01-1-22026", Err("side"))] {
        file(&mut after, SLIP)[1854..1864].copy_from_slice(day.as_bytes());
        assert_eq!(code(ask(&i, &before, &after, None)), said, "{day}");
    }
}

/// Another empty place still holds the words of an item that somebody took out long ago. The undo may not write them here.
#[test]
fn an_undo_leaves_no_old_words_in_the_place() {
    let (i, mut before, mut after) = replay("dhpos");
    for book in [&mut before, &mut after] {
        file(book, ITEMS)[1999 * 120..][..12].copy_from_slice(b"OLD WORDS 12");
    }
    let undo = undo_of(&again(&i, &before, &after), &before, &after);
    let said = |undone: &BookSource| code(ask(&undo, &after, undone, Some(&after.files)));
    assert_eq!(said(&before), Ok(()));
    let mut old = before.clone();
    file(&mut old, ITEMS).copy_within(1999 * 120..2000 * 120, 977 * 120);
    assert_eq!(said(&old), Err("rows"));
}

/// The same add about other books.
fn again(i: &Input, before: &BookSource, after: &BookSource) -> Input {
    let mut i = i.clone();
    i.parent_sha = check::book_sha(&before.files);
    i.draft = ask(&i, before, after, None).expect("the add").receipt;
    i
}

/// A table with a column of eight letters and a column for a text, which stands in the file beside it.
fn notes(rows: &[(u8, &str, &str)]) -> Vec<u8> {
    let mut d = vec![0x83, 126, 12, 31, rows.len() as u8, 0, 0, 0, 97, 0, 19, 0];
    d.resize(32, 0);
    for (name, kind, len) in [(b"NAME", b'C', 8), (b"TEXT", b'M', 10)] {
        let mut column = [0; 32];
        column[..4].copy_from_slice(name);
        (column[11], column[16]) = (kind, len);
        d.extend(column);
    }
    d.push(13);
    for (mark, name, block) in rows {
        d.push(*mark);
        d.extend(format!("{name:<8}{block:>10}").bytes());
    }
    d.push(26);
    d
}

/// What the answer says about deleted rows. A job from a phone is refused.
#[test]
fn a_deleted_row_that_comes_or_changes_is_named() {
    let (i, mut before, mut after) = replay("sccv");
    let text = |words: &[u8; 4]| {
        let mut d = vec![0; 1024];
        d[0] = 2;
        d[512..516].copy_from_slice(words);
        d[516..518].fill(26);
        d
    };
    let old = [(b' ', "ANNA", "1"), (b'*', "BERT", "1")];
    for book in [&mut before, &mut after] {
        book.files.insert("NOTES.DBF".into(), notes(&old));
        book.files.insert("NOTES.DBT".into(), text(b"WORD"));
    }
    let mut add = i.clone();
    add.map.side_changes.push(SideChange { file: "NOTES.DBT".into(), kind: SideKind::Memo, column: None, note: "texts".into() });
    saves::as_another(&mut add, &[&before, &after]);
    let key = serde_json::to_value(&i.draft).expect("draft")["fileRowKey"].as_str().expect("key").to_owned();
    let named = |kind: &str, after: &BookSource, keys: &[&str]| -> Result<Value, &'static str> {
        let mut keys = vec![key.as_str()].into_iter().chain(keys.iter().copied()).collect::<Vec<_>>();
        keys.dedup();
        let said = ask(&job_on_the_book(kind, &add, &before, after, &keys), &before, after, None);
        said.map(|a| serde_json::to_value(a).expect("answer")["deletedPlaces"].take()).map_err(|e| e[0].code)
    };
    let with = |rows: &[(u8, &str, &str)]| {
        let mut book = after.clone();
        *file(&mut book, "NOTES.DBF") = notes(rows);
        book
    };
    let more = with(&[old[0], old[1], (b'*', "CARL", "")]);
    assert_eq!(code(ask(&add, &before, &more, None)), Err("side"), "from a phone");
    for kind in ["desk", "import"] {
        assert_eq!(named(kind, &after, &[]), Ok(Value::Null), "{kind}: nothing to name");
        assert_eq!(named(kind, &more, &[]), Ok(json!([{"file": "NOTES.DBF", "rowNumber": 3}])), "{kind}: one more");
        // Deleted in this visit: the list of rows names it, so it is not named twice.
        assert_eq!(named(kind, &with(&[(b'*', "ANNA", "1"), old[1]]), &["1"]), Ok(Value::Null), "{kind}: a row goes");
        let other = with(&[(b'*', "DORA", "1"), old[1]]);
        assert_eq!(named(kind, &other, &["1"]), Ok(json!([{"file": "NOTES.DBF", "rowNumber": 1}])), "{kind}: it goes with other words");
    }
    // Only the deleted row leads to this text now.
    *file(&mut before, "NOTES.DBF") = notes(&[(b' ', "ANNA", ""), old[1]]);
    let mut after = before.clone();
    *file(&mut after, "NOTES.DBT") = text(b"LINE");
    let said = ask(&job_on_the_book("desk", &add, &before, &after, &[]), &before, &after, None).expect("a visit");
    let said = serde_json::to_value(said).expect("answer")["deletedPlaces"].take();
    assert_eq!(said, json!([{"file": "NOTES.DBF", "rowNumber": 2}]), "its text changed");
}

/// Invented: the form of Camera 3 shows the number in a box, and the request leaves it out. The program gives it then.
#[test]
fn a_number_that_nobody_typed_is_above_all_others() {
    let said = |number: &str| {
        let (i, mut before, mut after) = replay("camera3");
        let at = before.files["SOCIOS.DBF"].len();
        file(&mut after, "SOCIOS.DBF")[at..at + 5].copy_from_slice(format!("{number:>5}").as_bytes());
        for book in [&mut before, &mut after] {
            file(book, "SOCIOS.DBF")[at - 1 - 11 * 300] = b'*';
            index_again(book);
        }
        let mut v = serde_json::to_value(i).expect("input");
        for key in ["changedRowKey", "fileRowKey", "screenRowKey"] {
            v["draft"][key] = json!(number);
        }
        (v["draft"]["rowsBefore"], v["draft"]["rowsAfter"]) = (json!(21), json!(22));
        v["map"]["boxes"].as_array_mut().expect("boxes").push(json!({
            "key": "number", "screen": "main", "at": [5, 12, 5], "column": "NUME_SOCIO", "required": true, "maxBytes": 5,
            "letters": "as_typed", "readBack": "trimmed", "number": {"decimal": ".", "places": 0, "stored": "dbf-N"}
        }));
        code(ask(&serde_json::from_value(v).expect("input"), &before, &after, None))
    };
    assert_eq!((said("23"), said("12")), (Ok(()), Err("key")));
}
