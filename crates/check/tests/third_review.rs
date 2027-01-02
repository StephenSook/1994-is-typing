//! The inputs of the third review, one test for each of its findings about this crate. On the checker of that review every one
//! of them failed. The findings about a helper that is no longer in the product are left out, and the one about memos is in crates/dbf.
mod saves;

use check::{Answer, Input, Reason};
use contract::{BookSource, SideChange, SideKind};
use saves::foxpro::{index_again, index_picked};
use saves::{DAY, ask, edit_of, job_on_the_book, replay, undo_of};
use serde_json::json;

type Said = Result<(), &'static str>;

fn code(said: Result<Answer, Vec<Reason>>) -> Said {
    said.map(drop).map_err(|e| e[0].code)
}

fn file<'a>(book: &'a mut BookSource, name: &str) -> &'a mut Vec<u8> {
    book.files.get_mut(name).expect("file")
}

fn say(i: &Input, before: &BookSource, after: &BookSource) -> Said {
    code(ask(i, before, after, None))
}

const MEMBERS: &str = "SOCIOS.DBF";
/// The head of this table, the length of a row, and the place of the name in it.
const HEAD: usize = 609;
const WIDTH: usize = 300;
const NAME: std::ops::Range<usize> = 6..39;

/// The list by name has each name once. Here it says that this record holds the name that several have.
fn held_by(book: &BookSource, holder: u64) -> BookSource {
    let mut book = book.clone();
    index_picked(&mut book, <[u8]>::to_vec, |keys| {
        let name = keys.iter().find(|(_, record)| *record == holder).expect("holder").0.clone();
        keys.retain(|(key, record)| *key != name || *record == holder);
        keys.dedup_by(|a, b| a.0 == b.0);
    });
    book
}

/// The byte that says in the real index which record holds the name of 23 and 24.
const HOLDER: usize = 2614;

/// 23 holds the name that 24 has too. The new one may not take it away.
#[test]
fn h1_an_older_member_keeps_its_place_in_the_index() {
    let stolen = |good: &BookSource| {
        let mut book = good.clone();
        assert_eq!(std::mem::replace(&mut file(&mut book, "SOCIOS01.CDX")[HOLDER], 24), 23);
        book
    };
    let (i, before, good) = replay("camera3-eac-pair-2");
    assert_eq!(say(&i, &before, &good), Ok(()));
    assert_eq!(say(&i, &before, &stolen(&good)), Err("side"), "add");
    for kind in ["desk", "import"] {
        let job = job_on_the_book(kind, &i, &before, &before, &["24"]);
        assert_eq!(say(&job, &before, &good), Ok(()), "{kind}");
        assert_eq!(say(&job, &before, &stolen(&good)), Err("side"), "{kind}");
    }
    // The address of 24 changes, and both names stay where they are.
    let (i, before, good) = edit_of("camera3-eac-pair-2", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9");
    assert_eq!(say(&i, &before, &good), Ok(()));
    assert_eq!(say(&i, &before, &stolen(&good)), Err("side"), "edit");
}

/// The same add once more, with the next number.
fn once_more(add: &Input, before: &BookSource) -> (Input, BookSource) {
    let mut after = before.clone();
    let members = file(&mut after, MEMBERS);
    members[4] += 1;
    let number = members[4];
    let end = members.len() - 1;
    let mut row = members[end - WIDTH..end].to_vec();
    row[1..6].copy_from_slice(format!("{number:>5}").as_bytes());
    members.splice(end..end, row);
    let after = held_by(&after, 23);
    let mut v = serde_json::to_value(add).expect("input");
    for key in ["changedRowKey", "fileRowKey", "screenRowKey"] {
        v["draft"][key] = json!(number.to_string());
    }
    (v["draft"]["rowsBefore"], v["draft"]["rowsAfter"]) = (json!(number - 1), json!(number));
    v["parentSha"] = json!(check::book_sha(&before.files));
    let mut add: Input = serde_json::from_value(v).expect("the add");
    add.draft = ask(&add, before, &after, None).expect("the next add").receipt;
    (add, after)
}

/// 23, 24 and 25 have one name. 25 was added last, and the undo of it gives the name to nobody else.
#[test]
fn h1_an_undo_leaves_the_name_with_the_member_that_has_it() {
    let (add, _, book) = replay("camera3");
    let (add, before) = once_more(&add, &book);
    let (add, published) = once_more(&add, &before);
    let undo = undo_of(&add, &before, &published);
    let said = |book: &BookSource| code(ask(&undo, &published, book, Some(&published.files)));
    assert_eq!(said(&before), Ok(()));
    assert_eq!(said(&held_by(&before, 24)), Err("side"));
}

const PRICES: &str = "PRECOS.DBF";

/// The list of prices is no table of the form, and a visit could change it without a word.
#[test]
fn h2_a_visit_names_every_row_that_it_changed() {
    let (_, _, before) = replay("camera3-eac-pair-2");
    let (i, ..) = replay("camera3-eac-pair-2");
    let priced = |price: &[u8; 8]| {
        let mut book = before.clone();
        let cell = &mut file(&mut book, PRICES)[275..283];
        assert_eq!(cell, b" 2500.00");
        cell.copy_from_slice(price);
        book
    };
    let visit = |after: &BookSource, keys: &[&str]| ask(&job_on_the_book("desk", &i, &before, &before, keys), &before, after, None);
    let new = priced(b" 9500.00");
    assert_eq!(code(visit(&new, &[])), Err("draft"), "the receipt says that nothing changed");
    for bad in [b"********", b"  95o.00", b" 95 0.00", b" 95.0.00"] {
        assert_eq!(code(visit(&priced(bad), &["1"])), Err("field"), "{bad:?}");
    }
    let answer = visit(&new, &["1"]).expect("the visit");
    let [price] = &answer.row_changes.changed[..] else { panic!("one row") };
    let held = |side: &Option<contract::Vals>| side.as_ref().expect("side")["PRECO_24H"].trim().to_owned();
    assert_eq!((price.file.as_str(), held(&price.before), held(&price.after)), (PRICES, "2500.00".into(), "9500.00".into()));
    assert_eq!(answer.records.changed[0].other, ["PRECO_24H"]);
}

/// A line that is new, one that is deleted, and a table that the program made smaller.
#[test]
fn h2_a_visit_names_new_and_lost_rows_of_every_table() {
    let (i, _, book) = replay("sccv");
    let with = |all: &[&str]| {
        let mut book = book.clone();
        book.files.insert("LINES.DBF".into(), lines(all));
        book
    };
    let before = with(&["ONE", "TWO", "THREE"]);
    let mut i = job_on_the_book("desk", &i, &before, &before, &[]);
    let rule = SideChange { file: "LINES.DBF".into(), kind: SideKind::Counter, column: None, note: "lines".into() };
    i.map.side_changes.push(rule);
    saves::as_another(&mut i, &[&before]);
    let rows = |after: &BookSource, keys: &[&str]| {
        let mut v = serde_json::to_value(&i).expect("input");
        v["draft"]["changedRowKeys"] = json!(keys);
        let i: Input = serde_json::from_value(v).expect("visit");
        let all = ask(&i, &before, after, None).expect("the visit").row_changes;
        [all.added, all.changed, all.deleted].map(|list| list.iter().map(|r| r.key.clone()).collect::<Vec<_>>().join(" "))
    };
    assert_eq!(rows(&with(&["ONE", "TWO", "THREE", "FOUR"]), &["4"]), ["4", "", ""]);
    let mut gone = before.clone();
    file(&mut gone, "LINES.DBF")[65 + 9] = b'*';
    assert_eq!(rows(&gone, &["2"]), ["", "", "2"]);
    // The first line is gone for good. Each place has another line now, and the last place has none.
    assert_eq!(rows(&with(&["TWO", "THREE"]), &["1", "2", "3"]), ["", "1 2", "3"]);
}

/// The name of the shop stands in two files of the cash register that the program writes with every save.
#[test]
fn h3_the_name_of_the_shop_stays() {
    let (i, before, good) = replay("dhpos");
    let visit = job_on_the_book("desk", &i, &before, &before, &["900099"]);
    assert_eq!(say(&visit, &before, &good), Ok(()));
    for name in ["KEYSHOP.POS", "POLE.DAT"] {
        let mut other = good.clone();
        let data = file(&mut other, name);
        let at = data.windows(11).position(|w| w == b"SAMPLE SHOP").expect("the name");
        data[at..at + 6].copy_from_slice(b"CLOSED");
        assert_eq!(say(&i, &before, &other), Err("side"), "{name}");
        assert_eq!(say(&visit, &before, &other), Err("side"), "{name} at the desk");
    }
}

/// The same undo after this many later revisions.
fn later(undo: &Input, more: u32) -> Input {
    let mut v = serde_json::to_value(undo).expect("input");
    v["parentRev"] = json!(1 + more);
    v["draft"]["parentRev"] = json!(1 + more);
    v["job"]["expectedHead"] = json!(1 + more);
    serde_json::from_value(v).expect("input")
}

#[test]
fn h3_an_undo_keeps_a_new_name_of_the_shop() {
    let (i, before, published) = replay("dhpos");
    let undo = later(&undo_of(&i, &before, &published), 1);
    let named = |book: &BookSource| {
        let mut book = book.clone();
        file(&mut book, "KEYSHOP.POS")[26..37].copy_from_slice(b"SECOND SHOP");
        book
    };
    let said = |undone: &BookSource| code(ask(&undo, &named(&published), undone, Some(&published.files)));
    assert_eq!(said(&named(&before)), Ok(()));
    assert_eq!(said(&before), Err("side"));
}

/// A table with one column of text and these lines.
fn lines(all: &[&str]) -> Vec<u8> {
    let mut d = vec![3, 126, 12, 31, all.len() as u8, 0, 0, 0, 65, 0, 9, 0];
    d.resize(32, 0);
    let mut column = [0; 32];
    column[..4].copy_from_slice(b"TEXT");
    (column[11], column[16]) = (b'C', 8);
    d.extend(column);
    d.push(13);
    all.iter().for_each(|line| d.extend(format!(" {line:<8}").bytes()));
    d.push(26);
    d
}

/// Somebody deleted the line of the add and wrote the same words again. The checker sees only the books of the add and of the
/// head, and they look as if nothing had happened.
#[test]
fn h4_an_undo_takes_no_later_line_out_of_another_table() {
    let (mut add, mut before, mut published) = replay("sccv");
    before.files.insert("LINES.DBF".into(), lines(&["BASE"]));
    published.files.insert("LINES.DBF".into(), lines(&["BASE", "PAID"]));
    add.map.side_changes.push(SideChange { file: "LINES.DBF".into(), kind: SideKind::Counter, column: None, note: "lines".into() });
    saves::as_another(&mut add, &[&before, &published]);
    add.parent_sha = check::book_sha(&before.files);
    add.draft = ask(&add, &before, &published, None).expect("the add").receipt;
    let undo = undo_of(&add, &before, &published);
    let said = |undo: &Input| code(ask(undo, &published, &before, Some(&published.files)));
    assert_eq!(said(&undo), Ok(()), "nothing came after the add");
    assert_eq!(said(&later(&undo, 2)), Err("undo"), "two visits came after it");
}

/// No real save of this program shows that it counts films while somebody corrects an address.
#[test]
fn m1_an_edit_moves_no_counter() {
    let (i, before, good) = edit_of("camera3", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9");
    let mut counted = good.clone();
    assert_eq!(std::mem::replace(&mut file(&mut counted, MEMBERS)[7497], b'1'), b'0');
    assert_eq!(say(&i, &before, &good), Ok(()));
    assert_eq!(say(&i, &before, &counted), Err("counter"));
}

/// The side copy can be the very book from before the add. Its head has the day of an older save.
#[test]
fn m3_an_undo_right_after_the_add_gives_the_old_book_back() {
    for id in ["sccv", "alankar", "camera3"] {
        let (add, before, published) = replay(id);
        let mut undo = undo_of(&add, &before, &published);
        undo.machine_days = Some(check::MachineDays { start: DAY.into(), end: DAY.into() });
        assert_ne!(before.files[&add.map.file][1..4], published.files[&add.map.file][1..4], "{id}");
        assert_eq!(code(ask(&undo, &published, &before, Some(&published.files))), Ok(()), "{id}");
        // A day that is still to come is no day of an older save.
        let mut wrong = before.clone();
        file(&mut wrong, &add.map.file)[1] = 127;
        assert_eq!(code(ask(&undo, &published, &wrong, Some(&published.files))), Err("day"), "{id}");
        // After a later job the book is made again, and that writes the day of the machine.
        assert_eq!(code(ask(&later(&undo, 1), &published, &before, Some(&published.files))), Err("day"), "{id}");
    }
}

/// 24 had no key because of 23. Now it gets the name of member 1, and the person hears that it is again not the first.
#[test]
fn m4_another_holder_is_another_note() {
    let (i, before, mut after) = edit_of("camera3-eac-pair-2", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 7");
    let members = file(&mut after, MEMBERS);
    let name = members[HEAD..][NAME].to_vec();
    members[HEAD + 23 * WIDTH..][NAME].copy_from_slice(&name);
    index_again(&mut after);
    let words = String::from_utf8(name).expect("letters").trim().to_owned();
    let mut v = serde_json::to_value(&i).expect("input");
    v["job"]["values"] = json!({ "name": words });
    for k in ["asked", "found", "screenReadback"] {
        v["draft"][k] = json!({ "name": words });
    }
    for k in ["askedBytes", "foundBytes"] {
        v["draft"][k] = json!({ "name": text::raw_hex(words.as_bytes()) });
    }
    let i: Input = serde_json::from_value(v).expect("edit");
    let notes = ask(&i, &before, &after, None).expect("the edit").not_in_index;
    assert_eq!(notes.iter().map(|n| (n.key.as_str(), n.same_as.as_deref())).collect::<Vec<_>>(), [("24", Some("1"))]);
}
