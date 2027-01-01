//! A table of the program that the map allows to change, and that nobody described. Its old lines stay byte for byte the same.
mod saves;

use check::{Input, book_sha, check};
use contract::BookSource;
use saves::{DAY, replay};
use serde_json::json;

const SAVES: [&str; 9] = ["sccv", "alankar", "camera3", "dhpos", "fluxo-1", "fluxo-4", "marjan-1-plain", "marjan-5-plain", "fluxo-3"];
const DISKS: &str = "DISKNRS.DBF";

/// What the check says about these books, with a runner that believes every file.
fn answer(input: &Input, before: &BookSource, after: &BookSource) -> Result<(), &'static str> {
    let mut i = serde_json::to_value(input).expect("input");
    let changed = |name: &&String| **name != input.map.file && before.files[*name] != after.files[*name];
    i["parentSha"] = json!(book_sha(&before.files));
    i["draft"]["sha"] = json!(book_sha(&after.files));
    i["draft"]["otherFilesChanged"] = json!(before.files.keys().filter(changed).collect::<Vec<_>>());
    check(&serde_json::from_value(i).expect("input"), before, after, None).map(drop).map_err(|e| e[0].code)
}

/// The length of the head, the length of a row and the number of rows.
fn shape(data: &[u8]) -> (usize, usize, usize) {
    let two = |at: usize| usize::from(u16::from_le_bytes([data[at], data[at + 1]]));
    (two(8), two(10), u32::from_le_bytes([data[4], data[5], data[6], data[7]]) as usize)
}

/// One more line, as the program writes it, and the day of the old computer in the head.
fn with_a_line(data: &mut Vec<u8>, line: &[u8]) {
    let (head, width, rows) = shape(data);
    assert_eq!(line.len(), width);
    data.splice(head + width * rows..head + width * rows, line.iter().copied());
    data[4..8].copy_from_slice(&(rows as u32 + 1).to_le_bytes());
    data[1..4].copy_from_slice(&[DAY[2..4].parse().expect("year"), 12, 31]);
}

/// Every real save of Marjan writes one line with the number of the new diskette.
#[test]
fn a_new_line_is_right_and_an_old_one_stays() {
    let mut tried = 0;
    for id in ["marjan-1-plain", "marjan-2-plain", "marjan-3-plain", "marjan-4-plain", "marjan-5-plain"] {
        let (input, before, good) = replay(id);
        assert_eq!(answer(&input, &before, &good), Ok(()), "{id}: the real save");
        let (head, width, rows) = shape(&before.files[DISKS]);
        assert_eq!(shape(&good.files[DISKS]).2, rows + 1, "{id}");
        for row in 0..rows {
            // A mark that is neither a space nor a star makes the file unreadable.
            for (at, said) in [(0, "file"), (1, "rows"), (width - 1, "rows")] {
                let mut bad = good.clone();
                bad.files.get_mut(DISKS).expect("disks")[head + row * width + at] ^= 1;
                assert_eq!(answer(&input, &before, &bad), Err(said), "{id}: row {row}, byte {at}");
                tried += 1;
            }
        }
        // An old line is gone and the new one came, so the number is as before. Then both new ones are gone too.
        for lost in [1, 2, rows] {
            let mut less = good.clone();
            let data = less.files.get_mut(DISKS).expect("disks");
            data.drain(head..head + lost * width);
            data[4..8].copy_from_slice(&((rows + 1 - lost) as u32).to_le_bytes());
            assert_eq!(answer(&input, &before, &less), Err("rows"), "{id}: {lost} old lines are gone");
        }
    }
    assert!(tried > 300, "{tried}");
}

/// One entry is one line at the most.
#[test]
fn an_add_that_brings_two_lines_is_refused() {
    for id in ["marjan-1-plain", "marjan-5-plain"] {
        let (input, before, mut book) = replay(id);
        let (head, width, _) = shape(&before.files[DISKS]);
        let line = before.files[DISKS][head..head + width].to_vec();
        for more in 2..4 {
            with_a_line(book.files.get_mut(DISKS).expect("disks"), &line);
            assert_eq!(answer(&input, &before, &book), Err("rows"), "{id}: {more} new lines");
        }
    }
}

/// No real save shows an edit that writes a line here. S.C.C.V. gets the table of Marjan beside its own.
#[test]
fn an_edit_brings_no_line() {
    let (mut input, mut before, mut after) = saves::edited();
    let disks = replay("marjan-1-plain").1.files[DISKS].clone();
    for book in [&mut before, &mut after] {
        book.files.insert(DISKS.into(), disks.clone());
    }
    let rule = json!({ "file": DISKS, "kind": "counter", "note": "sample" });
    input.map.side_changes.push(serde_json::from_value(rule).expect("rule"));
    saves::as_another(&mut input, &[&before, &after]);
    assert_eq!(answer(&input, &before, &after), Ok(()));
    let (head, width, _) = shape(&disks);
    with_a_line(after.files.get_mut(DISKS).expect("disks"), &disks[head..head + width]);
    assert_eq!(answer(&input, &before, &after), Err("rows"));
}

#[test]
fn the_head_of_such_a_table_says_what_the_computer_said() {
    let (input, before, after) = replay("marjan-1-plain");
    let damage = |change: &dyn Fn(&mut Vec<u8>)| {
        let mut book = after.clone();
        change(book.files.get_mut(DISKS).expect("disks"));
        answer(&input, &before, &book)
    };
    assert_eq!(damage(&|d| d[1..4].copy_from_slice(&[26, 12, 31])), Ok(()));
    assert_eq!(damage(&|d| d[1..4].copy_from_slice(&[26, 12, 30])), Err("day"));
    assert_eq!(damage(&|d| d[40] ^= 1), Err("rows"), "the list of the fields");
    assert_eq!(damage(&|d| d[4] += 1), Err("file"), "more rows than there are");
    assert_eq!(damage(&|d| d.push(b'A')), Err("file"), "something after the last row");
}

/// Every table in every book that we have, whether the map allows it to change or not.
#[test]
fn no_old_line_of_any_table_can_change_with_an_entry() {
    let mut tables = std::collections::BTreeSet::new();
    for id in SAVES {
        let (input, before, after) = replay(id);
        for name in before.files.keys().filter(|name| name.ends_with(".DBF") || name.ends_with(".TRP")) {
            let (head, width, rows) = shape(&before.files[name]);
            tables.insert((id.split('-').next(), name.clone()));
            for row in [0, rows / 2, rows.saturating_sub(1)].into_iter().filter(|row| *row < rows) {
                let mut bad = after.clone();
                bad.files.get_mut(name).expect("table")[head + row * width + 1] ^= 1;
                assert!(answer(&input, &before, &bad).is_err(), "{id}: {name}, row {row}");
            }
        }
    }
    println!("{tables:?}");
    assert!(tables.len() >= 8, "{tables:?}");
}
