//! Change one bit in every byte of every file that a real save touched. Nothing may get through that is not listed here with
//! its reason. The normal run changes one bit in each byte, and another one in the next byte.
//! For all eight: SWEEP=all cargo test --release -p check --test sweep
mod saves;

use check::{book_sha, check};
use saves::replay;
use std::collections::{BTreeMap, BTreeSet};

/// The places in each file where a changed bit got through. Every byte near a real change is tried, and of the others one in
/// `step`. With SWEEP=all that is every byte of a file, but for the two large ones of the register.
fn through(id: &str, step: usize) -> BTreeMap<String, BTreeSet<usize>> {
    let (input, parent, after) = replay(id);
    check(&input, &parent, &after, None).expect("the real save");
    let all = std::env::var("SWEEP").is_ok_and(|v| v == "all");
    let (mut good, mut tried) = (BTreeMap::<String, BTreeSet<usize>>::new(), 0);
    let touched: Vec<_> = after.files.keys().filter(|n| parent.files[*n] != after.files[*n]).cloned().collect();
    assert!(touched.len() > 1, "{id}");
    let mut book = after.clone();
    for name in touched {
        let (old, new) = (&parent.files[&name], &after.files[&name]);
        let moved: Vec<usize> = (0..new.len()).filter(|&at| old.get(at) != new.get(at)).collect();
        let near = |at: usize| moved.iter().any(|m| m.abs_diff(at) <= 20);
        for at in (0..new.len()).filter(|&at| {
            near(at)
                || at
                    % (if new.len() > 10_000 {
                        997
                    } else if all {
                        1
                    } else if new.len() > 5_000 {
                        // Two tables with long rows. All their bytes take two minutes.
                        step.max(23)
                    } else {
                        step
                    })
                    == 0
        }) {
            for bit in (0..8).filter(|bit| all || at % 8 == *bit) {
                book.files.get_mut(&name).expect("file")[at] ^= 1 << bit;
                let mut said = input.clone();
                said.draft.sha = book_sha(&book.files);
                if check(&said, &parent, &book, None).is_ok() {
                    good.entry(name.clone()).or_default().insert(at);
                }
                book.files.get_mut(&name).expect("file")[at] ^= 1 << bit;
                tried += 1;
            }
        }
    }
    println!("{id}: {tried} changes, through {:?}", good.iter().map(|(n, at)| (n, at.len())).collect::<Vec<_>>());
    assert!(tried > 400, "{id}: {tried}");
    good
}

/// The bytes of a Clipper index with one page that lead nowhere. This reads the raw bytes again and shares no code with ours.
fn idle(d: &[u8]) -> BTreeSet<usize> {
    let two = |at: usize| usize::from(d[at]) + 256 * usize::from(d[at + 1]);
    let (item, most, page) = (two(12), two(18), two(4));
    assert_eq!((d.len(), page), (2048, 1024));
    let mut idle: BTreeSet<usize> = (0..d.len()).collect();
    let mut used = |from: usize, len: usize| idle.retain(|at| !(from..from + len).contains(at));
    let rule = d[22..].iter().position(|&b| b == 0).expect("the end of the rule") + 1;
    // The kind, the first page, the free page, the sizes, the rule for the key, and the mark that leaves out equal keys.
    // Bytes 2 and 3 count something for the program itself and say nothing about a record.
    [(0, 2), (4, 18), (22, rule), (278, 1)].into_iter().for_each(|(at, len)| used(at, len));
    // How many keys, and the list of all places, also of the free ones.
    used(page, 2 + 2 * (most + 1));
    let count = two(page);
    (0..=count).for_each(|n| used(page + two(page + 2 + 2 * n), if n < count { item } else { 4 }));
    idle
}

/// The same for a FoxPro index with one page of names and one page of keys.
fn idle_foxpro(d: &[u8]) -> BTreeSet<usize> {
    assert_eq!(d.len(), 3072);
    // In each of the two headers four bytes that are empty and that nobody explains.
    let mut idle: BTreeSet<usize> = (8..12).chain(1544..1548).collect();
    for page in [1024, 2560] {
        // After the numbers and before the letters are the bytes for the next key.
        let first = page + 24 + usize::from(d[page + 2]) * usize::from(d[page + 23]);
        idle.extend(first..first + usize::from(d[page + 12]) + 256 * usize::from(d[page + 13]));
    }
    idle
}

/// Nothing in the table gets through. In an index, only bytes that lead nowhere: what stood there before is no key any more.
#[test]
fn no_changed_bit_of_a_book_that_we_can_read_gets_through() {
    for (id, indexes) in [
        ("sccv", &["CVICLI1.NTX"][..]),
        ("fluxo-1", &["BANCONT.NTX", "BANNRO.NTX"]),
        ("alankar", &["ADDRESS.CDX"]),
        ("camera3", &["SOCIOS01.CDX", "SOCIOS02.CDX"]),
    ] {
        let after = replay(id).2;
        for (name, places) in through(id, 1) {
            assert!(indexes.contains(&name.as_str()), "{id} {name}: {places:?}");
            let index = &after.files[&name];
            let idle = if name.ends_with(".CDX") { idle_foxpro(index) } else { idle(index) };
            let more: Vec<_> = places.difference(&idle).copied().collect();
            assert!(more.is_empty(), "{id} {name}: {more:?}");
        }
    }
}

/// Files that nobody here can read as a whole. Only the bytes that real saves changed may change, and in the time and the number
/// of the run only to another digit.
#[test]
fn only_a_file_that_nobody_can_read_lets_a_changed_bit_through() {
    let got = through("dhpos", 23);
    let places = |name: &str| got.get(name).cloned().unwrap_or_default();
    assert!(got.keys().all(|name| ["POLE.DAT", "WLSDFKJN.DRY"].contains(&name.as_str())), "{got:?}");
    // One byte of the price sign that nobody can explain, and the number and the time of this run.
    assert_eq!(places("POLE.DAT"), BTreeSet::from([58]));
    let printed: BTreeSet<usize> = (82..86).chain(116..118).chain(119..121).collect();
    assert!(!places("WLSDFKJN.DRY").is_empty() && places("WLSDFKJN.DRY").is_subset(&printed), "{got:?}");
}
