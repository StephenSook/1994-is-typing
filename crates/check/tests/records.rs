//! The rows of an answer in the words of the form. The expected values were written out by hand from the bytes of the files.
#[path = "../../../tests/books/sample.rs"]
mod sample;
mod saves;

use check::{Answer, Input, Record, book_sha, check, records};
use contract::{BookSource, FormMap, Proof, SideKind, Vals};
use saves::{edited, on_the_book, replay};
use serde_json::{Value, json};
use std::collections::BTreeSet;

const TABLE: &str = "CVBCLIEN.DBF";
const FIRST: usize = 418;
const WIDTH: usize = 178;
/// What is wrong with the map, how to make it so, and the name in the answer.
type Wrong<'a> = (&'a str, &'a dyn Fn(&mut FormMap), &'a str);

fn words(pairs: &[(&str, &str)]) -> Vals {
    pairs.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect()
}

fn maria() -> Vals {
    words(&[
        ("address", "RUA DO EXEMPLO, 7"),
        ("birthday", "05/06/62"),
        ("cic", "11122233399099"),
        ("city", "CAMPINAS"),
        ("code", "23"),
        ("group", "N"),
        ("name", "SAMPLE, MARIA MACIEIRA"),
        ("phone", "00195550199"),
        ("postcode", "13010000"),
        ("rg", "1112223990"),
        ("state", "SP"),
    ])
}

/// Row `n` of the customer file, counted from 0, gets these bytes from this place on.
fn write(book: &mut BookSource, n: usize, at: usize, bytes: &[u8]) {
    let from = FIRST + n * WIDTH + at;
    book.files.get_mut(TABLE).expect("customers")[from..from + bytes.len()].copy_from_slice(bytes);
}

#[test]
fn the_22_starting_records_of_sccv() {
    let (input, book, _) = replay("sccv");
    let got = records(&book, &input.map, &input.files).expect("records");
    assert!(got.iter().map(|r| r.key.clone()).eq((1..=22).map(|n| n.to_string())));
    assert!(got.iter().all(|r| r.form_id == "customer" && r.values.len() == 11 && r.unread.is_empty()));
    // In the file the phone has its marks, (0019)555-0100, the postcode is a number, and the birthday is 19550101.
    assert_eq!(
        got[0].values,
        words(&[
            ("address", "RUA DO EXEMPLO, 100"),
            ("birthday", "01/01/55"),
            ("cic", "11122233300000"),
            ("city", "CAMPINAS"),
            ("code", "1"),
            ("group", "N"),
            ("name", "SAMPLE, ANITA ABACATE"),
            ("phone", "00195550100"),
            ("postcode", "13010000"),
            ("rg", "1112223000"),
            ("state", "SP"),
        ])
    );
    assert_eq!(
        got[15].values,
        words(&[
            ("address", "RUA DO EXEMPLO, 115"),
            ("birthday", "16/04/70"),
            ("cic", "11122233315015"),
            ("city", "SALVADOR"),
            ("code", "16"),
            ("group", "N"),
            ("name", "SAMPLE, PLINIO PITOMBA"),
            ("phone", "00195550115"),
            ("postcode", "40010000"),
            ("rg", "1112223155"),
            ("state", "BA"),
        ])
    );
    assert_eq!(
        got[21].values,
        words(&[
            ("address", "RUA DO EXEMPLO, 121"),
            ("birthday", "22/10/76"),
            ("cic", "11122233321021"),
            ("city", "RECIFE"),
            ("code", "22"),
            ("group", "N"),
            ("name", "SAMPLE, VITOR VIDEIRAL"),
            ("phone", "00195550121"),
            ("postcode", "50010000"),
            ("rg", "1112223211"),
            ("state", "PE"),
        ])
    );
    let first = serde_json::to_string(&got).expect("json");
    assert!(first.starts_with(r#"[{"formId":"customer","key":"1","values":{"address":"#) && !first.contains("unread"));
    assert_eq!(first, serde_json::to_string(&records(&book, &input.map, &input.files).expect("again")).expect("json"));
}

/// No starting record of S.C.C.V. has an empty box. The new member of Camera 3 has four, and one box more than that is empty here.
#[test]
fn an_empty_box_is_there_and_says_nothing() {
    let (input, parent, after) = replay("camera3");
    let expected = words(&[
        ("address", "RUA DO EXEMPLO, 7"),
        ("birthday", "05/06/62"),
        ("city", "CAMPINAS"),
        ("cpf", "11122239912"),
        ("district", "CENTRO"),
        ("id", "1099"),
        ("name", "SAMPLE, MARIA MACIEIRA"),
        ("person1", ""),
        ("person2", ""),
        ("person3", ""),
        ("person4", ""),
        ("phone", "5550199"),
        ("postcode", "13010"),
        ("state", "SP"),
    ]);
    let answer = check(&input, &parent, &after, None).expect("add");
    let [row] = &answer.records.added[..] else { panic!("one new row") };
    assert_eq!((row.key.as_str(), &row.values), ("23", &expected));
    // The number of the member has no box. The program filled in two counters, and the day of the last film is empty.
    assert_eq!(row.other, ["FICHA_CRED", "NUME_FITAS", "NUME_SOCIO"]);
    assert_eq!(records(&after, &input.map, &input.files).expect("records")[22].values, expected);
    // Empty boxes of an old customer: the phone, the postcode and the birthday.
    let (input, mut book, _) = replay("sccv");
    for (at, len) in [(96, 15), (86, 8), (141, 8)] {
        write(&mut book, 4, at, &vec![b' '; len]);
    }
    let got = records(&book, &input.map, &input.files).expect("records").remove(4);
    assert_eq!([&got.values["phone"], &got.values["postcode"], &got.values["birthday"]], ["", "", ""]);
    assert!(got.values["name"] == "SAMPLE, ELISA EUCALIPTO" && got.unread.is_empty());
}

fn form_row(key: &str, values: Vals, other: &[&str], unread: &[&str]) -> Record {
    let list = |names: &[&str]| names.iter().map(|n| (*n).to_owned()).collect();
    Record { form_id: Some("customer".into()), file: None, key: key.into(), values, other: list(other), unread: list(unread) }
}

/// Customer 7 of the starting book.
fn gilda() -> Vals {
    words(&[
        ("address", "RUA DO EXEMPLO, 106"),
        ("birthday", "07/07/61"),
        ("cic", "11122233306006"),
        ("city", "CURITIBA"),
        ("code", "7"),
        ("group", "N"),
        ("name", "SAMPLE, GILDA GOIABEIRA"),
        ("phone", "00195550106"),
        ("postcode", "80010000"),
        ("rg", "1112223066"),
        ("state", "PR"),
    ])
}

/// Customer 7 is gone, customer 1 has another name and another day, and customer 23 is new.
fn mixed_visit(after: &BookSource) -> BookSource {
    let mut book = after.clone();
    write(&mut book, 0, 6, b"SAMPLE, ANITA ABACATEIRO");
    write(&mut book, 0, 149, b"20261231");
    write(&mut book, 6, 0, b"*");
    book
}

fn has_the_visit(answer: &Answer) {
    let mut anita = records(&replay("sccv").1, &replay("sccv").0.map, &[]).expect("records").remove(0).values;
    anita.insert("name".into(), "SAMPLE, ANITA ABACATEIRO".into());
    assert_eq!(answer.records.added, [form_row("23", maria(), &["DATCLI"], &[])]);
    assert_eq!(answer.records.changed, [form_row("1", anita, &["DATCLI"], &[])]);
    assert_eq!(answer.records.deleted, [form_row("7", gilda(), &["DATCLI"], &[])]);
}

#[test]
fn every_kind_of_job_has_its_records() {
    let (input, parent, after) = replay("sccv");
    let add = check(&input, &parent, &after, None).expect("add");
    assert_eq!(add.records.added, [form_row("23", maria(), &["DATCLI"], &[])]);
    assert!(add.records.changed.is_empty() && add.records.deleted.is_empty());

    let (input_2, parent_2, after_2) = edited();
    let edit = check(&input_2, &parent_2, &after_2, None).expect("edit");
    let mut moved = maria();
    moved.insert("address".into(), "RUA DO EXEMPLO, 9".into());
    assert_eq!(edit.records.changed, [form_row("23", moved, &[], &[])]);
    assert!(edit.records.added.is_empty() && edit.records.deleted.is_empty());

    // The old program marks a deleted row and leaves its index as it is. The head keeps its count.
    let visit = mixed_visit(&after);
    for kind in ["desk", "import"] {
        has_the_visit(&on_the_book(kind, &input, &parent, &visit, &["23", "1", "7"]).expect(kind));
    }
    // A restore that goes back to the book of the visit.
    has_the_visit(&on_the_book("restore", &input, &parent, &visit, &[]).expect("restore"));
    // And one that goes back from it.
    let back = on_the_book("restore", &input, &visit, &parent, &[]).expect("restore");
    assert_eq!(back.records.deleted, [form_row("23", maria(), &["DATCLI"], &[])]);
    assert_eq!(back.records.added, [form_row("7", gilda(), &["DATCLI"], &[])]);

    let json = serde_json::to_value(&add).expect("json");
    assert_eq!(
        json["records"],
        json!({ "added": [{ "formId": "customer", "key": "23", "values": maria(), "other": ["DATCLI"] }], "changed": [], "deleted": [] })
    );
}

/// The rule of this box says that its two digits mean 1900 to 1999.
#[test]
fn a_birthday_in_another_century_is_not_guessed() {
    let (input, parent, after) = replay("sccv");
    let mut book = after.clone();
    write(&mut book, 1, 141, b"20010203");
    let answer = on_the_book("desk", &input, &parent, &book, &["23", "2"]).expect("a visit is not refused for this");
    let [row] = &answer.records.changed[..] else { panic!("one changed row") };
    assert_eq!((row.key.as_str(), &row.unread[..], row.other.len()), ("2", &["birthday".to_owned()][..], 0));
    assert!(row.values.len() == 10 && !row.values.contains_key("birthday"));
    let json = serde_json::to_value(row).expect("json");
    assert_eq!(json["unread"], json!(["birthday"]));
    let whole = records(&book, &input.map, &input.files).expect("records");
    assert_eq!(whole.iter().filter(|r| !r.unread.is_empty()).map(|r| r.key.as_str()).collect::<Vec<_>>(), ["2"]);
}

/// The check refuses an entry from the phone long before that.
#[test]
fn an_entry_from_the_phone_has_nothing_unread() {
    let (input, parent, after) = replay("sccv");
    let mut book = after.clone();
    write(&mut book, 22, 141, b"20620605");
    let refused = |input: &Input, parent: &BookSource, book: &BookSource| {
        let mut i = input.clone();
        i.parent_sha = book_sha(&parent.files);
        i.draft.sha = book_sha(&book.files);
        check(&i, parent, book, None).expect_err("refused")[0].code
    };
    assert_eq!(refused(&input, &parent, &book), "rule");
    // An edit of the address, while the birthday in that row is one that nobody can show.
    let (input, mut parent, mut after) = edited();
    for book in [&mut parent, &mut after] {
        write(book, 22, 141, b"20620605");
    }
    assert_eq!(refused(&input, &parent, &after), "rule");
}

/// The map of the sample book, with a box for the memo.
fn with_a_memo() -> (FormMap, BookSource) {
    let mut map = serde_json::to_value(replay("sccv").0.map).expect("map");
    map["programId"] = json!("sample");
    map["file"] = json!(sample::DBF);
    map["keyColumn"] = json!("ID");
    map["sideChanges"] = json!([]);
    let mut boxes = [map["boxes"][1].clone(), map["boxes"][1].clone()];
    (boxes[0]["key"], boxes[0]["column"]) = (json!("name"), json!("NAME"));
    (boxes[1]["key"], boxes[1]["column"], boxes[1]["at"][0]) = (json!("note"), json!("NOTE"), json!(20));
    map["boxes"] = json!(boxes);
    (serde_json::from_value(map).expect("map"), sample::mixed())
}

#[test]
fn a_memo_box_shows_the_text() {
    let (map, book) = with_a_memo();
    let got = records(&book, &map, &serde_json::from_str::<Vec<check::BookFile>>(sample::FILES).expect("list")).expect("records");
    assert_eq!(got.iter().map(|r| r.key.as_str()).collect::<Vec<_>>(), ["1", "23"]);
    assert_eq!(got[0].values, words(&[("name", "sample"), ("note", "sample")]));
    assert_eq!(got[1].values, words(&[("name", "sample"), ("note", "")]));
}

#[test]
fn a_row_of_a_second_table_names_its_file() {
    let (mut input, mut parent, mut after) = replay("sccv");
    input.map.side_changes.push(sample::allow(sample::DBF, SideKind::Header));
    input.files = saves::and_more(&mut input.map, sample::FILES);
    let more = sample::mixed();
    for book in [&mut parent, &mut after] {
        book.files.extend(more.files.clone().into_iter().filter(|(name, _)| name != sample::FIXED));
        book.tables.push(more.tables[0].clone());
    }
    let table = after.files.get_mut(sample::DBF).expect("sample");
    table[134..140].copy_from_slice(b"SAMPLE");
    table[150] = b'*';
    let answer = on_the_book("import", &input, &parent, &after, &["23", "1", "23"]).expect("import");
    let row =
        |key: &str, other: &[&str]| Record { form_id: None, file: Some(sample::DBF.into()), ..form_row(key, Vals::new(), other, &[]) };
    assert_eq!(answer.records.changed, [row("1", &["NAME"])]);
    assert_eq!(answer.records.deleted, [row("23", &["ID", "NAME"])]);
    let json: Value = serde_json::to_value(&answer.records.changed[0]).expect("json");
    assert_eq!(json, json!({ "file": sample::DBF, "key": "1", "values": {}, "other": ["NAME"] }));
}

#[test]
fn two_boxes_can_show_one_column() {
    let (mut input, book, _) = replay("sccv");
    let mut twice = input.map.boxes[1].clone();
    (twice.key, twice.at.0) = ("name2".into(), 21);
    input.map.boxes.push(twice);
    let got = records(&book, &input.map, &input.files).expect("records");
    assert!(got.iter().all(|r| r.values["name2"] == r.values["name"] && r.values.len() == 12));
}

#[test]
fn a_map_that_does_not_fit_the_book_is_an_error() {
    let (input, book, _) = replay("sccv");
    let wrong: [Wrong; 6] = [
        ("another column", &|m| m.boxes[1].column = "NOBODY".into(), "name"),
        ("another file", &|m| m.file = "OTHER.DBF".into(), "OTHER.DBF"),
        ("another key", &|m| m.key_column = "NOMCLI".into(), TABLE),
        ("other letters", &|m| m.text.storage.table = "cp437".into(), TABLE),
        ("another version of the letters", &|m| m.text.storage.table_sha = "0".repeat(64), TABLE),
        ("two boxes with one name", &|m| m.boxes[2].key = "name".into(), "name"),
    ];
    for (what, change, about) in wrong {
        let mut map = input.map.clone();
        change(&mut map);
        let why = records(&book, &map, &[]).expect_err(what);
        assert_eq!((why.code, why.about.as_str()), ("map", about), "{what}");
    }
}

/// The receipt of a desk visit has the same records, so the same map must not get through there.
#[test]
fn a_desk_visit_with_two_boxes_of_one_name_is_refused() {
    let (mut input, parent, after) = replay("sccv");
    assert!(on_the_book("desk", &input, &parent, &after, &["23"]).is_ok());
    input.map.boxes[2].key = "name".into();
    for kind in ["desk", "import"] {
        assert_eq!(on_the_book(kind, &input, &parent, &after, &["23"]).expect_err(kind), "map");
    }
}

/// The birthday column is a date in the map, and here it holds letters.
#[test]
fn a_box_that_does_not_fit_its_column_is_an_error() {
    let (input, mut parent, mut after) = replay("sccv");
    for book in [&mut parent, &mut after] {
        let head = book.files.get_mut(TABLE).expect("customers");
        assert_eq!(head[299], b'D');
        head[299] = b'C';
    }
    // Our own program has a date there, and the checker knows it. In another one only the map can be wrong.
    assert_eq!(records(&after, &input.map, &input.files).expect_err("another column").code, "file");
    let mut input = input;
    saves::as_another(&mut input, &[&parent, &after]);
    let why = records(&after, &input.map, &input.files).expect_err("a date in letters");
    assert_eq!((why.code, why.about.as_str()), ("rule", "birthday"));
    assert_eq!(on_the_book("desk", &input, &parent, &after, &["23"]).expect_err("desk"), "rule");
}

/// The box takes digits only. A phone number with letters, or one that stands a place further on, was not typed into it.
#[test]
fn a_value_that_the_mask_cannot_hold_is_unread() {
    let (input, parent, after) = replay("sccv");
    for (stored, shown) in [
        (b"(0019)555-0100 ", Some("00195550100")),
        (b"               ", Some("")),
        (b"(    )   -     ", Some("")),
        (b"(ABCD)555-0100 ", None),
        (b"(0019)555-01   ", None),
        (b" (0019)555-0100", None),
        // An older program may have kept it without the marks.
        (b"00195550100    ", Some("00195550100")),
    ] {
        let mut book = after.clone();
        write(&mut book, 1, 96, stored);
        let what = String::from_utf8_lossy(stored).into_owned();
        let row = &records(&book, &input.map, &input.files).expect("records")[1];
        assert_eq!(row.values.get("phone").map(String::as_str), shown, "{what}");
        assert_eq!(row.unread, if shown.is_none() { vec!["phone"] } else { vec![] }, "{what}");
        let answer = on_the_book("desk", &input, &parent, &book, &["23", "2"]).expect("desk");
        assert_eq!(answer.records.changed[0].values.get("phone").map(String::as_str), shown, "{what}");
    }
}

/// These indexes say themselves that the book is broken. The program would not find the customer, so we do not show him.
#[test]
fn a_book_with_a_broken_index_has_no_records() {
    for (id, index, at, byte) in [
        ("sccv", "CVICLI1.NTX", 1463, 22),
        ("sccv", "CVICLI1.NTX", 9, 4),
        ("dhpos", "KEYSHOP.IDX", 976, 0),
        ("camera3", "SOCIOS02.CDX", 2560 + 24, 9),
        ("alankar", "ADDRESS.CDX", 2560 + 511, b'X'),
    ] {
        let (input, _, mut after) = replay(id);
        assert!(records(&after, &input.map, &input.files).is_ok(), "{id}");
        let data = after.files.get_mut(index).expect("index");
        assert_ne!(data[at], byte, "{index}");
        data[at] = byte;
        let why = records(&after, &input.map, &input.files).expect_err(index);
        assert_eq!((why.code, why.about.as_str()), ("side", index));
        after.files.get_mut(index).expect("index").fill(0);
        assert_eq!(records(&after, &input.map, &input.files).expect_err(index).code, "side", "{index}: erased");
    }
}

/// Two blocks of the memo file hold the same words. The row points to the other one now, and that is a change of the row.
#[test]
fn a_memo_that_moved_is_in_other() {
    let (input, mut parent, mut after) = replay("sccv");
    let more = sample::mixed();
    for book in [&mut parent, &mut after] {
        book.files.extend(more.files.clone().into_iter().filter(|(name, _)| name != sample::FIXED));
        book.tables.push(more.tables[0].clone());
        let memo = book.files.get_mut("SAMPLE.DBT").expect("memo");
        memo.truncate(1024);
        memo.resize(1024, 0);
        let first = memo[512..].to_vec();
        memo.extend(first);
        memo[0] = 3;
    }
    let pointer = &mut after.files.get_mut(sample::DBF).expect("sample")[140..150];
    assert_eq!(pointer, b"         1");
    pointer[9] = b'2';
    let mut map = input.clone();
    map.map.side_changes.push(sample::allow(sample::DBF, SideKind::Header));
    map.files = saves::and_more(&mut map.map, sample::FILES);
    let answer = on_the_book("desk", &map, &parent, &after, &["23", "1"]).expect("desk");
    let changed = &answer.records.changed[..];
    assert_eq!(changed.len(), 1);
    assert_eq!((changed[0].file.as_deref(), &changed[0].other[..]), (Some(sample::DBF), &["NOTE".to_owned()][..]));
}

/// Whole books with random changes. The raw bytes say which columns differ, and each one must be in a box or in `other`.
#[test]
fn records_and_row_changes_name_the_same_rows() {
    let (input, parent, after) = replay("sccv");
    let columns = book::read_book(&parent).expect("book").tables.remove(0).columns;
    let mut dice = 0x1994_u64;
    let mut below = |n: usize| {
        dice = dice.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (dice >> 33) as usize % n
    };
    let (mut accepted, mut unread) = (0, 0);
    for round in 0..400 {
        let mut book = after.clone();
        for _ in 0..1 + below(6) {
            let (row, column) = (below(23), below(columns.len() + 1));
            // The last throw takes the row away. The key stays, because another key is another row.
            let Some(c) = columns.get(column) else {
                write(&mut book, row, 0, b"*");
                continue;
            };
            if c.name == "CODCLI" {
                continue;
            }
            let at = 1 + columns[..column].iter().map(|c| c.len as usize).sum::<usize>();
            let some: Vec<u8> = match (c.kind.as_str(), below(3)) {
                (_, 0) => vec![b' '; c.len as usize],
                ("D", _) => format!("{}{:02}{:02}", 1800 + below(300), 1 + below(12), 1 + below(28)).into_bytes(),
                ("N", _) => format!("{:>1$}", 1 + below(9_999), c.len as usize).into_bytes(),
                _ => vec![b'A' + below(26) as u8; 1 + below(c.len as usize)],
            };
            write(&mut book, row, at, &some);
        }
        let raw = |book: &BookSource, n: usize| {
            book.files[TABLE]
                .get(FIRST + n * WIDTH..FIRST + (n + 1) * WIDTH)
                .map(<[u8]>::to_vec)
                .filter(|r| r[0] == b' ' && r.len() == WIDTH)
        };
        let at = |c: usize| 1 + columns[..c].iter().map(|c| c.len as usize).sum::<usize>();
        // What the bytes say: the row, and the columns that differ or hold something.
        let mut expected = Vec::new();
        for n in 0..23 {
            let (a, b) = (raw(&parent, n).filter(|_| n < 22), raw(&book, n));
            if a == b {
                continue;
            }
            let cell = |row: &Option<Vec<u8>>, c: usize| row.as_ref().map(|r| r[at(c)..at(c) + columns[c].len as usize].to_vec());
            let names: BTreeSet<String> = (0..columns.len())
                .filter(|&c| match (cell(&a, c), cell(&b, c)) {
                    (Some(x), Some(y)) => x != y,
                    (x, y) => x.or(y).is_some_and(|cell| cell.iter().any(|b| *b != b' ')),
                })
                .map(|c| columns[c].name.clone())
                .collect();
            expected.push(((n + 1).to_string(), a.is_none(), b.is_none(), names, b.or(a).expect("a row")));
        }
        let kind = |new: bool, gone: bool| expected.iter().filter(move |e| (e.1, e.2) == (new, gone));
        let sorted = |new, gone| {
            let mut k: Vec<&str> = kind(new, gone).map(|e| e.0.as_str()).collect();
            k.sort_unstable();
            k
        };
        let keys: Vec<&str> = [sorted(true, false), sorted(false, false), sorted(false, true)].concat();
        let answer = on_the_book("import", &input, &parent, &book, &keys).unwrap_or_else(|why| panic!("round {round}: {why}"));
        accepted += 1;
        for (records, changes, new, gone) in [
            (&answer.records.added, &answer.row_changes.added, true, false),
            (&answer.records.changed, &answer.row_changes.changed, false, false),
            (&answer.records.deleted, &answer.row_changes.deleted, false, true),
        ] {
            assert!(records.iter().map(|r| &r.key).eq(changes.iter().map(|r| &r.key)), "round {round}");
            assert_eq!(records.len(), kind(new, gone).count(), "round {round}");
            for (key, _, _, names, row) in kind(new, gone) {
                let record = records.iter().find(|r| r.key == *key).expect("the row");
                let mut seen: BTreeSet<&str> = record.values.keys().chain(&record.unread).map(String::as_str).collect();
                assert_eq!((seen.len(), record.values.len() + record.unread.len()), (11, 11), "round {round}");
                let boxed = |name: &str| input.map.boxes.iter().find(|b| b.column == name).map(|b| b.key.as_str());
                for name in names {
                    match boxed(name) {
                        Some(key) => assert!(seen.remove(key), "round {round}: {name}"),
                        None => assert!(record.other.contains(name), "round {round}: {name}"),
                    }
                }
                assert!(record.other.iter().all(|name| names.contains(name) && boxed(name).is_none()), "round {round}: {record:?}");
                // The day as it stands in the file, and what the form shows. Nothing outside of the 1900s can be shown.
                let day = String::from_utf8_lossy(&row[141..149]).trim().to_owned();
                let shows = if day.is_empty() { String::new() } else { format!("{}/{}/{}", &day[6..], &day[4..6], &day[2..4]) };
                let known = day.is_empty() || day.starts_with("19");
                // The same by hand for the three columns with marks: each digit in its place, or digits alone, or nothing.
                let marked = [("phone", 96, "(9999)999-9999"), ("rg", 111, "999.999.999-9"), ("cic", 126, "99999999999-999")];
                let odd = |at: usize, mask: &str| {
                    let cell = String::from_utf8_lossy(&row[at..at + 15]).trim_end().to_owned();
                    let like: String = cell.chars().map(|c| if c.is_ascii_digit() { '9' } else { c }).collect();
                    let empty = mask.replace('9', " ");
                    ![mask, mask.replace(|c: char| c != '9', "").as_str(), empty.trim_end(), ""].contains(&like.as_str())
                };
                let odd: Vec<&str> = marked.iter().filter(|(_, at, mask)| odd(*at, mask)).map(|(key, ..)| *key).collect();
                assert_eq!(record.values.get("birthday"), known.then_some(&shows), "round {round}");
                assert!(odd.iter().all(|key| record.unread.iter().any(|k| k == key)), "round {round}: {odd:?} {record:?}");
                let others = record.unread.iter().filter(|k| !odd.contains(&k.as_str())).count();
                assert_eq!(others, usize::from(!known), "round {round}: {record:?}");
                assert_eq!(record.values["name"], String::from_utf8_lossy(&row[6..41]).trim_end(), "round {round}");
                unread += usize::from(!known);
            }
        }
        let again = on_the_book("import", &input, &parent, &book, &keys).expect("again");
        assert_eq!(serde_json::to_string(&again.records).expect("json"), serde_json::to_string(&answer.records).expect("json"));
    }
    assert!(accepted == 400 && unread > 20, "{accepted} {unread}");
}

/// The records of an undo and of the real saves of every program are the rows that the check accepted.
#[test]
fn every_real_save_has_one_record_with_what_was_asked() {
    for id in ["sccv", "alankar", "camera3", "dhpos", "fluxo-1", "fluxo-4", "marjan-1-plain", "marjan-5-plain"] {
        let (input, parent, after) = replay(id);
        let answer = check(&input, &parent, &after, None).expect(id);
        let Proof::Add { typed, .. } = &answer.receipt.proof else { panic!("an add") };
        // The kiosk of Marjan also writes a line into a table without a form. Its key is the number of the place there.
        let (row, lines) = answer.records.added.split_first().expect("a new row");
        assert_eq!(lines.len(), usize::from(id.starts_with("marjan")), "{id}");
        assert!(lines.iter().all(|line| line.form_id.is_none() && line.values.is_empty()), "{id}");
        assert_eq!((&row.key, &row.values, row.unread.len()), (&typed.file_row_key, &typed.asked, 0), "{id}");
        assert_eq!(row.form_id.as_ref(), Some(&input.map.form_id));
        assert!(records(&after, &input.map, &input.files).expect(id).iter().any(|r| r.key == row.key && r.values == row.values), "{id}");
    }
}
