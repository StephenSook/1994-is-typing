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
const WIDTH: usize = 178;
const REAL: [&str; 19] = [
    "sccv", "alankar", "camera3", "dhpos", "fluxo-1", "fluxo-2", "fluxo-3", "fluxo-4", "fluxo-5", "kiosk-1", "kiosk-2", "kiosk-3",
    "kiosk-4", "kiosk-5", "marjan-1", "marjan-2", "marjan-3", "marjan-4", "marjan-5",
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
    // The day of the side copy. The old computer that makes it again gets the days of the jobs that it types.
    let day = match &undone.files[&add.map.file][..4] {
        [3, year, month, day] => format!("20{year:02}{month:02}{day:02}"),
        _ => saves::DAY.to_owned(),
    };
    let mut i = json!({
        "machineDays": { "start": day, "end": day },
        "job": job, "map": add.map, "parentRev": 1 + later, "parentSha": book_sha(&head.files),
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
            assert_eq!((a.row_changes.deleted.len(), a.diff.rows_before - a.diff.rows_after), (1, 1));
            assert!(a.records.added.is_empty() && a.records.changed.is_empty());
            let [gone] = &a.records.deleted[..] else { panic!("one record") };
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
    assert_eq!(undo(&add, &published, &head, &other, 4, as_it_is), Err("side"));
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
        ("SAMPLE.IDX", SideKind::Index, true),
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
}

/// What the checker said about the add, as the database keeps it: the line that it wrote into another table.
fn other_rows(add: &Input, before: &BookSource, after: &BookSource) -> Value {
    let answer = check(add, before, after, None).expect("the real add");
    serde_json::to_value(answer).expect("answer")["otherRows"].clone()
}

/// The add of Marjan wrote one line there, the last one. Its undo takes out this line, or nothing.
#[test]
fn an_undo_takes_only_its_own_line_out_of_another_table() {
    let (add, before, after) = replay("marjan-1");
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
        assert_eq!(without(&[old], kept), Err("rows"), "{what}");
    }
}

/// The program wrote only the day into the head of its list. The last line there is an old one, and it stays.
#[test]
fn an_add_that_only_wrote_the_day_gives_its_undo_no_line() {
    let (mut add, mut before, mut after) = replay("marjan-1");
    after.files.insert(DISKS.into(), before.files[DISKS].clone());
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

/// Another add came after it and wrote a line too.
#[test]
fn an_undo_leaves_the_line_of_a_later_add() {
    let (add, mut before, mut after) = replay("marjan-1");
    let old = usize::from(before.files[DISKS][4]);
    let kept = other_rows(&add, &before, &after);
    let published = after.clone();
    for book in [&mut before, &mut after] {
        let data = file(book, DISKS);
        let end = data.len() - 1;
        data.splice(end..end, *b" S0200 1");
        data[4] += 1;
    }
    let say = |i: &mut Value| i["undoes"]["otherRows"] = kept.clone();
    assert_eq!(undo(&add, &published, &after, &before, 1, say).map(drop), Ok(()));
    let mut wrong = before.clone();
    wrong.files.insert(DISKS.into(), after.files[DISKS].clone());
    lose(&mut wrong, &[old + 1]);
    assert_eq!(undo(&add, &published, &after, &wrong, 1, say).map(drop), Err("rows"));
}
