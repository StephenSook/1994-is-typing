//! Real saves with random damage. Whatever the checker accepts must hold what was asked and nothing else.
//!
//! A second, simple reader in this file is the judge. It works on the raw bytes and shares no code with our readers.
//! The normal run is short. For a long one: RANDOM_SAVES=200000 cargo test --release -p check --test random_saves
mod judge;
mod saves;

use check::{Input, book_sha, check};
use contract::{BookSource, Proof};
use saves::{edited, replay};
use std::collections::BTreeMap;

const SAVES: [&str; 14] = [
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

struct Dice(u64);

impl Dice {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n.max(1) as u64) as usize
    }
    fn one<'a, T>(&mut self, from: &'a [T]) -> &'a T {
        &from[self.below(from.len())]
    }
}

struct Case {
    input: Input,
    parent: BookSource,
    after: BookSource,
}

/// Where the rows of the business file stand: start, width, number of rows, and the place of the key in a row.
struct Shape {
    start: usize,
    width: usize,
    rows: usize,
    new: usize,
    key: (usize, usize),
}

fn shape(c: &Case) -> Shape {
    let file = &c.input.map.file;
    let table = c.after.tables.iter().find(|t| t.file == *file).expect("table");
    let (start, width, rows, key) = judge::shape(table, &c.after.files[file]);
    let old = &c.parent.files[file];
    let new = (0..rows)
        .find(|i| {
            let at = start + i * width;
            old.get(at..at + width) != Some(&c.after.files[file][at..at + width])
        })
        .expect("a changed row");
    Shape { start, width, rows, new, key }
}

/// Other spellings of a key, also the keys of old rows.
fn respell(dice: &mut Dice, cell: &[u8], old: &[u8]) -> Vec<u8> {
    let from = if dice.below(2) == 0 { cell } else { old };
    let text: Vec<u8> = from.trim_ascii().to_vec();
    let mut new = match dice.below(9) {
        0 => [b"0", &text[..]].concat(),
        1 => [b"+", &text[..]].concat(),
        2 => [&text[..], b"."].concat(),
        3 => [&text[..], b".0"].concat(),
        4 => text.to_ascii_uppercase(),
        5 => text.to_ascii_lowercase(),
        6 => [b" ", &text[..]].concat(),
        7 => format!("{}", dice.below(99)).into_bytes(),
        _ => text,
    };
    new.truncate(cell.len());
    let fill = cell.len() - new.len();
    let pad = if dice.below(6) == 0 { b'0' } else { b' ' };
    let left = if dice.below(3) == 0 { dice.below(fill + 1) } else { fill * dice.below(2) };
    let mut out = vec![pad; left];
    out.extend(new);
    out.resize(cell.len(), b' ');
    out
}

fn some_byte(dice: &mut Dice, old: u8) -> u8 {
    match dice.below(4) {
        0 => old ^ (1 << dice.below(8)),
        1 => *dice.one(b" 0123456789.-+*\x00\x01\x1a\xffFTAz"),
        2 => old.wrapping_add(1),
        _ => dice.below(256) as u8,
    }
}

fn damage(dice: &mut Dice, c: &Case, s: &Shape, input: &mut Input, book: &mut BookSource) -> &'static str {
    let file = c.input.map.file.clone();
    let names: Vec<String> = book.files.keys().cloned().collect();
    let kind = dice.below(13);
    let row = |i: usize| s.start + i * s.width;
    if matches!(kind, 5..=7) {
        // Mostly the files that this save touched.
        let touched: Vec<String> = names.iter().filter(|n| c.parent.files[*n] != c.after.files[*n]).cloned().collect();
        let name = if touched.is_empty() || dice.below(4) == 0 { dice.one(&names).clone() } else { dice.one(&touched).clone() };
        if kind == 7 && dice.below(8) == 0 {
            book.files.remove(&name);
            return "a file is gone";
        }
        let Some(data) = book.files.get_mut(&name) else { return "nothing" };
        return match kind {
            5 => {
                data.truncate(dice.below(data.len() + 1));
                "a file is cut"
            }
            6 if !data.is_empty() => {
                let at = dice.below(data.len());
                data[at] = some_byte(dice, data[at]);
                "a byte of any file"
            }
            _ => {
                let more = 1 + dice.below(4);
                data.extend((0..more).map(|_| dice.below(256) as u8));
                "a file is longer"
            }
        };
    }
    if kind == 12 {
        // The program was cut off after the row and before the rest.
        let touched: Vec<_> = names.iter().filter(|n| **n != file && c.parent.files[*n] != c.after.files[*n]).collect();
        if touched.is_empty() {
            return "nothing";
        }
        let name = (*dice.one(&touched)).clone();
        book.files.insert(name.clone(), c.parent.files[&name].clone());
        return "a file as it was before";
    }
    if kind == 11 {
        return lie(dice, input);
    }
    let Some(data) = book.files.get_mut(&file) else { return "nothing" };
    if data.len() < row(s.rows) {
        return "nothing";
    }
    let (a, b) = (dice.below(s.rows), dice.below(s.rows));
    match kind {
        0 | 1 => {
            let at = row(s.new) + dice.below(s.width);
            data[at] = some_byte(dice, data[at]);
            "a byte of the new row"
        }
        2 => {
            let (x, y) = (data[row(a)..row(a) + s.width].to_vec(), data[row(b)..row(b) + s.width].to_vec());
            data[row(a)..row(a) + s.width].copy_from_slice(&y);
            data[row(b)..row(b) + s.width].copy_from_slice(&x);
            "two rows swapped"
        }
        3 => {
            let one = data[row(a)..row(a) + s.width].to_vec();
            if dice.below(2) == 0 {
                data[row(b)..row(b) + s.width].copy_from_slice(&one);
                return "a row over another";
            }
            let end = row(s.rows);
            data.splice(end..end, one);
            if s.start > 30 && dice.below(4) > 0 {
                data[4] = data[4].wrapping_add(1);
            }
            "a row twice"
        }
        4 => {
            let at = row(a) + dice.below(s.width);
            data[at] = some_byte(dice, data[at]);
            "a byte of any row"
        }
        8 => {
            let at = dice.below(s.start.max(1));
            data[at] = some_byte(dice, data[at]);
            "a byte of the header"
        }
        _ => {
            let (from, len) = (row(s.new) + s.key.0, s.key.1);
            let cell = data[from..from + len].to_vec();
            let new = respell(dice, &cell, &data[row(a) + s.key.0..row(a) + s.key.0 + len]);
            data[from..from + len].copy_from_slice(&new);
            if dice.below(4) > 0 {
                say(input, &new);
            }
            "another spelling of the key"
        }
    }
}

/// The runner believes the file: the three keys follow it, and the box of the key too.
fn say(input: &mut Input, cell: &[u8]) {
    let text = String::from_utf8_lossy(cell).trim_matches([' ', '\0']).to_owned();
    if !text.is_ascii() || text.is_empty() {
        return;
    }
    let in_box = input.map.boxes.iter().find(|b| b.column == input.map.key_column).map(|b| b.key.clone());
    let hex = text.bytes().map(|b| format!("{b:02x}")).collect::<String>();
    if let (Some(k), contract::Job::Add { values, .. }) = (&in_box, &mut input.job) {
        values.insert(k.clone(), text.clone());
    }
    if let Proof::Add { typed, .. } | Proof::Edit { typed, .. } = &mut input.draft.proof {
        for k in [&mut typed.changed_row_key, &mut typed.file_row_key, &mut typed.screen_row_key] {
            k.clone_from(&text);
        }
        if let Some(k) = in_box.filter(|k| typed.asked.contains_key(k)) {
            for part in [&mut typed.asked, &mut typed.found, &mut typed.screen_readback] {
                part.insert(k.clone(), text.clone());
            }
            for part in [&mut typed.asked_bytes, &mut typed.found_bytes] {
                part.insert(k.clone(), hex.clone());
            }
        }
    }
}

/// A runner that saw something else than it says.
fn lie(dice: &mut Dice, input: &mut Input) -> &'static str {
    let (Proof::Add { typed, .. } | Proof::Edit { typed, .. }) = &mut input.draft.proof else { return "nothing" };
    let keys: Vec<String> = typed.asked.keys().cloned().collect();
    let k = dice.one(&keys).clone();
    match dice.below(6) {
        0 => typed.rows_after += 1,
        1 => typed.reopened_same = false,
        2 => typed.screen_row_key.insert(0, '0'),
        3 => typed.screen_readback.entry(k).or_default().push(' '),
        4 => typed.found.entry(k).or_default().push('X'),
        _ => typed.screen_readback.entry(k).or_default().push('X'),
    }
    "the runner says something else"
}

fn follow(input: &mut Input, before: &BookSource, after: &BookSource) {
    input.draft.sha = book_sha(&after.files);
    let names: std::collections::BTreeSet<_> = before.files.keys().chain(after.files.keys()).collect();
    input.draft.other_files_changed =
        names.into_iter().filter(|n| **n != input.map.file && before.files.get(*n) != after.files.get(*n)).cloned().collect();
}

#[test]
fn the_category_is_a_byte_not_a_printed_digit() {
    let (input, parent, mut after) = replay("dhpos");
    let at = 977 * 120 + 31;
    assert_eq!(after.files["KEYSHOP.TBL"][at], 0);
    assert_eq!(judge::holds_what_was_asked(&input, &input, &parent, &after), Ok(()));
    assert!(check(&input, &parent, &after, None).is_ok());
    after.files.get_mut("KEYSHOP.TBL").expect("stock")[at] = b'0';
    let mut changed = input.clone();
    follow(&mut changed, &parent, &after);
    assert_eq!(check(&changed, &parent, &after, None).expect_err("category 48")[0].code, "side");
    assert_eq!(judge::holds_what_was_asked(&input, &changed, &parent, &after), Err("column CATEGORY of the row".into()));
}

fn run(rounds: usize, seed: u64) {
    let mut cases: Vec<Case> = SAVES
        .iter()
        .map(|id| {
            let (input, parent, after) = replay(id);
            Case { input, parent, after }
        })
        .collect();
    let (input, parent, after) = edited();
    cases.push(Case { input, parent, after });
    let shapes: Vec<Shape> = cases.iter().map(shape).collect();
    let mut dice = Dice(seed);
    let (mut accepted, mut good) = (0, 0);
    let mut wrong: BTreeMap<String, (usize, String)> = BTreeMap::new();
    let mut strict: BTreeMap<String, usize> = BTreeMap::new();
    let mut kinds: BTreeMap<&str, usize> = BTreeMap::new();
    for round in 0..rounds {
        let n = round % cases.len();
        let c = &cases[n];
        let mut input = c.input.clone();
        let mut book = c.after.clone();
        let mut said = damage(&mut dice, c, &shapes[n], &mut input, &mut book);
        *kinds.entry(said).or_default() += 1;
        if dice.below(4) == 0 {
            let second = damage(&mut dice, c, &shapes[n], &mut input, &mut book);
            *kinds.entry(second).or_default() += 1;
            *kinds.entry("two at once").or_default() += 1;
            said = second;
        }
        follow(&mut input, &c.parent, &book);
        let ok = check(&input, &c.parent, &book, None);
        let fair = judge::holds_what_was_asked(&c.input, &input, &c.parent, &book);
        accepted += usize::from(ok.is_ok());
        good += usize::from(fair.is_ok());
        let id = SAVES.get(n).copied().unwrap_or("sccv edit");
        match (ok, fair) {
            (Ok(_), Err(why)) => {
                let entry = wrong.entry(format!("{id}: {said}: {why}")).or_insert((0, format!("round {round}")));
                entry.0 += 1;
            }
            (Err(e), Ok(())) => *strict.entry(format!("{id}: {said}: {} {}", e[0].code, e[0].why)).or_default() += 1,
            _ => {}
        }
    }
    println!("{rounds} saves, {accepted} accepted, {good} good, {} kinds accepted by mistake", wrong.len());
    println!("{kinds:?}");
    for (what, (n, first)) in &wrong {
        println!("WRONG {n} {what} ({first})");
    }
    for (what, n) in &strict {
        println!("STRICT {n} {what}");
    }
    assert!(wrong.is_empty(), "accepted by mistake");
    assert!(strict.is_empty(), "a good save was refused");
    // The dice must bring both answers, or this test says nothing.
    assert!(accepted > rounds / 100 && good < rounds / 2, "{accepted} {good}");
}

#[test]
fn a_damaged_save_is_never_accepted() {
    let rounds = std::env::var("RANDOM_SAVES").ok().map_or(1_500, |n| n.parse().expect("a number"));
    let seed = std::env::var("RANDOM_SEED").ok().map_or(0x1994_2026, |n| n.parse().expect("a number"));
    run(rounds, seed);
}
