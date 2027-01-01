//! Real saves with one more thing wrong. The runner believes the file, so only the check can notice.
mod saves;

use check::{Input, book_sha, check};
use contract::{BookSource, FileProblem};
use saves::{edit_of, replay};
use serde_json::{Value, json};

/// `says` changes what the runner and the map say. The hashes always follow the files.
fn answer(input: &Input, before: &BookSource, after: &BookSource, says: impl Fn(&mut Value)) -> Result<(), &'static str> {
    let mut i = serde_json::to_value(input).expect("input");
    i["parentSha"] = book_sha(&before.files).into();
    i["draft"]["sha"] = book_sha(&after.files).into();
    says(&mut i);
    check(&serde_json::from_value(i).expect("input"), before, after, None).map(drop).map_err(|e| e[0].code)
}

/// One customer comes back from the deleted ones and another one goes, so the number of rows is right.
#[test]
fn an_add_cannot_swap_two_old_customers() {
    let (input, mut parent, mut after) = replay("camera3");
    let start = parent.files["SOCIOS.DBF"].len() - 1 - 22 * 300;
    parent.files.get_mut("SOCIOS.DBF").expect("members")[start] = b'*';
    let rows = |i: &mut Value| (i["draft"]["rowsBefore"], i["draft"]["rowsAfter"]) = (json!(21), json!(22));
    let mut same = after.clone();
    same.files.get_mut("SOCIOS.DBF").expect("members")[start] = b'*';
    assert_eq!(answer(&input, &parent, &same, rows), Ok(()));
    after.files.get_mut("SOCIOS.DBF").expect("members")[start + 300] = b'*';
    assert_eq!(answer(&input, &parent, &after, rows), Err("rows"));
}

/// The sale price of the cash register is a binary number. Minus 3.95 is not 3.95.
#[test]
fn a_price_below_zero_is_not_the_price() {
    let (input, parent, mut after) = replay("dhpos");
    let sale = parent.tables[0].layout.as_ref().expect("layout").columns.iter().find(|c| c.name == "SALE").expect("sale").at as usize;
    let cell = &mut after.files.get_mut("KEYSHOP.TBL").expect("stock")[977 * 120 + sale..][..4];
    assert_eq!(cell, 395i32.to_le_bytes());
    cell.copy_from_slice(&(-395i32).to_le_bytes());
    let bytes = text::raw_hex(cell);
    let says = |i: &mut Value| ["askedBytes", "foundBytes"].iter().for_each(|k| i["draft"][k]["sale"] = json!(bytes));
    assert_eq!(answer(&input, &parent, &after, says), Err("found"));
}

/// The rules of the cash register hold for one layout and one kind of file only.
#[test]
fn another_layout_or_version_of_the_stock_list_is_refused() {
    let (_, mut good, _) = replay("dhpos");
    let layout = good.tables[0].layout.as_mut().expect("layout");
    layout.columns.retain(|c| ["STOCK", "PRICE", "DESC"].contains(&c.name.as_str()));
    assert!(book::read_book(&good).is_ok());
    let layout = json!(good.tables[0].layout);
    let column = |name: &str| layout["columns"].as_array().expect("columns").iter().position(|c| c["name"] == name).expect("column");
    let (stock, price, name) = (column("STOCK"), column("PRICE"), column("DESC"));
    for (place, value) in [
        ("/headerBytes".to_owned(), json!(0)),
        ("/recordBytes".to_owned(), json!(240)),
        (format!("/columns/{stock}/at"), json!(51)),
        (format!("/columns/{stock}/len"), json!(13)),
        (format!("/columns/{stock}/type"), json!("text-nul")),
        (format!("/columns/{price}/at"), json!(25)),
        (format!("/columns/{price}/len"), json!(6)),
        (format!("/columns/{price}/type"), json!("text")),
        (format!("/columns/{name}/len"), json!(23)),
        (format!("/columns/{name}/type"), json!("text-nul")),
        (format!("/columns/{name}/name"), json!("NAME")),
    ] {
        let mut other = layout.clone();
        *other.pointer_mut(&place).expect("place") = value;
        let mut book = good.clone();
        book.tables[0].layout = serde_json::from_value(other).expect("layout");
        let error = book::read_book(&book).expect_err(&place);
        assert_eq!((error.code, &error.detail[..]), (FileProblem::NoLayout, "expected the stock list layout"), "{place}");
    }
    let mut version = good.clone();
    version.files.get_mut("KEYSHOP.TBL").expect("stock")[8] ^= 1;
    let mut shorter = good.clone();
    shorter.files.get_mut("KEYSHOP.TBL").expect("stock").truncate(2000 * 120);
    for book in [version, shorter] {
        assert_eq!(book::read_book(&book).expect_err("another file").code, FileProblem::BadHeader);
    }
}

/// The program sells at the desk. An edit of the name of an item does not change how many are there.
#[test]
fn an_edit_of_an_item_leaves_its_counters_alone() {
    let name = replay("dhpos").0.job.values().expect("values")["description"].clone();
    let (mut input, parent, mut after) = edit_of("dhpos", "description", &name, "SAMPLE WOOD BOARD");
    input.map.side_changes.retain(|s| s.column.as_ref().is_none_or(|c| c == "ONHAND"));
    assert_eq!(answer(&input, &parent, &after, |_| {}), Ok(()));
    let hand = parent.tables[0].layout.as_ref().expect("layout").columns.iter().find(|c| c.name == "ONHAND").expect("on hand").at as usize;
    after.files.get_mut("KEYSHOP.TBL").expect("stock")[977 * 120 + hand] = 1;
    assert_eq!(answer(&input, &parent, &after, |_| {}), Err("side"));
}

/// An item without a price is a heading only when words stand between the marks.
#[test]
fn an_empty_heading_is_an_item_without_a_price() {
    let (_, mut parent, _) = replay("dhpos");
    let item = &mut parent.files.get_mut("KEYSHOP.TBL").expect("stock")[955 * 120..956 * 120];
    item[..24].copy_from_slice(b"-----------><-----------");
    item[24..31].fill(b' ');
    assert_eq!(book::read_book(&parent).expect_err("no price").at, Some(955 * 120 + 24));
}
