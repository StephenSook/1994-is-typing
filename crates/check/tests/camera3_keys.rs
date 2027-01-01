//! The checker about the real saves of docs/spikes/eac.md: names with accents, digits and signs, and two people whose names make the same key.
mod saves;

use check::{Input, NotInIndex, check};
use contract::{BookSource, Letters};
use saves::ask;

const INDEX: &str = "SOCIOS01.CDX";

/// These names were typed into the program letter by letter, some of them small, to see what its index does. Our form makes
/// capitals of them first, so here the boxes take every letter as it is.
fn replay(id: &str) -> (Input, BookSource, BookSource) {
    let (mut input, parent, after) = saves::replay(id);
    input.map.boxes.iter_mut().for_each(|b| b.letters = Letters::AsTyped);
    // Our form refuses this sign, because the box wants it pressed twice. Two saves show what the index makes of it.
    input.map.text.proven_letters.push('\'');
    (input, parent, after)
}

fn all() -> impl Iterator<Item = String> {
    let pairs = (1..=6).map(|n| format!("pair-{n}"));
    let dead = (1..=3).map(|n| format!("dead-{n}"));
    let rest = ["plain", "others"].map(String::from);
    let signs = (1..=14).map(|n| format!("sign-{n}")).chain((1..=6).map(|n| format!("sign-pair-{n}")));
    (1..=26).map(|n| format!("{n:02}")).chain(signs).chain(pairs).chain(dead).chain(rest).map(|id| format!("camera3-eac-{id}"))
}

/// JOSE and JOS\u{e9} make one key, and the list has each key only once. The second one is saved, and the program finds the first.
#[test]
fn every_real_name_is_accepted_and_the_answer_says_who_has_no_key() {
    let mut without = Vec::new();
    for id in all() {
        let (input, parent, after) = replay(&id);
        let answer = check(&input, &parent, &after, None).expect(&id);
        let same = parent.files[INDEX] == after.files[INDEX];
        assert_eq!(same, !answer.not_in_index.is_empty(), "{id}");
        without.extend(answer.not_in_index.into_iter().map(|n| (id.clone(), n)));
    }
    let note = |id: &str| {
        let of = |s: &str| s.to_owned();
        (
            format!("camera3-eac-{id}"),
            NotInIndex { file: of("SOCIOS.DBF"), key: of("24"), index: of(INDEX), same_as: Some(of("23")), boxes: Some(vec![of("name")]) },
        )
    };
    assert_eq!(without, ["pair-2", "pair-4", "pair-6"].map(note));
}

/// The note is about the record of this job. One that had no key before is not told again with every save.
#[test]
fn a_record_that_had_no_key_before_is_not_named_again() {
    let (input, _, before) = replay("camera3-eac-pair-2");
    // A visit at the desk that changes nothing starts from a book in which that record has no key.
    let answer = saves::on_the_book("desk", &input, &before, &before, &[]).expect("a visit");
    assert!(answer.not_in_index.is_empty());
}

/// A restore brings back a book that the shop knows, so nothing in it is new.
#[test]
fn a_restore_names_no_record() {
    let (input, before, after) = replay("camera3-eac-pair-2");
    for (kind, notes) in [("desk", 1), ("restore", 0)] {
        let answer = saves::on_the_book(kind, &input, &before, &after, &["24"]).expect(kind);
        assert_eq!(answer.not_in_index.len(), notes, "{kind}");
    }
}

/// Every letter of each key counts. Without the one that holds the key, the second record may not go without.
#[test]
fn another_letter_in_the_key_is_refused() {
    for id in all().filter(|id| !["pair-2", "pair-4", "pair-6"].iter().any(|p| id.ends_with(p))) {
        let (input, parent, after) = replay(&id);
        let (was, now) = (&parent.files[INDEX], &after.files[INDEX]);
        // The page has its entries first, then the free bytes, then the letters of the keys.
        let (count, free) = (usize::from(now[2562]), usize::from(now[2572]) + 256 * usize::from(now[2573]));
        let letters = 2560 + 24 + count * usize::from(now[2583]) + free;
        let text = (letters..was.len()).filter(|at| was[*at] != now[*at]);
        let mut tried = 0;
        for at in text {
            let mut other = after.clone();
            other.files.get_mut(INDEX).expect("index")[at] ^= 0x20;
            assert!(ask(&input, &parent, &other, None).is_err(), "{id} {at}");
            tried += 1;
        }
        assert!(tried > 0, "{id}");
    }
    let (input, parent, mut after) = replay("camera3-eac-pair-2");
    let row = after.files["SOCIOS.DBF"].len() - 1 - (after.files["SOCIOS.DBF"].len() - parent.files["SOCIOS.DBF"].len());
    assert_eq!(after.files["SOCIOS.DBF"][row + 6], b'S');
    after.files.get_mut("SOCIOS.DBF").expect("table")[row + 6] = b'T';
    assert_eq!(saves::whole_book("desk", &input, &parent, &after, &["24"]), Err("side"));
}
