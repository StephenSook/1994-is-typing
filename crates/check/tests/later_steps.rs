//! What two old programs do on other days, from the captures of docs/spikes/eac.md: the cash register after many starts and after a
//! sale, and Camera 3 when one of two members with the same name gets another name or goes.
mod saves;

use check::{Answer, Reason};
use contract::BookSource;
use saves::{ask, job_on_the_book, replay, undo_of};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{collections::BTreeMap, fs};

#[derive(Deserialize)]
struct Step {
    from: String,
    #[serde(default)]
    set: Vec<(String, usize, String)>,
    parent: String,
    sha: String,
    sizes: BTreeMap<String, usize>,
    changes: BTreeMap<String, Vec<(usize, String)>>,
}

const TOTALS: &str = "KEYSHOP.POS";
const SLIP: &str = "WLSDFKJN.DRY";

fn write(book: &mut BookSource, name: &str, at: usize, hex: &str) {
    let bytes = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).expect("hex"));
    bytes.enumerate().for_each(|(i, b)| book.files.get_mut(name).expect("file")[at + i] = b);
}

/// The capture hashes the folder of the register too, as a name without bytes. A book of ours has only files.
fn sha(book: &BookSource) -> String {
    let mut files = book.files.clone();
    if files.contains_key("FORKED/AKLJHN.FGH") {
        files.insert("FORKED/".into(), Vec::new());
    }
    check::book_sha(&files)
}

/// The whole book before this step and after it. Both hashes are those of the capture.
fn step(id: &str) -> (BookSource, BookSource) {
    let s: Step = serde_json::from_slice(&fs::read(format!("tests/saves/{id}.json")).expect("capture")).expect("step");
    let mut before = match s.from.as_str() {
        "the clean book" => replay("dhpos").1,
        from if from.starts_with("camera3-eac") => replay(from).2,
        from => step(from).1,
    };
    s.set.iter().for_each(|(name, at, hex)| write(&mut before, name, *at, hex));
    assert_eq!(sha(&before), s.parent, "{id}");
    let mut after = before.clone();
    s.sizes
        .iter()
        .filter(|(name, _)| !name.ends_with('/'))
        .for_each(|(name, size)| after.files.entry(name.clone()).or_default().resize(*size, 0));
    s.changes.iter().for_each(|(name, all)| all.iter().for_each(|(at, hex)| write(&mut after, name, *at, hex)));
    assert_eq!(sha(&after), s.sha, "{id}");
    (before, after)
}

fn code(said: &Result<Answer, Vec<Reason>>) -> Result<(), String> {
    said.as_ref().map(drop).map_err(|e| format!("{} {}: {}", e[0].code, e[0].about, e[0].why))
}

fn desk(program: &str, (before, after): &(BookSource, BookSource), keys: &[&str]) -> Result<Answer, Vec<Reason>> {
    ask(&job_on_the_book("desk", &replay(program).0, before, after, keys), before, after, None)
}

/// The item of our real save, put into a book that stands after this start of the register.
fn and_our_item(after_a_start: &BookSource) -> BookSource {
    let (_, clean, saved) = replay("dhpos");
    let mut book = after_a_start.clone();
    for name in ["KEYSHOP.TBL", "KEYSHOP.IDX"] {
        let changed = (0..saved.files[name].len()).filter(|at| clean.files[name].get(*at) != Some(&saved.files[name][*at]));
        let file = book.files.get_mut(name).expect("file");
        file.resize(saved.files[name].len(), 0);
        changed.for_each(|at| file[at] = saved.files[name][at]);
    }
    book
}

#[test]
fn a_start_at_the_desk_is_right_at_every_number() {
    for id in [
        "254-1",
        "254-2",
        "254-3",
        "254-5",
        "767-1",
        "767-2",
        "9998-1",
        "9998-2",
        "9998-3",
        "round-2-1",
        "round-2-2",
        "round-3-1",
        "round-3-2",
    ] {
        assert_eq!(code(&desk("dhpos", &step(&format!("dhpos-runs-{id}")), &[])), Ok(()), "{id}");
    }
    // Two starts in one visit.
    let two = (step("dhpos-runs-9998-1").0, step("dhpos-runs-9998-3").1);
    assert_eq!(code(&desk("dhpos", &two, &[])), Ok(()));
}

/// The start is real, and so is the item: each of them in a capture of its own.
#[test]
fn our_save_is_right_at_every_number() {
    let add = replay("dhpos").0;
    for id in [
        "254-1",
        "254-2",
        "254-3",
        "254-5",
        "767-1",
        "767-2",
        "9998-1",
        "9998-2",
        "9998-3",
        "round-2-1",
        "round-2-2",
        "round-3-1",
        "round-3-2",
    ] {
        let (before, started) = step(&format!("dhpos-runs-{id}"));
        let good = and_our_item(&started);
        assert_eq!(code(&ask(&add, &before, &good, None)), Ok(()), "{id}");
        let count = |at: usize| started.files[TOTALS][at];
        for (at, other) in [(0, count(0) ^ 1), (1, count(1) ^ 1), (627, count(627) ^ 1), (628, count(628) ^ 1), (79, count(79) ^ 1)] {
            let mut bad = good.clone();
            write(&mut bad, TOTALS, at, &format!("{other:02x}"));
            assert!(ask(&add, &before, &bad, None).is_err(), "{id}: {at}");
        }
        for at in [0, 627] {
            let mut bad = good.clone();
            write(&mut bad, TOTALS, at, &before.files[TOTALS][at..at + 2].iter().map(|b| format!("{b:02x}")).collect::<String>());
            assert!(ask(&add, &before, &bad, None).is_err(), "{id}: no step at {at}");
        }
        // And the undo takes that step back.
        let mut i = add.clone();
        i.parent_sha = check::book_sha(&before.files);
        i.draft = ask(&add, &before, &good, None).expect("add").receipt;
        let undo = undo_of(&i, &before, &good);
        if before.files[SLIP].len() == good.files[SLIP].len() {
            assert_eq!(code(&ask(&undo, &good, &before, Some(&good.files))), Ok(()), "{id}: undo");
        }
    }
}

/// The phone starts the program once, so two more runs are one too many. At the desk they are right.
#[test]
fn our_save_makes_one_run() {
    let before = step("dhpos-runs-9998-1").0;
    let two = step("dhpos-runs-9998-2").1;
    assert!(ask(&replay("dhpos").0, &before, &and_our_item(&two), None).is_err());
    assert_eq!(code(&desk("dhpos", &(before, two), &[])), Ok(()));
}

/// The sign has room for 20 letters. The program writes the last 20 of a longer name, also when the first of them is a space.
#[test]
fn the_sign_holds_the_end_of_a_long_name() {
    for (id, name) in
        [("20", "SAMPLE SHOP MNOPQRST"), ("21", "SAMPLE SHOP MNOPQRSTU"), ("26", "SAMPLE SHOP MNOPQRSTUVWXYZ"), ("space", "SAMPLE SHOP B")]
    {
        let real = step(&format!("dhpos-name-{id}-2"));
        assert_eq!(real.0.files[TOTALS][26..52].trim_ascii_end(), name.as_bytes(), "{id}");
        assert_eq!(code(&desk("dhpos", &real, &[])), Ok(()), "{id}: a start at the desk");
        let add = replay("dhpos").0;
        let mut ours = and_our_item(&real.1);
        assert_eq!(code(&ask(&add, &real.0, &ours, None)), Ok(()), "{id}: our save");
        if name.len() > 20 {
            ours.files.get_mut("POLE.DAT").expect("sign")[20..40].copy_from_slice(&name.as_bytes()[..20]);
            assert!(ask(&add, &real.0, &ours, None).is_err(), "{id}: the first 20 letters");
        }
    }
}

/// A book whose register did not count is a mix of two books: the program never ran on it, or this file did not come back.
#[test]
fn a_save_without_a_run_is_refused() {
    let (add, before, good) = replay("dhpos");
    let still = |from: &BookSource, to: &BookSource| {
        let mut to = to.clone();
        to.files.insert(TOTALS.into(), from.files[TOTALS].clone());
        to
    };
    let refused = Err(format!("side {TOTALS}: a part of this file holds something that this program does not write there"));
    assert_eq!(code(&ask(&add, &before, &still(&before, &good), None)), refused, "add");
    let undo = undo_of(&add, &before, &good);
    assert_eq!(code(&ask(&undo, &good, &before, Some(&good.files))), Ok(()));
    assert_eq!(code(&ask(&undo, &good, &still(&good, &before), Some(&good.files))), refused, "undo");
    let name = before.files["KEYSHOP.TBL"].len();
    assert_eq!(name, good.files["KEYSHOP.TBL"].len());
    let words = String::from_utf8(good.files["KEYSHOP.TBL"][977 * 120..][..24].to_vec()).expect("letters");
    let (edit, from, to) = saves::edit_of("dhpos", "description", words.trim_end(), &"SAMPLE WOOD BOARD"[..words.trim_end().len().min(17)]);
    assert_eq!(code(&ask(&edit, &from, &to, None)), Ok(()));
    assert_eq!(code(&ask(&edit, &from, &still(&from, &to), None)), refused, "edit");
    // A visit can end without a start. But also then the places have to agree.
    assert_eq!(code(&desk("dhpos", &(before.clone(), before.clone()), &[])), Ok(()));
    let mut two = before.clone();
    write(&mut two, TOTALS, 0, "07");
    assert!(code(&desk("dhpos", &(two.clone(), two), &[])).expect_err("two numbers").contains("cannot say: this file counts"));
}

/// The same for a learned program that counts in one place only.
#[test]
fn a_plain_count_has_to_count_too() {
    let (mut add, mut before, mut after) = replay("sccv");
    for (book, n) in [(&mut before, 7), (&mut after, 8)] {
        book.files.insert("RUNS.DAT".into(), vec![1, 2, n, 0]);
    }
    add.map.side_changes.push(contract::SideChange {
        file: "RUNS.DAT".into(),
        kind: contract::SideKind::Counter,
        column: None,
        note: "runs".into(),
    });
    saves::as_another(&mut add, &[&before, &after]);
    let runs = add.files.iter_mut().find(|f| f.file == "RUNS.DAT").expect("listed");
    runs.ranges = serde_json::from_value(json!([{"at": 2, "len": 2, "holds": "count", "what": "runs"}])).expect("range");
    assert_eq!(code(&ask(&add, &before, &after, None)), Ok(()));
    after.files.insert("RUNS.DAT".into(), before.files["RUNS.DAT"].clone());
    assert!(ask(&add, &before, &after, None).is_err());
    assert_eq!(code(&ask(&job_on_the_book("desk", &add, &before, &before, &[]), &before, &before, None)), Ok(()));
}

/// The files of a sale are there or not. One without a byte is there.
#[test]
fn an_empty_file_of_a_sale_is_a_change() {
    let (add, before, good) = replay("dhpos");
    for name in ["KEYSHOP.HR", "FORKED/AKLJHN.FGH"] {
        let with = |book: &BookSource| {
            let mut book = book.clone();
            book.files.insert(name.into(), Vec::new());
            book
        };
        assert_eq!(code(&ask(&add, &with(&before), &with(&good), None)), Ok(()), "{name}");
        for (was, now) in [(before.clone(), with(&good)), (with(&before), good.clone())] {
            assert!(ask(&add, &was, &now, None).is_err(), "{name}: an add");
            let said = code(&desk("dhpos", &(was, now), &["900099"])).expect_err(name);
            assert!(said.contains("with a sale at the desk"), "{name}: {said}");
        }
    }
}

/// A shop that renamed the first of two at its desk, long before it had a phone.
#[test]
fn an_import_brings_a_record_that_nobody_finds_by_name() {
    let (i, clean, _) = replay("camera3");
    let (_, renamed) = step("camera3-same-name-edit");
    let job = job_on_the_book("import", &i, &clean, &renamed, &["23", "24"]);
    let nobody: Value = serde_json::from_str(NOBODY).expect("note");
    assert_eq!(told(ask(&job, &clean, &renamed, None)), (nobody, json!([["23", "24"], [], []])));
    // At the desk it stays as strict as it was, and so does a member who had a key in the book of before.
    assert!(ask(&job_on_the_book("desk", &i, &clean, &renamed, &["23", "24"]), &clean, &renamed, None).is_err());
    let (_, whole) = step("camera3-same-name-edit-organize");
    let job = job_on_the_book("import", &i, &whole, &renamed, &[]);
    assert!(code(&ask(&job, &whole, &renamed, None)).expect_err("had a key").contains("let go of an older record"));
}

/// Nobody knows which of the two numbers is right. The program itself never makes such a book.
#[test]
fn a_book_with_two_numbers_of_runs_is_not_judged() {
    let add = replay("dhpos").0;
    for id in ["dhpos-runs-65534-2", "dhpos-runs-65534-1", "dhpos-runs-32766-1"] {
        let (before, started) = step(id);
        let said = code(&ask(&add, &before, &and_our_item(&started), None)).expect_err("two numbers");
        assert!(said.contains("cannot say: this file counts the runs at more than one place"), "{id}: {said}");
    }
}

/// The first start after a sale prints the totals of the day. No item was sold in our save, so they are those of the sale.
#[test]
fn our_save_is_right_after_a_sale() {
    let add = replay("dhpos").0;
    // The whole save is real. The others have a start and the item out of two captures.
    let (sold, good) = step("dhpos-after-sale-entry");
    assert_eq!(code(&ask(&add, &sold, &good, None)), Ok(()));
    for id in ["dhpos-after-sale-next-day", "dhpos-runs-sale-of-2-2", "dhpos-runs-sale-of-500-2"] {
        let (sold, started) = step(id);
        let mut i = serde_json::to_value(&add).expect("input");
        if id.ends_with("day") {
            i["machineDays"] = json!({"start": "20270101", "end": "20270101"});
        }
        let i = serde_json::from_value(i).expect("input");
        assert_eq!(code(&ask(&i, &sold, &and_our_item(&started), None)), Ok(()), "{id}");
    }
    let files = ["KEYSHOP.HR", "KEYSHOP.KIT", "KEYSHOP.KT1", "FORKED/AKLJHN.FGH"];
    for name in files {
        let mut bad = good.clone();
        bad.files.get_mut(name).expect(name)[7] ^= 1;
        assert!(ask(&add, &sold, &bad, None).is_err(), "{name}");
        bad.files.remove(name);
        assert!(ask(&add, &sold, &bad, None).is_err(), "{name} is gone");
    }
    // Each total on the three pages, one letter of a heading, and the amount that the register keeps.
    for (name, off) in [("NULL1", 0), ("NULL2", 0), (SLIP, 242)] {
        for at in [151, 154, 161, 643, 711, 813, 922, 1348, 1553, 20, 1000] {
            let mut bad = good.clone();
            bad.files.get_mut(name).expect(name)[off + at] ^= 1;
            assert!(ask(&add, &sold, &bad, None).is_err(), "{name} {at}");
        }
    }
    let mut bad = good.clone();
    write(&mut bad, TOTALS, 280, "97");
    assert!(ask(&add, &sold, &bad, None).is_err());
}

/// Invented: the page has a total that no capture shows, as after a sale by card. It may stay, and a new one is not judged.
#[test]
fn a_total_that_nobody_has_seen_may_only_stay() {
    let add = replay("dhpos").0;
    let (mut before, started) = step("dhpos-runs-254-2");
    let mut good = and_our_item(&started);
    let old = before.clone();
    for book in [&mut before, &mut good] {
        for (name, off) in [("NULL1", 0), ("NULL2", 0), (SLIP, 242)] {
            let at = book.files[name][off..].windows(12).position(|w| w == b"CREDIT SALE:").expect("line") + off;
            book.files.get_mut(name).expect(name)[at + 23..at + 27].copy_from_slice(b"9.00");
        }
    }
    assert_eq!(code(&ask(&add, &before, &good, None)), Ok(()));
    assert!(code(&ask(&add, &old, &good, None)).expect_err("new").contains("cannot say"));
}

/// One of the files of a sale is a riddle, so nobody can say that a visit with a sale is right. An import takes the book.
#[test]
fn a_sale_at_the_desk_is_not_judged_and_an_import_brings_it() {
    for id in ["dhpos-runs-254-4", "dhpos-runs-767-3", "dhpos-runs-sale-of-500-1"] {
        let sale = step(id);
        let said = code(&desk("dhpos", &sale, &["900001"])).expect_err(id);
        assert!(said.contains("with a sale at the desk"), "{id}: {said}");
        let job = job_on_the_book("import", &replay("dhpos").0, &sale.0, &sale.1, &["900001"]);
        assert_eq!(code(&ask(&job, &sale.0, &sale.1, None)), Ok(()), "{id}");
    }
}

/// What the answer says about members that nobody finds by name, and about the rows.
fn told(said: Result<Answer, Vec<Reason>>) -> (Value, Value) {
    let a = serde_json::to_value(said.map_err(|e| format!("{} {}", e[0].about, e[0].why)).expect("a yes")).expect("answer");
    let keys = |list: &str| a["rowChanges"][list].as_array().expect("rows").iter().map(|r| r["key"].clone()).collect::<Vec<_>>();
    (a["notInIndex"].clone(), json!([keys("added"), keys("changed"), keys("deleted")]))
}

const NOBODY: &str = r#"[{"file": "SOCIOS.DBF", "key": "24", "index": "SOCIOS01.CDX", "boxes": ["name"]}]"#;

#[test]
fn the_second_of_two_names_stays_without_a_key_when_the_first_is_renamed() {
    let renamed = step("camera3-same-name-edit");
    let nobody: Value = serde_json::from_str(NOBODY).expect("note");
    assert_eq!(told(desk("camera3", &renamed, &["23"])), (nobody, json!([[], ["23"], []])));
    // Later saves of others go on, and they do not say it again. The book is read as a list too.
    let quiet = (renamed.1.clone(), renamed.1.clone());
    assert_eq!(told(desk("camera3", &quiet, &[])), (Value::Null, json!([[], [], []])));
    let i = replay("camera3").0;
    assert_eq!(check::records(&renamed.1, &i.map, &i.files).map_err(|e| e.why).expect("list").len(), 24);
    // The program makes the index anew, and both are there.
    assert_eq!(told(desk("camera3", &step("camera3-same-name-edit-organize"), &[])), (Value::Null, json!([[], [], []])));
}

#[test]
fn a_deletion_gives_the_key_to_the_second_one() {
    let gone = step("camera3-same-name-delete");
    assert_eq!(gone.0.files["SOCIOS01.CDX"], gone.1.files["SOCIOS01.CDX"]);
    assert_eq!(told(desk("camera3", &gone, &["23"])), (Value::Null, json!([[], [], ["23"]])));
    for id in ["camera3-same-name-delete-organize", "camera3-same-name-organize"] {
        assert_eq!(told(desk("camera3", &step(id), &[])), (Value::Null, json!([[], [], []])), "{id}");
    }
}

/// Nobody is gone, so nobody moves up. Two members who stand in each other's place are named.
#[test]
fn a_member_at_another_place_without_a_reason_is_named() {
    let before = replay("camera3").1;
    let mut after = before.clone();
    let d = after.files.get_mut("SOCIOS.DBF").expect("table");
    let (first, second) = d[609..].split_at_mut(300);
    first.swap_with_slice(&mut second[..300]);
    saves::foxpro::index_again(&mut after);
    let key =
        |at: usize| String::from_utf8(before.files["SOCIOS.DBF"][609 + at * 300 + 1..][..5].to_vec()).expect("number").trim().to_owned();
    let (_, rows) = told(desk("camera3", &(before.clone(), after), &[&key(0), &key(1)]));
    assert_eq!(rows, json!([[], [key(0), key(1)], []]));
}

/// A member who had a key, or who is new, does not stay without one.
#[test]
fn nobody_else_stays_without_a_key() {
    let (_, renamed) = step("camera3-same-name-edit");
    let (_, whole) = step("camera3-same-name-edit-organize");
    let lost = desk("camera3", &(whole.clone(), renamed.clone()), &[]);
    assert_eq!(code(&lost), Err("side SOCIOS01.CDX: the index does not lead to every record".into()));
    // The index was broken before the visit, so nobody can say that 24 had no key.
    let mut broken = step("camera3-same-name-edit").0;
    broken.files.get_mut("SOCIOS01.CDX").expect("index").truncate(600);
    assert!(desk("camera3", &(broken.clone(), renamed.clone()), &["23"]).is_err());
    assert_eq!(code(&desk("camera3", &(broken, whole), &["23"])), Ok(()), "made anew");
    // 24 is new here, and the index has only the 23 others.
    let one = replay("camera3-eac-pair-6").1;
    let job = job_on_the_book("desk", &replay("camera3").0, &one, &renamed, &["24", "23"]);
    assert!(ask(&job, &one, &renamed, None).is_err());
}
