//! The program writes the day by itself. Only the day of the computer that it ran on is right.
mod saves;

use check::{Input, MachineDays, book_sha, check};
use contract::BookSource;
use saves::{edit_of, edited, replay, whole_book};

const TABLE: &str = "CVBCLIEN.DBF";
/// Where the day of the new customer stands.
const STAMP: usize = 4334 + 149;

fn answer(input: &Input, parent: &BookSource, after: &BookSource) -> Result<(), &'static str> {
    let mut i = input.clone();
    i.parent_sha = book_sha(&parent.files);
    i.draft.sha = book_sha(&after.files);
    check(&i, parent, after, None).map(drop).map_err(|e| e[0].code)
}

fn on(input: &Input, start: &str, end: &str) -> Input {
    Input { machine_days: Some(MachineDays { start: start.into(), end: end.into() }), ..input.clone() }
}

/// The save with this day in the new row and in the head.
fn dated(after: &BookSource, row: &[u8; 8], head: [u8; 3]) -> BookSource {
    let mut book = after.clone();
    let table = book.files.get_mut(TABLE).expect("customers");
    assert_eq!(&table[STAMP..STAMP + 8], b"20261231");
    table[STAMP..STAMP + 8].copy_from_slice(row);
    table[1..4].copy_from_slice(&head);
    book
}

#[test]
fn the_day_is_the_one_of_the_computer() {
    let (input, parent, after) = replay("sccv");
    assert_eq!(answer(&input, &parent, &after), Ok(()));
    for (row, head) in [
        (b"20261230", [26, 12, 31]),
        (b"20270101", [26, 12, 31]),
        (b"19261231", [26, 12, 31]),
        (b"        ", [26, 12, 31]),
        (b"20261231", [26, 12, 29]),
        // The day that stood there before. Every real save that we have wrote the new one together with the number of rows.
        (b"20261231", [26, 12, 30]),
        (b"20261231", [27, 1, 1]),
        (b"20261231", [127, 12, 31]),
    ] {
        assert_eq!(answer(&input, &parent, &dated(&after, row, head)), Err("day"), "{row:?} {head:?}");
    }
    // The other way to write the year in the head.
    assert_eq!(answer(&input, &parent, &dated(&after, b"20261231", [126, 12, 31])), Ok(()));
}

#[test]
fn a_save_can_pass_midnight() {
    let (input, parent, after) = replay("sccv");
    let night = on(&input, "20261231", "20270101");
    for (row, head, good) in [
        (b"20261231", [26, 12, 31], true),
        (b"20261231", [27, 1, 1], true),
        (b"20270101", [27, 1, 1], true),
        (b"20270102", [27, 1, 1], false),
        (b"20261230", [26, 12, 31], false),
    ] {
        assert_eq!(answer(&night, &parent, &dated(&after, row, head)).is_ok(), good, "{row:?} {head:?}");
    }
    // Two days that are far apart are still only two days.
    let far = on(&input, "20261230", "20270102");
    assert_eq!(answer(&far, &parent, &after), Err("day"));
    assert_eq!(answer(&far, &parent, &dated(&after, b"20261231", [26, 12, 30])), Err("day"), "the day in between, in the row");
    assert_eq!(answer(&far, &parent, &dated(&after, b"20261230", [26, 12, 30])), Ok(()));
}

#[test]
fn a_clock_in_an_old_year_is_the_clock_of_that_computer() {
    let (input, parent, after) = replay("sccv");
    let old = dated(&after, b"19991231", [99, 12, 31]);
    assert_eq!(answer(&on(&input, "19991231", "19991231"), &parent, &old), Ok(()));
    assert_eq!(answer(&input, &parent, &old), Err("day"));
    assert_eq!(answer(&on(&input, "19991231", "19991231"), &parent, &after), Err("day"));
}

#[test]
fn nobody_guesses_the_day() {
    for id in ["sccv", "alankar", "camera3", "fluxo-1", "dhpos"] {
        let (mut input, parent, after) = replay(id);
        // Every DBF file has a day in its head. The register keeps no day at all.
        input.machine_days = None;
        assert_eq!(answer(&input, &parent, &after), if id == "dhpos" { Ok(()) } else { Err("day") }, "{id}");
    }
    let (input, parent, after) = replay("sccv");
    for (start, end) in [("", ""), ("20261331", "20261331"), ("2026-12-31", "2026-12-31"), ("20261231", "20261230"), ("261231", "261231")] {
        assert_eq!(answer(&on(&input, start, end), &parent, &after), Err("day"), "{start} {end}");
    }
}

/// Nothing in this file has a new day. The map says that the program dates its rows, so somebody has to know the day.
#[test]
fn a_program_that_dates_its_rows_needs_a_day_in_every_entry() {
    let (mut input, parent, after) = edited();
    assert_eq!((&parent.files[TABLE][..8], answer(&input, &parent, &after)), (&after.files[TABLE][..8], Ok(())));
    input.machine_days = None;
    assert_eq!(answer(&input, &parent, &after), Err("day"));
}

/// The head holds the number of rows and the day side by side, and a program writes both when it adds a row.
#[test]
fn a_new_row_brings_the_day_of_the_computer_into_the_head() {
    for (id, file) in [("sccv", TABLE), ("alankar", "ADDRESS.TRP"), ("camera3", "SOCIOS.DBF"), ("fluxo-1", "BANCO.DBF")] {
        let (mut input, mut parent, mut after) = replay(id);
        for book in [&mut parent, &mut after] {
            let head = book.files.get_mut(file).expect("table");
            head[1..4].copy_from_slice(&[26, 3, 4]);
        }
        input.draft.other_files_changed.retain(|name| name != file);
        assert_eq!(answer(&input, &parent, &after), Err("day"), "{id}");
        let keys =
            [input.draft.proof.clone()].map(|p| serde_json::to_value(p).expect("proof")["fileRowKey"].as_str().expect("key").to_owned());
        assert_eq!(whole_book("desk", &input, &parent, &after, &[&keys[0]]), Err("day"), "{id} at the desk");
        after.files.get_mut(file).expect("table")[1..4].copy_from_slice(&[26, 12, 31]);
        assert_eq!(answer(&input, &parent, &after), Ok(()), "{id}");
        assert_eq!(whole_book("desk", &input, &parent, &after, &[&keys[0]]), Ok(()), "{id} at the desk");
    }
    // A table that the map does not describe gets a line, and its head keeps an old day.
    let (input, mut parent, mut after) = replay("marjan-1-plain");
    for book in [&mut parent, &mut after] {
        book.files.get_mut("DISKNRS.DBF").expect("list")[1..4].copy_from_slice(&[26, 3, 4]);
    }
    assert_eq!(answer(&input, &parent, &after), Err("day"));
}

/// 2100 has no February 29. The head writes it as 200.
#[test]
fn a_visit_in_2100_has_no_leap_day() {
    let (input, parent, after) = replay("sccv");
    let visit = on(&input, "21000228", "21000301");
    for (head, good) in [([200, 2, 28], true), ([200, 2, 29], false), ([200, 3, 1], true)] {
        let book = dated(&after, b"21000228", head);
        assert_eq!(whole_book("desk", &visit, &parent, &book, &["23"]).is_ok(), good, "{head:?}");
    }
    let visit = on(&input, "20000228", "20000301");
    assert_eq!(whole_book("desk", &visit, &parent, &dated(&after, b"20000228", [100, 2, 29]), &["23"]), Ok(()));
}

#[test]
fn an_edit_leaves_the_day_or_writes_the_one_of_the_computer() {
    let (input, parent, after) = edited();
    let row = after.files[TABLE].len() - 1 - 178 + 149;
    let with = |day: &[u8; 8]| {
        let mut book = after.clone();
        book.files.get_mut(TABLE).expect("customers")[row..row + 8].copy_from_slice(day);
        book
    };
    assert_eq!(answer(&input, &parent, &after), Ok(()));
    let next = on(&input, "20270105", "20270105");
    assert_eq!(answer(&next, &parent, &after), Ok(()), "the program does not touch the day of an old row");
    assert_eq!(answer(&next, &parent, &with(b"20270105")), Ok(()));
    assert_eq!(answer(&next, &parent, &with(b"20270104")), Err("day"));
    assert_eq!(answer(&next, &parent, &with(b"        ")), Err("field"));
}

/// A visit at the desk can go on for days. People type dates there too, so only the head is compared.
#[test]
fn a_visit_at_the_desk_writes_a_day_of_the_visit() {
    let (input, parent, after) = replay("sccv");
    let visit = on(&input, "20261230", "20270102");
    for (head, good) in
        [([26, 12, 31], true), ([27, 1, 1], true), ([127, 1, 2], true), ([27, 1, 3], false), ([26, 12, 29], false), ([99, 1, 1], false)]
    {
        let book = dated(&after, b"19800101", head);
        assert_eq!(whole_book("desk", &visit, &parent, &book, &["23"]), if good { Ok(()) } else { Err("day") }, "{head:?}");
        // An import has the days of the computer that it came from.
        assert_eq!(whole_book("import", &visit, &parent, &book, &["23"]), Ok(()), "{head:?}");
    }
    let unknown = Input { machine_days: None, ..input };
    assert_eq!(whole_book("desk", &unknown, &parent, &after, &["23"]), Err("day"));
}

/// The program writes 0 into the counters of a new member, and an empty one is not what it writes.
#[test]
fn a_counter_of_a_new_row_starts_at_zero() {
    let (input, parent, after) = replay("camera3");
    let row = after.files["SOCIOS.DBF"].len() - 1 - 300;
    for (at, cell, good) in [(286, b"  0", true), (286, b"   ", false), (286, b"  1", false), (297, b"   ", false)] {
        let mut book = after.clone();
        book.files.get_mut("SOCIOS.DBF").expect("members")[row + at..row + at + 3].copy_from_slice(cell);
        assert_eq!(answer(&input, &parent, &book), if good { Ok(()) } else { Err("field") }, "{at} {cell:?}");
    }
}

/// Camera 3 counts the films that a member has at home. No real save shows an edit that moves this, so none may.
#[test]
fn a_counter_of_an_old_row_stays() {
    let (input, parent, after) = edit_of("camera3", "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9");
    let at = after.files["SOCIOS.DBF"].len() - 1 - 300 + 286;
    for (films, good) in [(b"  0", true), (b"  1", false), (b"  2", false), (b" 16", false), (b" -1", false)] {
        let mut book = after.clone();
        let cell = &mut book.files.get_mut("SOCIOS.DBF").expect("members")[at..at + 3];
        assert_eq!(cell, b"  0");
        cell.copy_from_slice(films);
        assert_eq!(answer(&input, &parent, &book), if good { Ok(()) } else { Err("counter") }, "{films:?}");
    }
}

/// The learner does not hear the day of its old computers. It asks without the days, and only the days are left out.
#[test]
fn the_learner_can_ask_everything_but_the_days() {
    let (mut input, parent, after) = replay("sccv");
    input.machine_days = None;
    assert!(check::check_but_the_days(&input, &parent, &after).is_ok());
    let mut bad = after.clone();
    bad.files.get_mut("CVBCLIEN.DBF").expect("customers")[418 + 6] ^= 1;
    input.draft.sha = check::book_sha(&bad.files);
    assert_eq!(check::check_but_the_days(&input, &parent, &bad).expect_err("another row")[0].code, "rows");
}

const WHOLE: [&str; 14] = [
    "sccv",
    "alankar",
    "camera3",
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
    "dhpos",
];

/// The real saves were written on December 31, 2026. The register keeps no day in a head.
#[test]
fn a_real_save_over_midnight_passes_and_a_stale_one_does_not() {
    for id in WHOLE {
        let (input, parent, after) = replay(id);
        let keeps_days = id != "dhpos";
        for (start, end, good) in [
            ("20261230", "20261231", true),
            ("20261231", "20270101", true),
            ("20261231", "20261231", true),
            ("20261230", "20261230", false),
            ("20270101", "20270101", false),
            ("20270101", "20270102", false),
            // The same day and month of another year, and the day that is 31 in another month.
            ("20251231", "20251231", false),
            ("20271231", "20271231", false),
            ("20261031", "20261031", false),
        ] {
            let want = if good || !keeps_days { Ok(()) } else { Err("day") };
            assert_eq!(answer(&on(&input, start, end), &parent, &after), want, "{id} {start} {end}");
        }
    }
}

/// The ends of months and years, and both ways to write a year in one byte. 1999 and 2000 are 99 and then 0 or 100.
#[test]
fn a_save_over_the_end_of_a_month_or_a_year() {
    type Turn = ([&'static str; 4], [[u8; 3]; 4], &'static [[u8; 3]]);
    // The day before, the two days of the save, the day after. Then their heads, and other ways to write the two in the middle.
    let turns: [Turn; 5] = [
        (
            ["20270129", "20270130", "20270131", "20270201"],
            [[27, 1, 29], [27, 1, 30], [27, 1, 31], [27, 2, 1]],
            &[[127, 1, 30], [127, 1, 31]],
        ),
        (
            ["20270130", "20270131", "20270201", "20270202"],
            [[27, 1, 30], [27, 1, 31], [27, 2, 1], [27, 2, 2]],
            &[[127, 1, 31], [127, 2, 1]],
        ),
        (
            ["20280228", "20280229", "20280301", "20280302"],
            [[28, 2, 28], [28, 2, 29], [28, 3, 1], [28, 3, 2]],
            &[[128, 2, 29], [128, 3, 1]],
        ),
        (["19991230", "19991231", "20000101", "20000102"], [[99, 12, 30], [99, 12, 31], [0, 1, 1], [0, 1, 2]], &[[100, 1, 1]]),
        (
            ["20261230", "20261231", "20270101", "20270102"],
            [[26, 12, 30], [26, 12, 31], [27, 1, 1], [27, 1, 2]],
            &[[126, 12, 31], [127, 1, 1]],
        ),
    ];
    for (days, heads, others) in turns {
        for (id, file) in [("sccv", TABLE), ("alankar", "ADDRESS.TRP"), ("camera3", "SOCIOS.DBF"), ("fluxo-1", "BANCO.DBF")] {
            let (input, mut parent, after) = replay(id);
            parent.files.get_mut(file).expect("table")[1..4].copy_from_slice(&heads[0]);
            let save = on(&input, days[1], days[2]);
            let with = |head: [u8; 3]| {
                let mut book = if id == "sccv" { dated(&after, days[1].as_bytes().try_into().expect("day"), head) } else { after.clone() };
                book.files.get_mut(file).expect("table")[1..4].copy_from_slice(&head);
                answer(&save, &parent, &book)
            };
            for head in others.iter().copied().chain([heads[1], heads[2]]) {
                assert_eq!(with(head), Ok(()), "{id} {days:?} {head:?}");
            }
            for head in [heads[0], heads[3]] {
                assert_eq!(with(head), Err("day"), "{id} {days:?} {head:?}");
            }
        }
    }
}

/// Three different things, and each has words of its own: nobody said the day, the program does not date its file, a wrong day.
#[test]
fn a_refusal_about_the_day_says_which_kind_it_is() {
    let why = |input: &Input, parent: &BookSource, after: &BookSource| {
        let mut i = input.clone();
        i.parent_sha = book_sha(&parent.files);
        i.draft.sha = book_sha(&after.files);
        let said = check(&i, parent, after, None).expect_err("a day").remove(0);
        assert_eq!(said.code, "day");
        (said.about, said.why)
    };
    let (input, parent, after) = replay("sccv");
    let unknown = Input { machine_days: None, ..input.clone() };
    assert_eq!(why(&unknown, &parent, &after), ("machineDays".into(), check::DAY_UNKNOWN.into()));
    let old = dated(&after, b"20261231", [26, 12, 30]);
    assert_eq!(&parent.files[TABLE][1..4], &[26, 12, 30]);
    assert_eq!(why(&input, &parent, &old), (TABLE.into(), check::HEAD_KEPT.into()));
    // Who does not know the day cannot say that any of them is right, also not the one that looks good.
    let undated = |after: &BookSource| {
        let mut i = input.clone();
        i.draft.sha = book_sha(&after.files);
        check::check_but_the_days(&i, &parent, after).expect("all but the days").days
    };
    for book in [&old, &after, &dated(&after, b"19940101", [26, 12, 31])] {
        assert_eq!(undated(book), [TABLE]);
    }
    let wrong = dated(&after, b"20261231", [26, 12, 29]);
    assert_eq!(why(&input, &parent, &wrong), (TABLE.into(), "the day in the head of the file is not the day of the computer".into()));
    // Without the day nobody can say that the program left it alone.
    assert_eq!(why(&unknown, &parent, &old), ("machineDays".into(), check::DAY_UNKNOWN.into()));
}
