//! Undo of one added customer. The book is made again without it, so everything else must be as it was.
#[path = "../../../tests/books/sample.rs"]
mod sample;
mod saves;

use check::{Input, book_sha, check};
use contract::{BookSource, Proof, SideKind};
use sample::allow;
use saves::{edit_of, replay};
use serde_json::{Value, json};

const TABLE: &str = "CVBCLIEN.DBF";
const INDEX: &str = "CVICLI1.NTX";
const START: usize = 418;
/// The last byte of a column in a row.
const LAST: [(&str, usize); 2] = [("DATCLI", 156), ("CEPCLI", 93)];
const WIDTH: usize = 178;
const REAL: [&str; 14] = [
    "sccv",
    "alankar",
    "camera3",
    "dhpos",
    "fluxo-1",
    "fluxo-2",
    "fluxo-3",
    "fluxo-4",
    "fluxo-5",
    "marjan-1-plain",
    "marjan-2-plain",
    "marjan-3-plain",
    "marjan-4-plain",
    "marjan-5-plain",
];

type Answer = Result<String, &'static str>;
/// What is wrong, and how to say it in the input.
type Wrong<'a> = (&'a str, &'a dyn Fn(&mut Value));
type Harm<'a> = (&'a str, &'a dyn Fn(&mut BookSource));

/// The undo of the add in `add`, which left the book `published`. The head came `later` revisions after it.
fn undo(add: &Input, published: &BookSource, head: &BookSource, undone: &BookSource, later: u32, change: impl Fn(&mut Value)) -> Answer {
    let example: Value = serde_json::from_str(include_str!("../../../packages/contract/recorded/requests/undo.json")).expect("example");
    let mut job = example["value"].clone();
    job["targetJobId"] = json!(add.draft.job_id);
    job["expectedHead"] = json!(1 + later);
    let others: Vec<_> =
        undone.files.iter().filter(|(n, b)| **n != add.map.file && head.files.get(*n) != Some(b)).map(|(n, _)| n).collect();
    let Proof::Add { typed, .. } = &add.draft.proof else { panic!("an add") };
    let mut i = json!({
        "machineDays": { "start": saves::DAY, "end": saves::DAY },
        "job": job, "map": add.map, "files": add.files, "parentRev": 1 + later, "parentSha": book_sha(&head.files),
        "rowVersion": 1, "targetRev": 1, "undoes": { "receipt": add.draft, "rowVersion": 1 },
        "draft": {
            "kind": "undo", "jobId": job["id"], "place": job["place"], "parentRev": 1 + later, "ms": 1,
            "sha": book_sha(&undone.files), "otherFilesChanged": others, "goneRowKey": typed.file_row_key, "laterJobsSame": true
        }
    });
    change(&mut i);
    check(&serde_json::from_value(i).expect("input"), head, undone, Some(&published.files))
        .map(|a| {
            assert!(a.row_changes.added.is_empty() && a.row_changes.changed.is_empty());
            assert_eq!(a.diff.rows_before - a.diff.rows_after, 1);
            // The line of the add in a table without a form goes with it, and the answer names it too.
            let lines = a.row_changes.deleted.iter().filter(|r| r.file != add.map.file).count();
            assert_eq!((a.row_changes.deleted.len(), a.records.deleted.len()), (1 + lines, 1 + lines));
            assert!(a.records.added.is_empty() && a.records.changed.is_empty());
            let gone = &a.records.deleted[0];
            assert_eq!((&gone.key, &gone.values), (&typed.file_row_key, &typed.asked));
            gone.key.clone()
        })
        .map_err(|e| e[0].code)
}

fn as_it_is(_: &mut Value) {}

fn file<'a>(book: &'a mut BookSource, name: &str) -> &'a mut Vec<u8> {
    book.files.get_mut(name).expect("file")
}

/// A row for `number`, like the new one of the real save, and its entry in the index. The page has room for 66.
fn one_more(book: &mut BookSource, like: &BookSource, number: u8) {
    let real = &like.files[TABLE];
    let mut row = real[real.len() - 1 - WIDTH..real.len() - 1].to_vec();
    row[1..6].copy_from_slice(format!("{number:>5}").as_bytes());
    let table = file(book, TABLE);
    let end = table.len() - 1;
    table.splice(end..end, row);
    table[4] += 1;
    let record = table[4];
    let index = file(book, INDEX);
    let n = usize::from(index[1024]);
    let at = 1024 + usize::from(u16::from_le_bytes([index[1026 + 2 * n], index[1027 + 2 * n]]));
    index[at..at + 8].copy_from_slice(&[0, 0, 0, 0, record, 0, 0, 0]);
    index[at + 8..at + 13].copy_from_slice(format!("{number:05}").as_bytes());
    index[1024] += 1;
}

/// The real book after customer 23, then 24 to 27, and the same book made again without 23.
fn five() -> (Input, BookSource, BookSource, BookSource) {
    let (add, parent, published) = replay("sccv");
    let (mut head, mut undone) = (published.clone(), parent);
    for number in 24..=27 {
        one_more(&mut head, &published, number);
        one_more(&mut undone, &published, number);
    }
    // The old computer that makes the book again types these four, and writes its day.
    file(&mut undone, TABLE)[1..4].copy_from_slice(&[26, 12, 31]);
    (add, published, head, undone)
}

#[test]
fn every_real_add_can_be_undone() {
    for id in REAL {
        let (add, parent, after) = replay(id);
        let Proof::Add { typed, .. } = &add.draft.proof else { panic!("an add") };
        let kept = other_rows(&add, &parent, &after);
        let say = |i: &mut Value| i["undoes"]["otherRows"] = kept.clone();
        assert_eq!(undo(&add, &after, &after, &parent, 0, say), Ok(typed.file_row_key.clone()), "{id}");
        assert_eq!(undo(&add, &after, &after, &after, 0, as_it_is), Err("rows"), "{id}: nothing was undone");
    }
}

#[test]
fn an_undo_keeps_every_later_customer() {
    let (add, published, head, undone) = five();
    assert_eq!(undo(&add, &published, &head, &undone, 4, as_it_is), Ok("23".into()));
    // Four customers came after the add. To say that nothing did would let the undo take a line out of another table.
    assert_eq!(undo(&add, &published, &head, &undone, 0, as_it_is), Err("undo"));
}

#[test]
fn an_undo_that_also_changes_another_row_is_refused() {
    let (add, published, head, undone) = five();
    for row in 0..26 {
        for at in [0, 10, 149, WIDTH - 1] {
            let mut other = undone.clone();
            let byte = &mut file(&mut other, TABLE)[START + row * WIDTH + at];
            *byte = if at == 0 { b'*' } else { *byte ^ 1 };
            assert_eq!(undo(&add, &published, &head, &other, 4, as_it_is), Err("rows"), "row {row} byte {at}");
        }
    }
}

#[test]
fn an_undo_of_a_record_that_was_touched_since_is_refused() {
    let (add, published, mut head, undone) = five();
    // Edited, and then edited back: the bytes are the same again, and the database still knows.
    let version = |i: &mut Value| i["rowVersion"] = 3.into();
    assert_eq!(undo(&add, &published, &head, &undone, 4, version), Err("conflict"));
    file(&mut head, TABLE)[START + 22 * WIDTH + 10] ^= 1;
    assert_eq!(undo(&add, &published, &head, &undone, 4, as_it_is), Err("conflict"));
    // Gone already.
    assert_eq!(undo(&add, &published, &undone, &undone, 4, as_it_is), Err("conflict"));
}

#[test]
fn an_undo_that_takes_the_wrong_row_is_refused() {
    let (add, published, head, mut undone) = five();
    // Customer 24 is gone and 23 is still there, in the row and in the index.
    file(&mut undone, TABLE)[START + 22 * WIDTH + 1..START + 22 * WIDTH + 6].copy_from_slice(b"   23");
    let index = file(&mut undone, INDEX);
    let at = index.windows(5).rposition(|w| w == b"00024").expect("entry");
    index[at + 4] = b'3';
    assert_eq!(undo(&add, &published, &head, &undone, 4, as_it_is), Err("rows"));
    assert_eq!(undo(&add, &published, &head, &undone, 4, |i| i["draft"]["goneRowKey"] = "24".into()), Err("rows"));
    // Nothing is gone but an empty old place. Every row that is there is the same, so only the question for customer 23 can say no.
    let (add, _, published) = replay("sccv");
    let mut head = published.clone();
    file(&mut head, TABLE)[START] = b'*';
    let said = undo_why(&add, &published, &head, &published);
    assert_eq!(said, "the record is still there");
}

/// The reason in words, for a rule that stands beside another one with the same code.
fn undo_why(add: &Input, published: &BookSource, head: &BookSource, undone: &BookSource) -> String {
    let mut why = String::new();
    let mut input = None;
    let keep = std::cell::RefCell::new(&mut input);
    let _ = undo(add, published, head, undone, 1, |i| **keep.borrow_mut() = Some(i.clone()));
    let input = serde_json::from_value(input.expect("input")).expect("input");
    if let Err(reasons) = check(&input, head, undone, Some(&published.files)) {
        why.clone_from(&reasons[0].why);
    }
    why
}

#[test]
fn an_undo_that_loses_a_second_row_is_refused() {
    let (add, published, head, _) = five();
    let mut undone = replay("sccv").1;
    for number in 24..=26 {
        one_more(&mut undone, &published, number);
    }
    assert_eq!(undo(&add, &published, &head, &undone, 4, as_it_is), Err("rows"));
}

#[test]
fn an_undo_leaves_the_other_files_alone_and_the_index_right() {
    let (add, published, head, undone) = five();
    let mut old = undone.clone();
    *file(&mut old, INDEX) = head.files[INDEX].clone();
    assert_eq!(undo(&add, &published, &head, &old, 4, as_it_is), Err("side"));
    for name in undone.files.keys().filter(|n| ![TABLE, INDEX].contains(&n.as_str())) {
        let mut other = undone.clone();
        file(&mut other, name)[0] ^= 1;
        assert!(undo(&add, &published, &head, &other, 4, as_it_is).is_err(), "{name}");
        other.files.remove(name);
        assert!(undo(&add, &published, &head, &other, 4, as_it_is).is_err(), "{name}");
    }
    // The day of the header is the one of the old computer. Nothing else in the header may move.
    for (at, byte, good) in [(3, 31, true), (3, 29, false), (2, 13, false), (0, 0x83, false), (28, 1, false), (32, b'X', false)] {
        let mut other = undone.clone();
        file(&mut other, TABLE)[at] = byte;
        let midnight = |i: &mut Value| i["machineDays"] = json!({ "start": "20261230", "end": "20261231" });
        assert_eq!(undo(&add, &published, &head, &other, 4, midnight).is_ok(), good, "byte {at} {byte}");
    }
    let mut other = undone.clone();
    file(&mut other, TABLE).pop();
    assert_eq!(undo(&add, &published, &head, &other, 4, as_it_is), Err("file"));
}

#[test]
fn an_undo_names_an_add_that_really_happened() {
    let (add, published, head, undone) = five();
    let wrong: [Wrong; 7] = [
        ("another job", &|i| i["undoes"]["receipt"]["jobId"] = i["job"]["previewId"].clone()),
        ("another place", &|i| i["undoes"]["receipt"]["place"] = "practice".into()),
        ("another copy", &|i| i["undoes"]["receipt"]["sha"] = i["parentSha"].clone()),
        ("another revision", &|i| i["targetRev"] = 2.into()),
        ("an old head", &|i| i["job"]["expectedHead"] = 4.into()),
        ("no add at all", &|i| drop(i.as_object_mut().expect("input").remove("undoes"))),
        ("another record", &|i| {
            for k in ["changedRowKey", "fileRowKey", "screenRowKey"] {
                i["undoes"]["receipt"][k] = "99".into();
            }
        }),
    ];
    for (what, change) in wrong {
        assert_eq!(undo(&add, &published, &head, &undone, 4, change), Err("undo"), "{what}");
    }
    let (edit, _, _) = edit_of("sccv", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9");
    let edited = |i: &mut Value| i["undoes"]["receipt"] = serde_json::to_value(&edit.draft).expect("draft");
    assert_eq!(undo(&add, &published, &head, &undone, 4, edited), Err("undo"), "an edit");
}

/// The register has 2,000 places. A later item stands one place earlier when the book is made again.
#[test]
fn an_undo_in_the_register_leaves_an_empty_place() {
    let (add, parent, published) = replay("dhpos");
    let put = |book: &mut BookSource, place: usize| {
        let mut item = published.files["KEYSHOP.TBL"][977 * 120..978 * 120].to_vec();
        item[50..64].copy_from_slice(b"        900100");
        file(book, "KEYSHOP.TBL")[place * 120..(place + 1) * 120].copy_from_slice(&item);
        file(book, "KEYSHOP.IDX")[place - 1] = (900_100 % 256) as u8;
    };
    let (mut head, mut undone) = (published.clone(), parent);
    put(&mut head, 978);
    put(&mut undone, 977);
    assert_eq!(undo(&add, &published, &head, &undone, 1, as_it_is), Ok("900099".into()));
    let mut other = undone.clone();
    file(&mut other, "KEYSHOP.TBL")[978 * 120 + 3] = b'x';
    assert_eq!(undo(&add, &published, &head, &other, 1, as_it_is), Err("rows"));
}

/// Every place holds an item but the one that the add took. The place that the undo gives back then looks like no other.
#[test]
fn an_undo_gives_back_the_last_free_place_of_the_register() {
    let (mut add, mut parent, mut published) = replay("dhpos");
    let item = published.files["KEYSHOP.TBL"][977 * 120..978 * 120].to_vec();
    for place in (1..=2000).filter(|place| *place != 977) {
        for book in [&mut parent, &mut published] {
            let row = &mut file(book, "KEYSHOP.TBL")[place * 120..(place + 1) * 120];
            if row[50..64] == [b' '; 14] {
                row.copy_from_slice(&item);
                row[50..64].copy_from_slice(format!("{:>14}", 8_000_000 + place).as_bytes());
                file(book, "KEYSHOP.IDX")[place - 1] = ((8_000_000 + place) % 256) as u8;
            }
        }
    }
    let Proof::Add { typed, .. } = &mut add.draft.proof else { panic!("an add") };
    (typed.rows_before, typed.rows_after) = (1999, 2000);
    add.parent_sha = book_sha(&parent.files);
    add.draft.sha = book_sha(&published.files);
    check(&add, &parent, &published, None).expect("the add");
    assert_eq!(undo(&add, &published, &published, &parent, 0, as_it_is), Ok("900099".into()));
    let mut other = parent.clone();
    file(&mut other, "KEYSHOP.TBL")[977 * 120 + 3] = b'x';
    assert_eq!(undo(&add, &published, &published, &other, 0, as_it_is), Err("rows"), "words in an empty place");
}

/// Two customers were marked as deleted at the desk before the undo. They stay, and in their order.
#[test]
fn an_undo_keeps_the_order_of_the_deleted_rows() {
    let (add, published, mut head, mut undone) = five();
    for book in [&mut head, &mut undone] {
        for row in [0, 1] {
            file(book, TABLE)[START + row * WIDTH] = b'*';
        }
    }
    assert_eq!(undo(&add, &published, &head, &undone, 5, as_it_is), Ok("23".into()));
    let (one, two) = (START..START + WIDTH, START + WIDTH..START + 2 * WIDTH);
    let first = undone.files[TABLE][one.clone()].to_vec();
    let table = file(&mut undone, TABLE);
    table.copy_within(two.clone(), START);
    table[two].copy_from_slice(&first);
    let index = file(&mut undone, INDEX);
    let entry = |n: usize| 1024 + usize::from(u16::from_le_bytes([index[1026 + 2 * n], index[1027 + 2 * n]])) + 4;
    let (a, b) = (entry(0), entry(1));
    (index[a], index[b]) = (2, 1);
    assert_eq!(undo(&add, &published, &head, &undone, 5, as_it_is), Err("rows"));
}

/// The dates and the counters that a map lets the program move belong to what the add or a later job wrote.
#[test]
fn an_undo_moves_no_date_and_no_counter_of_another_table() {
    const SECOND: &str = "SECOND.DBF";
    let (mut add, parent, published) = replay("sccv");
    let (mut parent, mut published) = (parent, published);
    let customers = parent.files[TABLE].clone();
    let mut spec = parent.tables[0].clone();
    spec.file = SECOND.into();
    for book in [&mut parent, &mut published] {
        book.files.insert(SECOND.into(), customers.clone());
        book.tables.push(spec.clone());
    }
    for (column, kind) in [("DATCLI", SideKind::Date), ("CEPCLI", SideKind::Counter)] {
        add.map.side_changes.push(contract::SideChange { column: Some(column.into()), ..allow(SECOND, kind) });
    }
    let Proof::Add { typed, .. } = &mut add.draft.proof else { panic!("an add") };
    (typed.rows_before, typed.rows_after) = (44, 45);
    add.files = saves::and_more(&mut add.map, r#"[{ "file": "SECOND.DBF", "role": "table", "columns": "" }]"#);
    add.files.last_mut().expect("second").columns = add.files.iter().find(|f| f.file == TABLE).expect("customers").columns.clone();
    add.parent_sha = book_sha(&parent.files);
    add.draft.sha = book_sha(&published.files);
    check(&add, &parent, &published, None).expect("the add");
    assert_eq!(undo(&add, &published, &published, &parent, 0, as_it_is), Ok("23".into()));
    let days = |i: &mut Value| i["machineDays"] = json!({ "start": "20261230", "end": "20261231" });
    for (column, last) in LAST {
        let mut other = parent.clone();
        file(&mut other, SECOND)[START + last] += 1;
        assert!(other.files != parent.files);
        assert_eq!(undo(&add, &published, &published, &other, 0, days), Err("rows"), "{column}");
    }
}

/// An undo leaves a file whole.
#[test]
fn an_undo_does_not_cut_or_erase_a_file() {
    let mut through = Vec::new();
    for (id, name) in [("camera3", "SOCIOS01.CDX"), ("dhpos", "KEYSHOP.POS"), ("dhpos", "KEYSHOP.IDX"), ("sccv", INDEX)] {
        let (add, parent, published) = replay(id);
        assert!(undo(&add, &published, &published, &parent, 0, as_it_is).is_ok(), "{id}");
        let right = &parent.files[name];
        for (what, bytes) in [
            ("one byte", b"X".to_vec()),
            ("one byte less", right[..right.len() - 1].to_vec()),
            ("zeros", vec![0; right.len()]),
            ("spaces", vec![b' '; right.len()]),
        ] {
            let mut other = parent.clone();
            *file(&mut other, name) = bytes;
            if undo(&add, &published, &published, &other, 0, as_it_is).is_ok() {
                through.push((id, name, what));
            }
        }
    }
    assert!(through.is_empty(), "{through:?}");
}

/// The same undo in a book with a second table: two rows with a text in a memo file, one deleted row, an index and a counter.
fn with_a_second_table() -> (Input, BookSource, BookSource, BookSource) {
    let (mut add, mut published, mut head, mut undone) = five();
    let mut more = sample::mixed();
    let table = file(&mut more, sample::DBF);
    let end = table.len() - 1;
    table.splice(end..end, *b"*  9gone            ");
    table[4] = 3;
    for book in [&mut published, &mut head, &mut undone] {
        book.files.extend(more.files.clone().into_iter().filter(|(name, _)| name != sample::FIXED));
        book.tables.push(more.tables[0].clone());
    }
    add.draft.sha = book_sha(&published.files);
    add.map.side_changes.push(allow(sample::DBF, SideKind::Header));
    add.files = saves::and_more(&mut add.map, sample::FILES);
    (add, published, head, undone)
}

#[test]
fn an_undo_leaves_the_rows_of_every_other_table_alone() {
    let (mut add, published, head, undone) = with_a_second_table();
    // The memo file may change. The texts in it that a row points to may not.
    add.map.side_changes.push(allow("SAMPLE.DBT", SideKind::Memo));
    assert_eq!(undo(&add, &published, &head, &undone, 4, as_it_is), Ok("23".into()));
    let changes: [Harm; 6] = [
        ("a changed row", &|b| file(b, sample::DBF)[134] = b'S'),
        ("a deleted row is back", &|b| file(b, sample::DBF)[170] = b' '),
        ("another word in a deleted row", &|b| file(b, sample::DBF)[174] = b'G'),
        ("a row is deleted", &|b| file(b, sample::DBF)[150] = b'*'),
        ("another memo text", &|b| file(b, "SAMPLE.DBT")[512] = b'S'),
        ("one row more", &|b| {
            let table = file(b, sample::DBF);
            table.splice(190..190, *b"   7new             ");
            table[4] = 4;
        }),
    ];
    let mut through = Vec::new();
    for (what, change) in changes {
        let mut other = undone.clone();
        change(&mut other);
        assert!(other.files != undone.files, "{what}");
        if undo(&add, &published, &head, &other, 4, as_it_is).is_ok() {
            through.push(what);
        }
    }
    assert!(through.is_empty(), "{through:?}");
}

/// The rule says what kind of file it is for. A rule for a table lets no index through, and an index rule no memo.
#[test]
fn an_undo_needs_a_rule_of_the_right_kind_for_a_file() {
    let (add, published, head, undone) = with_a_second_table();
    let mut wrong = Vec::new();
    for (name, kind, good) in [
        ("SAMPLE.IDX", SideKind::Header, false),
        ("SAMPLE.IDX", SideKind::Counter, false),
        ("SAMPLE.IDX", SideKind::Index, false),
        ("COUNT.DAT", SideKind::Index, false),
        ("COUNT.DAT", SideKind::Counter, true),
        ("SAMPLE.DBT", SideKind::Counter, false),
    ] {
        let (mut add, mut other) = (add.clone(), undone.clone());
        add.map.side_changes.push(allow(name, kind));
        file(&mut other, name)[0] ^= 1;
        if undo(&add, &published, &head, &other, 4, as_it_is).is_ok() != good {
            wrong.push((name, kind));
        }
    }
    assert!(wrong.is_empty(), "{wrong:?}");
}

const DISKS: &str = "DISKNRS.DBF";

/// Take these lines out of the list of diskettes, which the map does not describe.
fn lose(book: &mut BookSource, lines: &[usize]) {
    let data = file(book, DISKS);
    let two = |at: usize| usize::from(u16::from_le_bytes([data[at], data[at + 1]]));
    let (head, width) = (two(8), two(10));
    data[4] -= lines.len() as u8;
    for line in lines.iter().rev() {
        data.drain(head + line * width..head + (line + 1) * width);
    }
    saves::disks_again(book);
}

/// What the checker said about the add, as the database keeps it: the line that it wrote into another table.
fn other_rows(add: &Input, before: &BookSource, after: &BookSource) -> Value {
    let answer = check(add, before, after, None).expect("the real add");
    serde_json::to_value(answer).expect("answer")["otherRows"].clone()
}

/// The add of Marjan wrote one line there, the last one. Its undo takes out this line, or nothing.
#[test]
fn an_undo_takes_only_its_own_line_out_of_another_table() {
    let (add, before, after) = replay("marjan-1-plain");
    let old = usize::from(before.files[DISKS][4]);
    assert_eq!(usize::from(after.files[DISKS][4]), old + 1);
    let kept = other_rows(&add, &before, &after);
    let without = |lines: &[usize], kept: Option<&Value>| {
        let mut book = before.clone();
        book.files.insert(DISKS.into(), after.files[DISKS].clone());
        lose(&mut book, lines);
        let say = |i: &mut Value| i["undoes"]["otherRows"] = kept.cloned().unwrap_or(json!({}));
        undo(&add, &after, &after, &book, 0, say).map(drop)
    };
    assert_eq!(without(&[old], Some(&kept)), Ok(()), "its own line");
    for (what, lines) in [
        ("two lines", vec![old - 1, old]),
        ("its own and the first line", vec![0, old]),
        ("every line", (0..=old).collect()),
        ("the first line", vec![0]),
        ("the line before its own", vec![old - 1]),
    ] {
        assert_eq!(without(&lines, Some(&kept)), Err("rows"), "{what}");
    }
    // That the add changed the file proves nothing about its rows.
    let other_line = json!({ DISKS: "0".repeat(64) });
    for (what, kept) in [("no line is kept", None), ("another line", Some(&other_line))] {
        assert!(add.draft.other_files_changed.contains(&DISKS.to_owned()));
        assert_eq!(without(&[old], kept), Err(if kept.is_some() { "undo" } else { "rows" }), "{what}");
    }
}

/// The program wrote only the day into the head of its list. The last line there is an old one, and it stays.
#[test]
fn an_add_that_only_wrote_the_day_gives_its_undo_no_line() {
    let (mut add, mut before, mut after) = replay("marjan-1-plain");
    after.files.insert(DISKS.into(), before.files[DISKS].clone());
    saves::disks_again(&mut after);
    assert_eq!(after.files[DISKS][1..4], [26, 12, 31]);
    file(&mut before, DISKS)[3] = 30; // the day before
    let old = usize::from(before.files[DISKS][4]);
    add.parent_sha = book_sha(&before.files);
    add.draft.sha = book_sha(&after.files);
    assert!(add.draft.other_files_changed.contains(&DISKS.to_owned()));
    let kept = other_rows(&add, &before, &after);
    assert_eq!(kept, json!({}));
    let mut lost = before.clone();
    lost.files.insert(DISKS.into(), after.files[DISKS].clone());
    assert_eq!(undo(&add, &after, &after, &lost, 0, |i| i["undoes"]["otherRows"] = kept.clone()).map(drop), Ok(()), "nothing is lost");
    lose(&mut lost, &[old - 1]);
    assert_eq!(undo(&add, &after, &after, &lost, 0, as_it_is).map(drop), Err("rows"), "nothing is kept");
    assert_eq!(undo(&add, &after, &after, &lost, 0, |i| i["undoes"]["otherRows"] = kept.clone()).map(drop), Err("rows"));
}

/// Another job came after the add. It can have deleted the line and written the same words again, and nothing that the checker
/// gets would show it. So the person takes the record out at the shop, also when the later job wrote a line of its own.
#[test]
fn an_undo_after_a_later_job_takes_no_line_out() {
    let (add, mut before, mut after) = replay("marjan-1-plain");
    let kept = other_rows(&add, &before, &after);
    let published = after.clone();
    let say = |i: &mut Value| i["undoes"]["otherRows"] = kept.clone();
    assert_eq!(undo(&add, &published, &after, &before, 0, say).map(drop), Ok(()), "nothing came after it");
    assert_eq!(undo(&add, &published, &after, &before, 1, say).map(drop), Err("undo"), "the same books");
    for book in [&mut before, &mut after] {
        let data = file(book, DISKS);
        let end = data.len() - 1;
        data.splice(end..end, *b" S0200 1 ");
        data[4] += 1;
        saves::disks_again(book);
    }
    assert_eq!(undo(&add, &published, &after, &before, 1, say).map(drop), Err("undo"), "a later line");
    // The head of that revision is the book that the add left. Another one is no head.
    assert_eq!(undo(&add, &published, &after, &before, 0, say).map(drop), Err("undo"), "another head");
}

/// An undo from the phone brings a good index, and the one before it was broken. Nobody can say what else was wrong there.
#[test]
fn an_undo_does_not_mend_a_broken_index() {
    let (add, before, published) = replay("sccv");
    assert_eq!(undo(&add, &published, &published, &before, 0, as_it_is), Ok("23".into()));
    for harm in [&(|d: &mut Vec<u8>| d.fill(0)) as &dyn Fn(&mut Vec<u8>), &|d| d[5] = 0x40, &|d| d[1024] -= 1] {
        let mut head = published.clone();
        harm(file(&mut head, INDEX));
        let why = undo_why(&add, &published, &head, &before);
        assert_eq!(why, "the index was broken before this job, so nobody can say that the record is found");
    }
}

/// Gives the table of customers a memo column. `leads` names the block for some numbers of a customer, and each text has one block.
fn with_texts(book: &mut BookSource, leads: &[(usize, u8)], texts: &[&[u8]]) {
    let old = file(book, TABLE).clone();
    let end_of_columns = START - 2;
    assert_eq!(old[end_of_columns], 13);
    let mut column = [0; 32];
    column[..4].copy_from_slice(b"NOTE");
    (column[11], column[16]) = (b'M', 10);
    let mut table = [&old[..end_of_columns], &column, &old[end_of_columns..START]].concat();
    table[0] = 0x83;
    table[8..10].copy_from_slice(&(START as u16 + 32).to_le_bytes());
    table[10..12].copy_from_slice(&(WIDTH as u16 + 10).to_le_bytes());
    for row in old[START..old.len() - 1].chunks(WIDTH) {
        let number = String::from_utf8_lossy(&row[1..6]).trim().parse().unwrap_or(0);
        let block = leads.iter().find(|lead| lead.0 == number).map(|lead| lead.1.to_string());
        table.extend_from_slice(row);
        table.extend(format!("{:>10}", block.unwrap_or_default()).bytes());
    }
    table.push(26);
    *file(book, TABLE) = table;
    let mut memo = vec![0; 512 * (texts.len() + 1)];
    memo[0] = texts.len() as u8 + 1;
    for (n, text) in texts.iter().enumerate() {
        memo[512 * (n + 1)..][..text.len()].copy_from_slice(text);
        memo[512 * (n + 1) + text.len()] = 26;
    }
    book.files.insert("CVBCLIEN.DBT".into(), memo);
}

/// The undo moves every later row one place up, also the deleted ones. Their texts stay where they are, and each belongs to its row.
#[test]
fn an_undo_that_moves_deleted_rows_leaves_their_texts_alone() {
    const TEXTS: &str = "CVBCLIEN.DBT";
    let (mut add, mut published, mut head, mut undone) = five();
    let rows = usize::from(published.files[TABLE][4]);
    for (book, place) in [(&mut head, rows), (&mut undone, rows - 1)] {
        for row in [place, place + 2] {
            file(book, TABLE)[START + row * WIDTH] = b'*';
        }
    }
    for book in [&mut published, &mut head, &mut undone] {
        with_texts(book, &[(24, 1), (26, 2), (25, 3)], &[b"TEXT OF 24", b"TEXT OF 26", b"TEXT OF 25", b"FREE"]);
    }
    add.map.side_changes.push(allow(TEXTS, SideKind::Memo));
    saves::as_another(&mut add, &[&published, &head]);
    add.draft.sha = book_sha(&published.files);
    assert_eq!(undo(&add, &published, &head, &undone, 5, as_it_is), Ok("23".into()));
    let changes: [Harm; 4] = [
        ("the text of 24, which is deleted", &|b| file(b, TEXTS)[512] ^= 1),
        ("the text of 26, which is deleted", &|b| file(b, TEXTS)[1024] ^= 1),
        ("the two texts in each other's place", &|b| {
            let (one, two) = file(b, TEXTS)[512..1536].split_at_mut(512);
            one.swap_with_slice(two);
        }),
        ("the text of 25, which lives", &|b| file(b, TEXTS)[1536] ^= 1),
    ];
    for (what, change) in changes {
        let mut other = undone.clone();
        change(&mut other);
        assert_eq!(undo(&add, &published, &head, &other, 5, as_it_is), Err("rows"), "{what}");
    }
}
