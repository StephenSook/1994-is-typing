//! The saves of docs/spikes/eac.md: Camera 3 wrote names with accents. This looks only at the kept bytes, not at what the checker makes of them.
mod saves;

use saves::replay;

/// Each save on the clean book. `replay` compares the whole book before and after with its SHA-256.
fn names() -> impl Iterator<Item = String> {
    let one = (1..=26).map(|n| format!("{n:02}"));
    one.chain(["plain", "others", "pair-1", "pair-3", "dead-1", "dead-2", "dead-3", "maria", "jose"].map(String::from))
        .map(|id| format!("camera3-eac-{id}"))
}

#[test]
fn the_kept_books_are_whole_and_hold_the_letters_that_we_send() {
    let mut letters = std::collections::BTreeSet::new();
    for id in names() {
        let (input, parent, after) = replay(&id);
        let contract::Job::Add { values, .. } = &input.job else { panic!("{id}") };
        let name = &values["name"];
        let sent = text::encode_proven(name, &input.map.text).expect("letters that the map lets through");
        let (table, old) = (&after.files["SOCIOS.DBF"], parent.files["SOCIOS.DBF"].len());
        // The new row stands where the end mark was: a space, five places for the number, then the name.
        let cell = &table[old - 1 + 6..old - 1 + 6 + 33];
        assert_eq!(cell.trim_ascii_end(), sent, "{id}");
        letters.extend(name.chars());
    }
    for c in "\u{e1}\u{e0}\u{e2}\u{e3}\u{e9}\u{ea}\u{ed}\u{f3}\u{f4}\u{f5}\u{fa}\u{fc}\u{e7}".chars() {
        assert!(letters.contains(&c) && letters.contains(&c.to_uppercase().next().expect("capital")), "{c}");
    }
}
