//! The inputs of the second review, one test for each of its findings about this crate. Every one of them was accepted, or
//! stopped the program, before the checker asked for a proof of every file. Finding 21 is about the older checker in spikes/2c,
//! and 22 about the learner: its test is in crates/finder/tests/saved.rs.
#[path = "../../../tests/books/sample.rs"]
mod sample;
mod saves;

use check::{Input, Reason};
use contract::{BookSource, FormMap, SideChange, SideKind};
use saves::{DAY, ask, edited, foxpro::index_again, replay, undo_of};
use serde_json::json;

const INDEX: &str = "CVICLI1.NTX";
const TABLE: &str = "CVBCLIEN.DBF";
const DISKS: &str = "DISKNRS.DBF";

type Said = Result<(), &'static str>;

fn code(said: Result<check::Answer, Vec<Reason>>) -> Said {
    said.map(drop).map_err(|e| e[0].code)
}

fn phone(i: &Input, before: &BookSource, after: &BookSource) -> Said {
    code(ask(i, before, after, None))
}

/// The same two books as a visit at the desk or as an import. `keys` are the rows that changed.
fn away(kind: &str, i: &Input, before: &BookSource, after: &BookSource, keys: &[&str]) -> Said {
    code(ask(&saves::job_on_the_book(kind, i, before, before, keys), before, after, None))
}

fn records(map: &FormMap, book: &BookSource) -> Result<usize, &'static str> {
    check::records(book, map, &[]).map(|r| r.len()).map_err(|e| e.code)
}

fn file<'a>(book: &'a mut BookSource, name: &str) -> &'a mut Vec<u8> {
    book.files.get_mut(name).expect("file")
}

#[test]
fn finding_01_an_index_that_was_not_there() {
    let (i, mut before, mut after) = replay("sccv");
    *file(&mut after, INDEX) = before.files.remove(INDEX).expect("index");
    assert_eq!(phone(&i, &before, &after), Err("file"));
    for kind in ["desk", "import"] {
        assert_eq!(away(kind, &i, &before, &after, &["23"]), Err("file"), "{kind}");
    }
    let new = |mut book: BookSource| {
        book.files.insert("SAMPLE.NDX".into(), vec![1, 2, 3]);
        book
    };
    let (i, before, after) = replay("sccv");
    assert_eq!(phone(&i, &before, &new(after.clone())), Err("file"));
    let undo = undo_of(&i, &before, &after);
    assert_eq!(code(ask(&undo, &after, &new(before), Some(&after.files))), Err("file"));
    let (i, before, after) = edited();
    assert_eq!(phone(&i, &before, &new(after)), Err("file"));
}

#[test]
fn finding_02_an_index_that_is_missing_in_both_books() {
    let (i, mut before, mut after) = replay("sccv");
    before.files.remove(INDEX);
    after.files.remove(INDEX);
    assert_eq!(phone(&i, &before, &after), Err("file"));
    assert_eq!(records(&i.map, &after), Err("file"));
}

#[test]
fn finding_03_a_broken_foxpro_index() {
    let (i, mut before, mut after) = replay("camera3");
    let good = after.clone();
    file(&mut before, "SOCIOS02.CDX")[0] = 1;
    file(&mut after, "SOCIOS02.CDX")[0] = 1;
    assert_eq!(phone(&i, &before, &after), Err("side"));
    // The index by number becomes a copy of the one by name.
    let mut copy = good.clone();
    *file(&mut copy, "SOCIOS02.CDX") = good.files["SOCIOS01.CDX"].clone();
    assert!(phone(&i, &before, &copy).is_err());
    assert!(phone(&i, &replay("camera3").1, &copy).is_err());
}

#[test]
fn finding_04_a_free_place_on_top_of_a_used_one() {
    let (i, mut before, mut after) = replay("sccv");
    for book in [&mut before, &mut after] {
        file(book, INDEX).copy_within(1026..1028, 1100);
    }
    assert_eq!(phone(&i, &before, &after), Err("side"));
    assert!(records(&i.map, &after).is_err());
}

#[test]
fn finding_05_the_second_of_two_equal_names_has_no_entry() {
    let (i, _, mut before) = replay("camera3");
    let d = &before.files["SOCIOS.DBF"];
    let (start, width) = (usize::from(d[8]) + 256 * usize::from(d[9]), usize::from(d[10]) + 256 * usize::from(d[11]));
    let name = |row: usize| start + row * width + 6..start + row * width + 6 + 33;
    let first = d[name(0)].to_vec();
    file(&mut before, "SOCIOS.DBF")[name(1)].copy_from_slice(&first);
    index_again(&mut before);
    // The first one gets another name. The index forgets that the second one is there.
    let mut after = before.clone();
    file(&mut after, "SOCIOS.DBF")[name(0)][..8].copy_from_slice(b"ABELARDA");
    index_again(&mut after);
    let key = |row: usize| String::from_utf8(before.files["SOCIOS.DBF"][start + row * width + 1..][..5].to_vec()).expect("number");
    let first_key = key(0);
    let keys = [first_key.trim()];
    assert_eq!(away("desk", &i, &before, &after, &keys), Ok(()), "a good index names them both");
    let mut lost = after.clone();
    let mut without = after.clone();
    // An index of a book in which the second one has the first one's new name knows only one of them.
    let new = without.files["SOCIOS.DBF"][name(0)].to_vec();
    file(&mut without, "SOCIOS.DBF")[name(1)].copy_from_slice(&new);
    index_again(&mut without);
    *file(&mut lost, "SOCIOS01.CDX") = without.files["SOCIOS01.CDX"].clone();
    assert_eq!(away("desk", &i, &before, &lost, &keys), Err("side"));
    assert_eq!(records(&i.map, &lost), Err("side"));
}

#[test]
fn finding_06_an_index_that_nobody_can_read_or_that_stayed_old() {
    let (i, before, mut after) = replay("kiosk-1");
    *file(&mut after, "KUNDEN.IDX") = before.files["KUNDEN.IDX"].clone();
    file(&mut after, "KUNDEN.IDX")[0] ^= 1;
    assert_eq!(phone(&i, &before, &after), Err("index"));
    let (i, before, mut after) = replay("marjan-1-plain");
    *file(&mut after, "DISKNR.NTX") = before.files["DISKNR.NTX"].clone();
    assert_eq!(phone(&i, &before, &after), Err("side"));
}

#[test]
fn finding_07_an_undo_on_top_of_a_broken_stock_index() {
    let (add, before, mut after) = replay("dhpos");
    let undo = undo_of(&add, &before, &after);
    let published = after.clone();
    assert_eq!(code(ask(&undo, &after, &before, Some(&published.files))), Ok(()));
    assert_eq!(std::mem::take(&mut file(&mut after, "KEYSHOP.IDX")[976]), 3);
    assert_eq!(code(ask(&undo, &after, &before, Some(&published.files))), Err("side"));
}

#[test]
fn finding_08_an_undo_with_two_equal_lines() {
    let (add, before, published) = replay("marjan-1-plain");
    let undo = undo_of(&add, &before, &published);
    let line = |words: &[u8; 5]| [b" ".as_slice(), words, b" 1 "].concat();
    // Three old lines are gone, then another diskette came, and then one with the number that the add gave.
    let list = &published.files[DISKS];
    let own = list[list.len() - 1 - 9..list.len() - 1].to_vec();
    let rewrite = |book: &mut BookSource, lines: Vec<Vec<u8>>| {
        let list = file(book, DISKS);
        let start = usize::from(list[8]);
        list.truncate(start);
        list[4] = lines.len() as u8;
        list.extend(lines.concat());
        list.push(0x1a);
        saves::disks_again(book);
    };
    let start = usize::from(list[8]);
    let old: Vec<Vec<u8>> = list[start..list.len() - 1].chunks(9).skip(3).map(<[u8]>::to_vec).collect();
    let (mut head, mut undone) = (published.clone(), before);
    rewrite(&mut head, [old.clone(), vec![line(b"S9999"), own]].concat());
    rewrite(&mut undone, [old, vec![line(b"S9999")]].concat());
    assert_eq!(code(ask(&undo, &head, &undone, Some(&published.files))), Err("undo"));
}

/// An add that put one byte at the end of a file that nobody reads: the undo of it, the book before it and the one it left.
fn with_a_counter() -> (Input, BookSource, BookSource) {
    let (mut add, mut before, mut published) = replay("sccv");
    before.files.insert("COUNT.DAT".into(), vec![1, 2]);
    published.files.insert("COUNT.DAT".into(), vec![1, 2, 3]);
    add.map.side_changes.push(SideChange { file: "COUNT.DAT".into(), kind: SideKind::Counter, column: None, note: "a counter".into() });
    saves::as_another(&mut add, &[&before, &published]);
    add.parent_sha = check::book_sha(&before.files);
    add.draft = ask(&add, &before, &published, None).expect("the add").receipt;
    (undo_of(&add, &before, &published), before, published)
}

#[test]
fn finding_09_an_undo_keeps_the_last_byte_of_a_later_job() {
    let (undo, before, published) = with_a_counter();
    let mut head = published.clone();
    file(&mut head, "COUNT.DAT").push(4);
    let with = |bytes: &[u8]| {
        let mut undone = before.clone();
        *file(&mut undone, "COUNT.DAT") = bytes.to_vec();
        code(ask(&undo, &head, &undone, Some(&published.files)))
    };
    assert_eq!(with(&[1, 2, 3]), Err("side"));
    assert_eq!(with(&[1, 2]), Err("side"));
    assert_eq!(with(&[1, 2, 4]), Ok(()));
}

/// The later job wrote over what the add had put there. Nobody can say any more which byte was whose.
#[test]
fn an_undo_of_a_file_that_was_written_over_goes_to_the_shop() {
    let (undo, before, published) = with_a_counter();
    let mut head = published.clone();
    *file(&mut head, "COUNT.DAT") = vec![9, 2, 3, 4];
    for bytes in [&[1, 2][..], &[9, 2, 4], &[9, 2, 3, 4]] {
        let mut undone = before.clone();
        *file(&mut undone, "COUNT.DAT") = bytes.to_vec();
        assert_eq!(code(ask(&undo, &head, &undone, Some(&published.files))), Err("undo"), "{bytes:?}");
    }
}

#[test]
fn finding_10_a_row_with_a_mark_that_does_not_exist() {
    let (i, before, mut after) = replay("marjan-1-plain");
    assert_eq!(std::mem::replace(&mut file(&mut after, DISKS)[328], b'!'), b' ');
    assert_eq!(phone(&i, &before, &after), Err("file"));
}

#[test]
fn finding_11_the_text_of_an_old_record_in_a_table_that_nobody_described() {
    let (mut i, mut before, mut after) = replay("sccv");
    let more = sample::mixed();
    for book in [&mut before, &mut after] {
        book.files.insert("OTHER.DBF".into(), more.files["SAMPLE.DBF"].clone());
        book.files.insert("OTHER.DBT".into(), more.files["SAMPLE.DBT"].clone());
    }
    i.map.side_changes.push(SideChange { file: "OTHER.DBT".into(), kind: SideKind::Memo, column: None, note: "texts".into() });
    saves::as_another(&mut i, &[&before, &after]);
    assert_eq!(phone(&i, &before, &after), Ok(()));
    assert_eq!(std::mem::replace(&mut file(&mut after, "OTHER.DBT")[512], b'X'), b's');
    assert_eq!(phone(&i, &before, &after), Err("rows"));
}

#[test]
fn finding_12_a_visit_that_changes_the_head_or_a_deleted_row() {
    let (i, before, after) = replay("sccv");
    for (at, byte, said) in [(0, 0xf5, "side"), (15, 1, "file")] {
        let mut other = after.clone();
        file(&mut other, TABLE)[at] = byte;
        assert_eq!(away("desk", &i, &before, &other, &["23"]), Err(said), "byte {at}");
    }
    // The last old customer was deleted before the visit.
    let gone = |book: &BookSource, letter: u8| {
        let mut book = book.clone();
        let row = &mut file(&mut book, TABLE)[418 + 21 * 178..][..178];
        (row[0], row[7]) = (b'*', letter);
        book
    };
    assert_eq!(away("desk", &i, &gone(&before, b'A'), &gone(&after, b'A'), &["23"]), Ok(()));
    assert!(away("desk", &i, &gone(&before, b'A'), &gone(&after, b'B'), &["23"]).is_err());
}

#[test]
fn finding_13_a_visit_that_breaks_a_table_that_nobody_described() {
    let (i, before, mut after) = replay("sccv");
    file(&mut after, "CVBFORNE.DBF")[4] = 255;
    assert_eq!(away("desk", &i, &before, &after, &["23"]), Err("file"));
    assert_eq!(away("import", &i, &before, &after, &["23"]), Err("file"));
    let (i, before, mut after) = replay("marjan-1-plain");
    let contract::Proof::Add { typed, .. } = &i.draft.proof else { panic!("an add") };
    let key = typed.file_row_key.clone();
    assert_eq!(away("desk", &i, &before, &after, &[&key]), Ok(()));
    file(&mut after, DISKS).push(0x63);
    assert_eq!(away("desk", &i, &before, &after, &[&key]), Err("file"));
}

#[test]
fn finding_14_a_number_of_rows_that_is_too_large() {
    let (add, before, after) = replay("sccv");
    let mut undo = undo_of(&add, &before, &after);
    let receipt = &mut undo.undoes.as_mut().expect("undo").receipt;
    let contract::Proof::Add { typed, .. } = &mut receipt.proof else { panic!("an add") };
    (typed.rows_before, typed.rows_after) = (u32::MAX, 0);
    assert!(ask(&undo, &after, &before, Some(&after.files)).is_err());
}

#[test]
fn finding_15_a_new_customer_in_the_place_of_a_deleted_one() {
    let (i, mut before, after) = replay("sccv");
    // Row 22 is deleted, and the program gives its place to customer 23.
    let (row, end) = (418 + 21 * 178, 418 + 22 * 178);
    let old = before.files[TABLE][row..end].to_vec();
    file(&mut before, TABLE)[row] = b'*';
    let mut again = before.clone();
    let new = after.files[TABLE][end..end + 178].to_vec();
    file(&mut again, TABLE)[row..end].copy_from_slice(&new);
    let index = file(&mut again, INDEX);
    let at = index.windows(5).rposition(|w| w == b"00022").expect("entry");
    index[at + 4] = b'3';
    assert_eq!(old[1..6], *b"   22");
    let (mut said, count) = (serde_json::to_value(&i).expect("input"), 21);
    (said["draft"]["rowsBefore"], said["draft"]["rowsAfter"]) = (json!(count), json!(count + 1));
    let i: Input = serde_json::from_value(said).expect("input");
    assert_eq!(before.files[TABLE][1..4], [26, 12, 30]);
    assert_eq!(phone(&i, &before, &again), Err("day"), "the head has the day from before");
    file(&mut again, TABLE)[1..4].copy_from_slice(&[26, 12, 31]);
    assert_eq!(DAY, "20261231");
    assert_eq!(phone(&i, &before, &again), Ok(()));
}

#[test]
fn finding_16_a_day_that_the_year_2100_does_not_have() {
    let (mut i, before, mut after) = replay("sccv");
    let days = i.machine_days.as_mut().expect("days");
    (days.start, days.end) = ("21000228".into(), "21000301".into());
    for (head, good) in [([0, 2, 28], true), ([0, 2, 29], false), ([0, 3, 1], true)] {
        file(&mut after, TABLE)[1..4].copy_from_slice(&head);
        assert_eq!(away("desk", &i, &before, &after, &["23"]).is_ok(), good, "{head:?}");
    }
}

#[test]
fn finding_17_an_import_with_a_number_that_does_not_fit_its_column() {
    let before = sample::mixed();
    let mut i = replay("sccv").0;
    i.map.boxes.retain(|b| b.key == "name");
    i.map.boxes[0].column = "NAME".into();
    i.map.boxes[0].max_bytes = 6;
    (i.map.file, i.map.key_column, i.map.program_id) = (sample::DBF.into(), "ID".into(), "sample".into());
    i.map.side_changes = vec![sample::allow(sample::DBF, SideKind::Header)];
    saves::as_another(&mut i, &[&before]);
    // The column is three signs wide and has no decimals.
    for (number, said) in [(b" 24", Ok(())), (b"1.5", Err("key"))] {
        let mut after = before.clone();
        let table = file(&mut after, sample::DBF);
        let end = table.len() - 1;
        table.splice(end..end, [b" ".as_slice(), number, b"AL              "].concat());
        table[4] = 3;
        let key = String::from_utf8_lossy(number).trim().to_owned();
        assert_eq!(away("import", &i, &before, &after, &[&key]), said, "{key}");
    }
}

#[test]
fn finding_18_a_minus_in_a_postcode() {
    let (i, _, mut book) = replay("sccv");
    let read = |book: &BookSource| check::records(book, &i.map, &[]).expect("records").pop().expect("customer 23");
    assert_eq!(read(&book).values["postcode"], "13010000");
    let row = 418 + 22 * 178;
    let at = row + book.files[TABLE][row..].windows(8).position(|w| w == b"13010000").expect("postcode");
    file(&mut book, TABLE)[at..at + 8].copy_from_slice(b"      -1");
    let last = read(&book);
    assert!(!last.values.contains_key("postcode") && last.unread == ["postcode"], "{last:?}");
}

#[test]
fn finding_19_an_index_does_not_teach_its_own_letters() {
    let (i, _, book) = replay("marjan-1-plain");
    assert_eq!(check::records(&book, &i.map, &i.files).expect("records").len(), 23);
    // The real one, with an accent that no fixed rule of ours explains, and then with any other sign in its place.
    let (i, _, mut book) = replay("marjan-1");
    assert_eq!(std::mem::replace(&mut file(&mut book, "PROGNAME.NTX")[1649], b'!'), 0x89);
    assert!(check::records(&book, &i.map, &i.files).is_err());
}

#[test]
fn finding_20_one_byte_behind_the_last_page() {
    let (i, before, mut after) = replay("sccv");
    file(&mut after, INDEX).push(1);
    assert_eq!(phone(&i, &before, &after), Err("side"));
}
