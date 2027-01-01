//! A typed add or edit with one thing wrong in the map, the form or the words of the runner.
#[path = "../../../tests/books/sample.rs"]
#[allow(dead_code)]
mod sample;
mod saves;

use check::{Input, book_sha, check};
use contract::BookSource;
use sample::{DBF, FILES, FIXED, mixed};
use saves::{edit_of, edited, replay};
use serde_json::{Value, json};

type Books = (Value, BookSource, BookSource);

fn value((input, parent, after): (Input, BookSource, BookSource)) -> Books {
    (serde_json::to_value(input).expect("input"), parent, after)
}

fn answer((i, before, after): &Books) -> Result<(), &'static str> {
    let mut i = i.clone();
    i["parentSha"] = book_sha(&before.files).into();
    i["draft"]["sha"] = book_sha(&after.files).into();
    let input: Input = serde_json::from_value(i).expect("input");
    check(&input, before, after, None).map(drop).map_err(|e| e[0].code)
}

/// The good save passes. With each one of the changes it does not.
#[track_caller]
fn each(good: &Books, cases: &[(&str, Value, &str)]) {
    assert_eq!(answer(good), Ok(()));
    for (place, new, why) in cases {
        let mut bad = good.clone();
        *bad.0.pointer_mut(place).expect(place) = new.clone();
        assert_eq!(answer(&bad), Err(*why), "{place} {new}");
    }
}

/// Somebody else changed the record after the phone showed it.
#[test]
fn an_edit_of_a_record_that_changed_since_is_a_conflict() {
    let hash = json!("0".repeat(64));
    each(&value(edited()), &[("/rowVersion", json!(2), "conflict"), ("/job/editsRow/seenHash", hash, "conflict")]);
}

#[test]
fn an_edit_needs_the_form_of_its_map() {
    let good = value(edited());
    each(&good, &[("/fields/2/label", json!(""), "map"), ("/fields/2/box/maxBytes", json!(44), "map")]);
    let mut more = good.clone();
    let mut field = good.0["fields"][2].clone();
    (field["key"], field["box"]["key"]) = (json!("second"), json!("second"));
    more.0["fields"].as_array_mut().expect("fields").push(field);
    assert_eq!(answer(&more), Err("map"));
}

#[test]
fn a_map_that_is_not_certain_is_refused() {
    let good = value(replay("sccv"));
    let side = |column: &str| json!({"file": "CVBCLIEN.DBF", "kind": "counter", "column": column, "note": "sample"});
    each(
        &good,
        &[
            ("/job/formId", json!("other"), "map"),
            ("/job/formVersion", json!(9), "map"),
            ("/map/boxes/3/key", json!("name"), "map"),
            ("/map/boxes/3/column", json!("NOMCLI"), "map"),
            ("/map/boxes/3/column", json!("NOTHING"), "map"),
            ("/map/boxes/3/at", json!([50, 1, 20]), "map"),
            ("/map/boxes/3/at", json!([1, 61, 20]), "map"),
            ("/map/boxes/3/at", json!([1, 70, 20]), "map"),
            ("/map/sideChanges/1", side("CIDCLI"), "map"),
            ("/map/sideChanges/1", side("CODCLI"), "key"),
        ],
    );
    let mut edge = good.clone();
    edge.0["map"]["boxes"][3]["at"] = json!([49, 60, 20]);
    assert_eq!(answer(&edge), Ok(()));
    let mut empty = good.clone();
    (empty.0["map"]["formId"], empty.0["job"]["formId"]) = (json!(""), json!(""));
    // A request without the name of its form is no request of the contract: `Id` in packages/contract/src/index.ts is never empty.
    assert_eq!(answer(&empty), Err("request"));
    empty.0["job"]["formId"] = json!("customer");
    assert_eq!(answer(&empty), Err("map"));
}

#[test]
fn a_box_with_another_rule_does_not_approve_the_value() {
    each(
        &value(replay("sccv")),
        &[
            ("/map/boxes/10/choices", json!(["X"]), "rule"),
            ("/map/boxes/0/number/stored", json!("dbf-F"), "rule"),
            ("/map/text/input/shaped", json!(true), "rule"),
            ("/map/text/screen/order", json!("visual"), "rule"),
            ("/map/text/provenLetters", json!("ABC"), "rule"),
        ],
    );
}

#[test]
fn the_words_of_the_runner_are_checked_one_by_one() {
    let good = value(replay("sccv"));
    each(
        &good,
        &[
            ("/draft/changedRowKey", json!("22"), "key"),
            ("/draft/fileRowKey", json!("22"), "key"),
            ("/draft/screenRowKey", json!("22"), "key"),
            ("/draft/asked/name", json!("X"), "asked"),
            ("/draft/reopenedSame", json!(false), "screen"),
            ("/draft/screenReadback", json!({}), "screen"),
            ("/draft/screenReadback/name", json!("X"), "screen"),
            ("/draft/notSeenOnScreen", json!(["nothing"]), "screen"),
            ("/draft/askedBytes/name", json!("58"), "bytes"),
        ],
    );
    // The old screen hides a letter, the runner says so, and the file holds it.
    let mut hidden = good.clone();
    hidden.0["draft"]["notSeenOnScreen"] = json!(["name"]);
    // Then it has no value for it, not even the right one: docs/plan/CONTRACT.md, "What was asked, shown and found".
    assert_eq!(answer(&hidden), Err("screen"));
    hidden.0["draft"]["screenReadback"]["name"] = json!("X");
    assert_eq!(answer(&hidden), Err("screen"));
    hidden.0["draft"]["screenReadback"].as_object_mut().expect("boxes").remove("name");
    assert_eq!(answer(&hidden), Ok(()));
}

/// Each column has its own rule. That the program counts films says nothing about the credit.
#[test]
fn the_rule_of_one_counter_is_not_for_another_column() {
    let mut save = value(replay("camera3"));
    assert_eq!(answer(&save), Ok(()));
    let rules = save.0["map"]["sideChanges"].as_array_mut().expect("rules");
    rules.retain(|r| r["column"] != "FICHA_CRED");
    assert_eq!(answer(&save), Err("field"));
}

/// The sample book with a third row, and with one memo in two places. Row 23 or row 1 gets the asked name.
fn with_memo(key: &str, old: &str, new: &str) -> Books {
    let (mut i, ..) = value(edited());
    let mut parent = mixed();
    parent.files.get_mut("SAMPLE.DBT").expect("memo").resize(1024, 0);
    parent.files.get_mut("SAMPLE.DBT").expect("memo").extend(b"sample\x1a");
    parent.files.get_mut("SAMPLE.DBT").expect("memo")[0] = 3;
    let table = parent.files.get_mut(DBF).expect("table");
    table[4] = 3;
    table.splice(150..150, *b"   5sample         1");
    table[189] = b'1';
    let mut after = parent.clone();
    after.files.get_mut(DBF).expect("table")[174..174 + new.len()].copy_from_slice(new.as_bytes());
    let name = |b: &mut Value| {
        b.as_object_mut().expect("box").extend(
            json!({"key": "name", "column": "NAME", "letters": "as_typed", "at": [1, 1, 6], "maxBytes": 6})
                .as_object()
                .expect("rules")
                .clone(),
        );
    };
    i["map"]["text"]["provenLetters"] = json!("Samples");
    i["fields"] = json!([i["fields"][1]]);
    i["map"]["boxes"] = json!([i["map"]["boxes"][1]]);
    i["fields"][0]["key"] = json!("name");
    name(&mut i["fields"][0]["box"]);
    name(&mut i["map"]["boxes"][0]);
    (i["map"]["file"], i["map"]["keyColumn"], i["draft"]["file"]) = (json!(DBF), json!("ID"), json!(DBF));
    i["map"]["sideChanges"] = json!([{"file": DBF, "kind": "memo", "column": "NOTE", "note": "sample"}]);
    i["map"]["programId"] = json!("sample");
    i["files"] = serde_json::from_str(FILES).expect("list");
    i["job"]["values"] = json!({ "name": new });
    i["job"]["editsRow"]["key"] = json!(key);
    i["job"]["editsRow"]["seenHash"] = json!(check::seen_hash(&[("name".to_owned(), old.to_owned())].into()));
    for k in ["changedRowKey", "fileRowKey", "screenRowKey"] {
        i["draft"][k] = json!(key);
    }
    for k in ["asked", "found", "screenReadback"] {
        i["draft"][k] = json!({ "name": new });
    }
    for k in ["askedBytes", "foundBytes"] {
        i["draft"][k] = json!({ "name": text::raw_hex(new.as_bytes()) });
    }
    (i["draft"]["rowsBefore"], i["draft"]["rowsAfter"]) = (json!(4), json!(4));
    (i, parent, after)
}

/// The memo of the row points at another place with the same words. Nobody asked for that.
#[test]
fn an_edit_moves_the_memo_of_its_row_only_when_the_map_says_so() {
    let mut save = with_memo("23", "sample", "Sample");
    assert_eq!(answer(&save), Ok(()));
    save.2.files.get_mut(DBF).expect("table")[189] = b'2';
    assert_eq!(answer(&save), Ok(()), "the same text at another place, and the map names the column");
    save.2.files.get_mut("SAMPLE.DBT").expect("memo")[1024] = b'S';
    assert_ne!(answer(&save), Ok(()), "another text there");
    save.2.files.get_mut("SAMPLE.DBT").expect("memo")[1024] = b's';
    save.0["map"]["sideChanges"] = json!([]);
    assert_ne!(answer(&save), Ok(()), "the map does not name the column");
}

/// The same as in deleted_texts.rs, in the table of the form itself.
#[test]
fn an_edit_leaves_the_text_of_a_deleted_row_of_its_table_alone() {
    let mut save = with_memo("23", "sample", "Sample");
    for book in [&mut save.1, &mut save.2] {
        let table = book.files.get_mut(DBF).expect("table");
        table[4] += 1;
        table.splice(150..150, *b"*  7gone           3");
        let memo = book.files.get_mut("SAMPLE.DBT").expect("memo");
        memo.resize(1536, 0);
        memo.extend(b"OLD WORDS\x1a");
        memo[0] = 4;
    }
    save.0["map"]["sideChanges"].as_array_mut().expect("rules").push(json!({"file": "SAMPLE.DBT", "kind": "memo", "note": "texts"}));
    assert_eq!(answer(&save), Ok(()));
    save.0["draft"]["otherFilesChanged"] = json!(["SAMPLE.DBT"]);
    for n in 0..9 {
        let mut bad = save.clone();
        bad.2.files.get_mut("SAMPLE.DBT").expect("memo")[1536 + n] ^= 1;
        assert_eq!(answer(&bad), Err("rows"), "{n}");
    }
}

/// The job writes into this table, and the memo of an old row in it stands there as FoxPro or dBASE IV keep it. Nothing of it
/// changed, and still nobody can say so.
#[test]
fn an_edit_beside_a_text_of_another_form_is_refused_in_plain_words() {
    for block in [&b"\0\0\0\x01\0\0\0\x02OK\x1a"[..], b"\xff\xff\x08\0\x0a\0\0\0OK\x1a"] {
        let mut save = with_memo("23", "sample", "Sample");
        for book in [&mut save.1, &mut save.2] {
            book.files.get_mut("SAMPLE.DBT").expect("memo")[512..512 + block.len()].copy_from_slice(block);
        }
        for (book, sha) in [(&save.1, "/parentSha"), (&save.2, "/draft/sha")] {
            *save.0.pointer_mut(sha).expect("sha") = book_sha(&book.files).into();
        }
        let input: Input = serde_json::from_value(save.0.clone()).expect("input");
        let why = check(&input, &save.1, &save.2, None).expect_err("another form").remove(0);
        let words = "cannot say: a long text stands here in another form than the table says, so nobody can see if a word of it changed";
        assert_eq!((why.code, why.about.as_str(), why.why.as_str()), ("file", "SAMPLE.DBT", words));
    }
}

/// The program wrote the edit into the row with this key in another table.
#[test]
fn an_edit_in_another_table_is_not_the_edit() {
    let mut save = with_memo("1", "sample", "sample");
    save.2 = save.1.clone();
    save.2.files.get_mut(FIXED).expect("other table")[5] = b'S';
    save.0["draft"]["otherFilesChanged"] = json!([FIXED]);
    assert_eq!(answer(&save), Err("rows"));
}

/// No real save shows an edit that moves a count or a mark of the program. What is no count at all is refused before that.
#[test]
fn an_edit_moves_no_counter() {
    let films = edit_of("camera3", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9");
    let mark = edit_of("alankar", "address", "7 Example Road", "9 Example Road");
    for (books, back, good, bad) in [(films, 1 + 300 - 286, "  1", ["07 ", "1  ", " 1 "].as_slice()), (mark, 1 + 1, "T", &["X"])] {
        let mut save = value(books);
        assert_eq!(answer(&save), Ok(()));
        for (cell, expected) in [(good, Err("counter"))].into_iter().chain(bad.iter().map(|b| (*b, Err("field")))) {
            let file = save.0["map"]["file"].as_str().expect("file").to_owned();
            let data = save.2.files.get_mut(&file).expect("table");
            let at = data.len() - back;
            data[at..at + cell.len()].copy_from_slice(cell.as_bytes());
            assert_eq!(answer(&save), expected, "{file} {cell:?}");
        }
    }
}

/// The type of a column in the file and the rule of its box must agree, also when the letters look right.
#[test]
fn a_box_reads_only_the_type_it_was_made_for() {
    // The type or the decimal places of a column, by its place in the field list, in both books.
    let column = |id: &str, field: usize, byte: usize, new: u8| {
        let (mut input, mut parent, mut after) = replay(id);
        let file = input.map.file.clone();
        for book in [&mut parent, &mut after] {
            book.files.get_mut(&file).expect("table")[32 + 32 * field + byte] = new;
        }
        saves::as_another(&mut input, &[&parent, &after]);
        value((input, parent, after))
    };
    let birthday = 8;
    assert_eq!(column("sccv", birthday, 11, b'D').1.files, replay("sccv").1.files, "the birthday is a date");
    assert_eq!(answer(&column("sccv", birthday, 11, b'C')), Err("rule"));
    let opening = 3;
    let mut float = column("fluxo-1", opening, 11, b'F');
    assert_eq!(answer(&float), Err("rule"));
    float.0["map"]["boxes"][opening]["number"]["stored"] = json!("dbf-F");
    assert_eq!(answer(&float), Ok(()));
    assert_eq!(answer(&column("fluxo-1", opening, 17, 1)), Err("rule"));
    let mut both = value(replay("fluxo-1"));
    both.0["map"]["boxes"][5]["number"] = json!({"stored": "dbf-N", "decimal": ".", "places": 0});
    assert_eq!(answer(&both), Err("rule"));
}
