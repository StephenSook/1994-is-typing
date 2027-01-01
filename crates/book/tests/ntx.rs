//! The indexes of the real books, and random damage to them.
use book::ntx::read;
use std::{collections::BTreeSet, fs, path::PathBuf};

fn real() -> Vec<(String, Vec<u8>)> {
    let folders = ["../../programs/sccv/book", "../../programs/fluxo/book", "../check/tests/books/marjan/book"];
    let files = folders.iter().flat_map(|f| fs::read_dir(f).expect("folder")).map(|e| e.expect("file").path());
    let mut files: Vec<PathBuf> = files.filter(|p| p.extension().is_some_and(|e| e == "NTX")).collect();
    files.sort();
    files.into_iter().map(|p| (p.file_name().expect("name").to_string_lossy().into(), fs::read(&p).expect("bytes"))).collect()
}

#[test]
fn reads_every_index_of_the_real_books() {
    let mut full = 0;
    let books = real();
    assert_eq!(books.len(), 34);
    for (name, bytes) in &books {
        let index = read(bytes).unwrap_or_else(|| panic!("{name}"));
        let records: BTreeSet<u32> = index.entries.iter().map(|e| e.0).collect();
        assert!(records.iter().copied().eq(1..=index.entries.len() as u32), "{name}");
        assert!(index.entries.windows(2).all(|w| w[0].1 <= w[1].1), "{name}");
        assert!(index.entries.iter().all(|e| e.1.len() == index.key_len), "{name}");
        full += usize::from(!index.entries.is_empty());
    }
    assert_eq!(full, 10);
    let find = |name: &str| read(&books.iter().find(|b| b.0 == name).expect(name).1).expect(name);
    let customers = find("CVICLI1.NTX");
    assert_eq!((customers.expression, customers.entries.len()), ("codcli", 22));
    assert_eq!(customers.entries[21], (22, &b"00022"[..]));
    // Two pages of keys under a root, and an order that is not the order of the records.
    let names = find("PROGNAME.NTX");
    assert_eq!(names.expression, "UPPER(name)+disknr");
    assert_eq!((names.entries[0].0, names.entries[1].0), (2, 1));
}

/// Pages of three keys, one above the other, made by hand.
#[test]
fn reads_a_tree_of_three_levels_and_refuses_a_loop() {
    let page = |file: &mut Vec<u8>, items: &[(u32, u32, u8)], last: u32| {
        let at = file.len();
        file.resize(at + 1024, 0);
        file[at] = items.len() as u8;
        // The last place is free.
        for (i, (left, record, key)) in items.iter().copied().chain([(last, 0, 0)]).chain([(0, 0, 0); 4]).take(4).enumerate() {
            let item = 10 + 9 * i;
            file[at + 2 + 2 * i] = item as u8;
            file[at + item..at + item + 4].copy_from_slice(&left.to_le_bytes());
            file[at + item + 4..at + item + 8].copy_from_slice(&record.to_le_bytes());
            file[at + item + 8] = key;
        }
    };
    let mut file = vec![0; 1024];
    for (at, value) in [(0, 6), (12, 9), (14, 1), (18, 3), (20, 1), (22, b'K')] {
        file[at] = value;
    }
    file[4..8].copy_from_slice(&5120u32.to_le_bytes());
    page(&mut file, &[(0, 1, b'a'), (0, 2, b'b')], 0); // 1024
    page(&mut file, &[(0, 4, b'd')], 0); // 2048
    page(&mut file, &[(1024, 3, b'c')], 2048); // 3072
    page(&mut file, &[(0, 6, b'f')], 0); // 4096
    page(&mut file, &[(3072, 5, b'e')], 4096); // 5120
    let index = read(&file).expect("tree");
    assert_eq!(index.entries, (1..=6u8).map(|n| (u32::from(n), &b"abcdef"[usize::from(n) - 1..usize::from(n)])).collect::<Vec<_>>());
    // The leaf at the bottom leads back to the top, to itself, or to a page twice.
    for back in [5120u32, 1024, 2048, 7] {
        let mut other = file.clone();
        other[1024 + 10..1024 + 14].copy_from_slice(&back.to_le_bytes());
        assert_eq!(read(&other), None, "{back}");
    }
}

/// It must never panic or run for ever, and what it reads must come from the file.
#[test]
fn random_damage_to_a_real_index() {
    let books: Vec<_> = real().into_iter().filter(|b| read(&b.1).is_some_and(|i| !i.entries.is_empty())).collect();
    let rounds = std::env::var("RANDOM_NTX").ok().map_or(40_000, |n| n.parse().expect("a number"));
    let mut seed = 0x1994_2026_u64;
    let mut dice = |n: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        (seed % n as u64) as usize
    };
    let (mut same, mut other, mut none) = (0, 0, 0);
    for round in 0..rounds {
        let (name, real) = &books[round % books.len()];
        let mut bytes = real.clone();
        for _ in 0..=dice(3) {
            // Mostly where the reader looks: the header, the places of the items, and the items.
            let at = match dice(4) {
                0 => dice(24),
                1 => 1024 + dice(180),
                _ => dice(bytes.len()),
            };
            bytes[at] = [dice(256) as u8, 0, 4, 255, bytes[at] ^ (1 << dice(8))][dice(5)];
        }
        if dice(10) == 0 {
            bytes.truncate(dice(bytes.len() + 1));
        }
        match read(&bytes) {
            None => none += 1,
            Some(index) => {
                assert!(index.entries.len() <= bytes.len() / 8, "{name} {round}");
                assert!(index.entries.iter().all(|(_, key)| key.len() == index.key_len), "{name} {round}");
                if Some(&index) == read(real).as_ref() { same += 1 } else { other += 1 }
            }
        }
    }
    println!("{rounds} damaged files: {none} refused, {other} read another way, {same} the same");
    assert!([same, other, none].iter().all(|n| *n > rounds / 50), "{same} {other} {none}");
}
