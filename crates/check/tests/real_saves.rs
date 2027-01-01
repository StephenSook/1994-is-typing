mod saves;

use check::{Input, book_sha, check};
use contract::BookSource;
use saves::{edited, replay, whole_book};

const STOCK: &str = "KEYSHOP.TBL";
const NEW: usize = 977 * 120;

#[test]
fn every_real_save_is_accepted() {
    for id in ["sccv", "alankar", "camera3", "dhpos"].into_iter().chain(FLUXO).chain(MARJAN_PLAIN) {
        let (input, parent, after) = replay(id);
        let answer = check(&input, &parent, &after, None).expect(id);
        assert_eq!(answer.receipt, input.draft);
        assert_eq!(answer.unchanged, answer.diff.rows_before);
        assert_eq!(answer.row_changes.added.len(), 1);
        assert!(answer.row_changes.changed.is_empty() && answer.row_changes.deleted.is_empty());
    }
}

#[test]
fn one_item_added_other_bytes_same() {
    let (input, parent, after) = replay("dhpos");
    let a = book::read_book(&parent).expect("starting stock");
    let b = book::read_book(&after).expect("saved stock");
    assert_eq!(a.tables[0].rows.len(), 2000);
    assert!(a.tables[0].rows[976].deleted);
    for place in [553, 669, 765] {
        let heading = &a.tables[0].rows[place - 1];
        assert!(!heading.deleted);
        assert_eq!(heading.values["PRICE"], "");
    }
    let diff = book::compare(&a, &b, &input.map.side_changes);
    assert!(diff.refused.is_empty() && diff.changed.is_empty() && diff.deleted.is_empty());
    assert_eq!((diff.rows_before, diff.rows_after), (733, 734));
    assert_eq!(diff.added.len(), 1);
    assert_eq!(diff.side.iter().map(|s| &s.file).collect::<Vec<_>>(), input.draft.other_files_changed.iter().collect::<Vec<_>>());
    let change = &diff.added[0];
    assert_eq!((change.row_number, change.key.as_str()), (977, "900099"));
    let row = change.after.as_ref().expect("new item");
    assert_eq!((&row["PRICE"][..], &row["SALE"][..], &row["CATEGORY"][..]), ("4.50", "3.95", "0"));
    let cup = &b.tables[0].rows[954].values;
    assert_eq!((&cup["SALE"][..], &cup["ONHAND"][..]), ("1.50", "4.000"));
}

// A bad save must still fail when the runner knows its hash and lists the changed files.
#[track_caller]
fn refused(input: &Input, before: &BookSource, after: &BookSource) -> &'static str {
    let mut i = input.clone();
    i.draft.sha = book_sha(&after.files);
    i.draft.other_files_changed = after
        .files
        .iter()
        .filter(|(name, bytes)| **name != i.map.file && before.files.get(*name) != Some(bytes))
        .map(|(name, _)| name.clone())
        .collect();
    let Err(error) = check(&i, before, after, None) else { panic!("changed book accepted") };
    assert_ne!(error[0].code, "draft");
    error[0].code
}

#[test]
fn one_changed_byte_in_a_real_save_is_refused() {
    let plain = MARJAN.map(|id| format!("{id}-plain"));
    for id in ["sccv", "alankar", "camera3"].into_iter().chain(FLUXO).chain(plain.iter().map(String::as_str)) {
        let (input, parent, mut after) = replay(id);
        check(&input, &parent, &after, None).expect(id);
        let table = after.files.get_mut(&input.map.file).expect("table");
        let at = table.windows(6).rposition(|w| w.eq_ignore_ascii_case(b"SAMPLE")).expect("new sample");
        table[at] ^= 1;
        refused(&input, &parent, &after);
    }
    let (input, parent, mut after) = replay("dhpos");
    check(&input, &parent, &after, None).expect("unchanged capture");
    for (file, at) in [
        (STOCK, 12),
        (STOCK, 955 * 120),
        (STOCK, 955 * 120 + 31),
        (STOCK, 978 * 120),
        (STOCK, 978 * 120 + 33),
        (STOCK, NEW),
        (STOCK, NEW + 32),
        (STOCK, NEW + 63),
        (STOCK, NEW + 106),
        (STOCK, NEW + 41),
        (STOCK, NEW + 76),
        ("TIMING.DAT", 0),
        ("KEYSHOP.IDX", 976),
    ] {
        after.files.get_mut(file).expect("file")[at] ^= 1;
        refused(&input, &parent, &after);
        after.files.get_mut(file).expect("file")[at] ^= 1;
    }
    for at in NEW + 24..NEW + 31 {
        after.files.get_mut(STOCK).expect("price")[at] ^= 1;
        refused(&input, &parent, &after);
        after.files.get_mut(STOCK).expect("price")[at] ^= 1;
    }
    for side in input.map.side_changes.iter().filter_map(|s| s.column.as_ref()) {
        let layout = parent.tables[0].layout.as_ref().expect("layout");
        let at = layout.columns.iter().find(|c| c.name == *side).expect("column").at as usize;
        after.files.get_mut(STOCK).expect("stock")[NEW + at] ^= 1;
        refused(&input, &parent, &after);
        after.files.get_mut(STOCK).expect("stock")[NEW + at] ^= 1;
    }
}

/// Bytes 1 to 3 of the header are the day of the last change: year, month, day.
#[test]
fn a_header_day_that_does_not_exist_is_refused() {
    for (id, table) in [("sccv", "CVBCLIEN.DBF"), ("alankar", "ADDRESS.TRP"), ("camera3", "SOCIOS.DBF"), ("fluxo-1", "BANCO.DBF")] {
        let (mut input, parent, mut after) = replay(id);
        for (day, good) in [
            ([27, 1, 1], true),
            ([28, 2, 29], true),
            ([127, 12, 31], true),
            ([26, 255, 31], false),
            ([26, 13, 1], false),
            ([26, 0, 31], false),
            ([26, 12, 0], false),
            ([26, 12, 32], false),
            ([27, 2, 29], false),
            ([26, 4, 31], false),
            ([0, 0, 0], false),
        ] {
            after.files.get_mut(table).expect("table")[1..4].copy_from_slice(&day);
            if good {
                let end = format!("20{:02}{:02}{:02}", day[0] % 100, day[1], day[2]);
                input.machine_days = Some(check::MachineDays { start: "20261231".into(), end });
                let mut own = input.clone();
                own.draft.sha = book_sha(&after.files);
                check(&own, &parent, &after, None).expect("a day");
            } else {
                assert_eq!(refused(&input, &parent, &after), if day == [0; 3] { "side" } else { "file" }, "{id} {day:?}");
            }
            // The program wrote the file of a visit at the desk too. In a book from outside another tool may have left the day out.
            let (key, none) = ([saved_key(&input)], day == [0; 3]);
            let desk = if good { Ok(()) } else { Err(if none { "day" } else { "file" }) };
            assert_eq!(whole_book("desk", &input, &parent, &after, &key), desk, "{id} {day:?}");
            let import = if good || none { Ok(()) } else { Err("file") };
            assert_eq!(whole_book("import", &input, &parent, &after, &key), import, "{id} {day:?}");
        }
    }
}

/// The register draws a heading as a line of dashes without a price.
/// An item whose name begins with dashes is still an item, so it needs one.
#[test]
fn a_dashed_description_is_not_a_heading() {
    let (_, mut parent, _) = replay("dhpos");
    let item = &mut parent.files.get_mut(STOCK).expect("table")[955 * 120..956 * 120];
    item[..24].copy_from_slice(b"---SAMPLE TEA CUP    ---");
    item[24..31].fill(b' ');
    let Err(error) = book::read_book(&parent) else { panic!("accepted a missing price") };
    assert_eq!(error.at, Some(955 * 120 + 24));
}

#[test]
fn each_changed_file_needs_its_own_rule() {
    let (input, parent, after) = replay("dhpos");
    check(&input, &parent, &after, None).expect("unchanged capture");
    for file in &input.draft.other_files_changed {
        let mut missing = input.clone();
        missing.map.side_changes.retain(|s| s.file != *file);
        assert_eq!(refused(&missing, &parent, &after), "side", "{file}");
    }
}

#[test]
fn an_add_cannot_empty_a_stock_number_or_grow_the_stock_file() {
    let (input, parent, mut after) = replay("dhpos");
    check(&input, &parent, &after, None).expect("unchanged capture");
    let mut larger = after.clone();
    larger.files.get_mut(STOCK).expect("table").extend_from_slice(&parent.files[STOCK][NEW..NEW + 120]);
    refused(&input, &parent, &larger);
    after.files.get_mut(STOCK).expect("table")[955 * 120 + 50..955 * 120 + 64].fill(b' ');
    after.files.get_mut("KEYSHOP.IDX").expect("index")[954] = 0;
    assert_eq!(refused(&input, &parent, &after), "rows");
}

#[test]
fn a_blank_dbf_key_still_fails() {
    let (input, parent, mut after) = replay("sccv");
    check(&input, &parent, &after, None).expect("unchanged capture");
    after.files.get_mut("CVBCLIEN.DBF").expect("customers")[419..424].fill(b' ');
    assert_eq!(refused(&input, &parent, &after), "key");
}

/// Five records typed into fluxo-caixa. docs/spikes/w5.md says what each one is for.
const FLUXO: [&str; 5] = ["fluxo-1", "fluxo-2", "fluxo-3", "fluxo-4", "fluxo-5"];
/// Five customers typed into Kiosk, rebuilt in 2026 from its source of 1993. The program is not in this repo.
const KIOSK: [&str; 5] = ["kiosk-1", "kiosk-2", "kiosk-3", "kiosk-4", "kiosk-5"];
/// Five programs typed into Marjan from the Netherlands, 1992, unchanged.
const MARJAN: [&str; 5] = ["marjan-1", "marjan-2", "marjan-3", "marjan-4", "marjan-5"];
const MARJAN_PLAIN: [&str; 5] = ["marjan-1-plain", "marjan-2-plain", "marjan-3-plain", "marjan-4-plain", "marjan-5-plain"];

/// The new row as bytes of the program's own file.
fn new_row(id: &str) -> (Input, BookSource, BookSource, usize) {
    let (input, parent, after) = replay(id);
    let table = &after.files[&input.map.file];
    let row = table.len() - 1 - 78; // 78 bytes a row, then the end mark
    assert_eq!(row, parent.files[&input.map.file].len() - 1);
    (input, parent, after, row)
}

#[test]
fn day_and_month_not_swapped() {
    for (id, asked, stored) in [("fluxo-1", "05/06/2027", b"20270605"), ("fluxo-2", "06/05/2027", b"20270506")] {
        let (input, parent, mut after, row) = new_row(id);
        check(&input, &parent, &after, None).expect(id);
        assert_eq!(input.job.values().expect("values")["since"], asked);
        let day = &mut after.files.get_mut("BANCO.DBF").expect("accounts")[row + 70..row + 78];
        assert_eq!(day, stored);
        // The same day with its month and day changed over is a good date too, and must still fail.
        for i in 4..6 {
            day.swap(i, i + 2);
        }
        assert_eq!(refused(&input, &parent, &after), "found", "{id}");
    }
}

#[test]
fn decimal_comma_kept() {
    for (id, asked, stored) in [
        ("fluxo-1", "1234,56", "     1234.56"),
        ("fluxo-2", "0,00", "        0.00"),
        ("fluxo-3", "999999999,99", "999999999.99"),
        ("fluxo-4", "10,50", "       10.50"),
        ("fluxo-5", "12345678,90", " 12345678.90"),
    ] {
        let (input, parent, mut after, row) = new_row(id);
        check(&input, &parent, &after, None).expect(id);
        assert_eq!(input.job.values().expect("values")["opening"], asked);
        let money = &mut after.files.get_mut("BANCO.DBF").expect("accounts")[row + 46..row + 58];
        assert_eq!(std::str::from_utf8(money).expect("digits"), stored);
        // A lost comma makes the amount a hundred times larger.
        let hundred = format!("{:>9}.00", asked.replace(',', "").parse::<u64>().expect("amount") % 1_000_000_000);
        if hundred.as_bytes() != stored.as_bytes() {
            money.copy_from_slice(hundred.as_bytes());
            assert_eq!(refused(&input, &parent, &after), "found", "{id}");
        }
    }
}

#[test]
fn portuguese_letters_are_bytes_of_table_850() {
    let mut seen = std::collections::BTreeSet::new();
    for id in FLUXO {
        let (input, parent, mut after, row) = new_row(id);
        let name = input.job.values().expect("values")["account"].clone();
        let bytes: Vec<u8> = name.chars().map(|c| text::Table::by_name("cp850").expect("table").byte(c).expect("letter")).collect();
        let at = row + 11;
        assert_eq!(&after.files["BANCO.DBF"][at..at + bytes.len()], bytes, "{id}");
        for (i, c) in name.chars().enumerate().filter(|(_, c)| !c.is_ascii()) {
            seen.insert(c);
            // The same letter from table 860, which our two other Brazilian programs use, or a plain space.
            let other = text::Table::by_name("cp860").expect("table").byte(c).filter(|b| *b != bytes[i]).unwrap_or(b' ');
            after.files.get_mut("BANCO.DBF").expect("accounts")[at + i] = other;
            refused(&input, &parent, &after);
            after.files.get_mut("BANCO.DBF").expect("accounts")[at + i] = bytes[i];
        }
    }
    assert_eq!(
        seen.into_iter().collect::<String>(),
        "\u{ba}\u{c0}\u{c1}\u{c2}\u{c3}\u{c7}\u{c9}\u{ca}\u{cd}\u{d3}\u{d4}\u{d5}\u{da}\u{dc}"
    );
}

/// Customers only. An order of Kiosk is a file of its own kind, which this checker cannot read.
#[test]
fn german_customer_saved_with_umlauts() {
    let mut seen = std::collections::BTreeSet::new();
    let table = text::Table::by_name("cp437").expect("table");
    for id in KIOSK {
        let (input, parent, after) = replay(id);
        let new = parent.files["KUNDEN.DAT"].len();
        assert_eq!(after.files["KUNDEN.DAT"].len(), new + 254);
        let values = input.job.values().expect("values").clone();
        for (key, at) in [("name", 4), ("first", 40), ("street", 61), ("town", 122), ("phone", 183)] {
            let value = &values[key];
            let bytes: Vec<u8> = value.chars().map(|c| table.byte(c).expect("letter")).collect();
            let from = new + at + 1;
            assert_eq!(usize::from(after.files["KUNDEN.DAT"][from - 1]), bytes.len());
            assert_eq!(after.files["KUNDEN.DAT"][from..from + bytes.len()], bytes, "{id} {key}");
            seen.extend(value.chars().filter(|c| !c.is_ascii()));
        }
    }
    assert_eq!(seen.into_iter().collect::<String>(), "\u{c4}\u{d6}\u{dc}\u{df}\u{e4}\u{f6}\u{fc}");
}

#[test]
fn dutch_letters_are_kept() {
    let mut seen = std::collections::BTreeSet::new();
    let table = text::Table::by_name("cp437").expect("table");
    for id in MARJAN {
        let (input, parent, mut after) = replay(id);
        let name = input.job.values().expect("values")["name"].clone();
        let from = parent.files["PROGRAMS.DBF"].len(); // the new row starts at the old end mark, and its first byte is the delete mark
        for (i, c) in name.chars().enumerate() {
            let byte = table.byte(c).expect("letter");
            assert_eq!(after.files["PROGRAMS.DBF"][from + i], byte, "{id} {c}");
            if !c.is_ascii() {
                seen.insert(c);
                after.files.get_mut("PROGRAMS.DBF").expect("programs")[from + i] = b'e';
                assert_eq!(refused(&input, &parent, &after), "key", "{id} {c}");
                after.files.get_mut("PROGRAMS.DBF").expect("programs")[from + i] = byte;
            }
        }
    }
    assert_eq!(seen.into_iter().collect::<String>(), "\u{c4}\u{c9}\u{d6}\u{dc}\u{e0}\u{e8}\u{e9}\u{ea}\u{eb}\u{ef}\u{f6}\u{fc}\u{192}");
}

// A column the program fills in by itself may only move in the row that this entry is about.
#[test]
fn a_date_in_an_old_row_is_not_a_side_change() {
    const TABLE: &str = "CVBCLIEN.DBF";
    let (input, parent, mut after) = replay("sccv");
    check(&input, &parent, &after, None).expect("real save");
    let first = 418 + 149;
    let data = after.files.get_mut(TABLE).expect("table");
    assert_eq!(&data[first..first + 8], b"20261230");
    data[first + 7] = b'1';
    assert_eq!(refused(&input, &parent, &after), "rows");
}

#[test]
fn an_edit_changes_one_box_of_one_row() {
    let (input, parent, after) = edited();
    let answer = check(&input, &parent, &after, None).expect("edit");
    assert_eq!((answer.receipt, answer.unchanged), (input.draft.clone(), 22));
    let dates: Vec<_> = (0..23).map(|n| 418 + n * 178 + 149).collect();
    for (row, at) in dates.into_iter().enumerate() {
        let mut other = after.clone();
        let data = other.files.get_mut("CVBCLIEN.DBF").expect("table");
        assert_eq!(&data[at..at + 7], b"2026123");
        // Another day that exists: the 30th in place of the 31st, or the other way round.
        data[at + 7] ^= 1;
        // The program may date the row it edits. It may not touch the date of anybody else.
        if row == 22 {
            let mut own = input.clone();
            own.draft.sha = book_sha(&other.files);
            assert_eq!(refused(&own, &parent, &other), "day", "the 30th was not the day of the computer");
            own.machine_days = Some(check::MachineDays { start: "20261230".into(), end: "20261231".into() });
            check(&own, &parent, &other, None).expect("own date");
        } else {
            assert_eq!(refused(&input, &parent, &other), "rows", "row {row}");
        }
    }
    // A second box that nobody asked for.
    let mut other = after.clone();
    let data = other.files.get_mut("CVBCLIEN.DBF").expect("table");
    let at = data.windows(8).rposition(|w| w == b"CAMPINAS").expect("city");
    data[at] = b'K';
    assert_eq!(refused(&input, &parent, &other), "field");
}

/// Nobody asked for these columns. A byte that is no letter cannot be read, and that is not the same as empty.
#[test]
fn a_new_row_has_no_value_that_nobody_asked_for() {
    let (input, parent, after) = replay("camera3");
    let row = parent.files["SOCIOS.DBF"].len() - 1;
    // The number of films, the day of the last one, and the credit. The program writes 0, nothing and 0.
    let cases: [(usize, &[u8; 3], &[u8; 3], &str); 5] = [
        (286, b"  0", b"  7", "field"),
        (286, b"  0", b" 0 ", "field"),
        (289, b"   ", b"  \x01", "file"),
        (289, b"   ", b"202", "file"),
        (297, b"  0", b" 90", "field"),
    ];
    for (at, was, bad, why) in cases {
        let mut other = after.clone();
        let cell = &mut other.files.get_mut("SOCIOS.DBF").expect("members")[row + at..row + at + 3];
        assert_eq!(cell, was, "{at}");
        cell.copy_from_slice(bad);
        assert_eq!(refused(&input, &parent, &other), why, "{at} {bad:?}");
    }
    let (input, parent, mut after) = replay("sccv");
    let day = &mut after.files.get_mut("CVBCLIEN.DBF").expect("customers")[4334 + 149..4334 + 157];
    assert_eq!(day, b"20261231");
    day.copy_from_slice(b"20261331");
    assert_eq!(refused(&input, &parent, &after), "file");
}

#[test]
fn a_side_file_is_not_gone_and_not_cut() {
    for (id, file, cut) in [
        ("sccv", "CVICLI1.NTX", "side"),
        ("dhpos", "POLE.DAT", "file"),
        ("dhpos", "WLSDFKJN.DRY", ""),
        ("marjan-1-plain", "DISKNRS.DBF", "file"),
    ] {
        let (input, parent, mut after) = replay(id);
        let size = parent.files[file].len();
        after.files.get_mut(file).expect("file").truncate(size - 1);
        // The last thing that the register printed has another length each time.
        if !cut.is_empty() {
            assert_eq!(refused(&input, &parent, &after), cut, "{file} is cut");
        }
        after.files.remove(file);
        assert_eq!(refused(&input, &parent, &after), "file", "{file} is gone");
    }
}

/// The index of Kiosk is of a kind that we cannot read, and nobody has seen how Marjan makes its keys from a letter with an accent.
/// Neither is one of our programs. The checker says that it cannot say.
#[test]
fn a_save_that_nobody_can_prove_is_not_accepted() {
    for id in KIOSK.into_iter().chain(MARJAN) {
        let (input, parent, after) = replay(id);
        let said = check(&input, &parent, &after, None).expect_err(id).remove(0);
        assert_eq!(said.code, "index", "{id}");
        assert!(said.why.starts_with("cannot say: "), "{id}: {}", said.why);
    }
}

fn saved_key(input: &Input) -> &str {
    let contract::Proof::Add { typed, .. } = &input.draft.proof else { panic!("an add") };
    &typed.file_row_key
}
