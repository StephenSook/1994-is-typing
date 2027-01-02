//! What counts as found in the file. The saves are real ones of the old programs, and a change of one byte makes another file.
#[allow(dead_code)]
#[path = "../../check/tests/saves/mod.rs"]
mod saves;

use contract::{BookSource, FormMap, Vals};
use finder::learn::evidence::LAYOUTS;
use finder::learn::saved::found;

/// The save of this program: its map, the files before and after it, and what was typed.
fn real(save: &str) -> (FormMap, BookSource, BookSource, Vals) {
    // The captures are kept for the tests of the checker, and their paths start there.
    std::env::set_current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../check")).expect("folder");
    let (input, mut before, mut after) = saves::replay(save);
    if save == "dhpos" {
        // The cash register has no DBF table, so a person describes its file first.
        let layouts = serde_json::to_vec(&before.tables).expect("layouts");
        for book in [&mut before, &mut after] {
            book.files.insert(LAYOUTS.into(), layouts.clone());
        }
    }
    let typed = input.job.values().expect("values").clone();
    (input.map, before, after, typed)
}

#[test]
fn a_real_save_is_found_byte_for_byte() {
    for save in ["sccv", "marjan-1"] {
        let (map, before, after, typed) = real(save);
        assert_eq!(found(&map, &before.files, &after.files, &typed), Ok(()), "{save}");
        for key in map.boxes.iter().map(|b| &b.key) {
            let other = [typed.clone(), [(key.clone(), "7".to_owned())].into()].into_iter().flatten().collect();
            assert!(found(&map, &before.files, &after.files, &other).expect_err(key).ends_with(&format!(": {key}")), "{save}");
        }
        assert!(found(&map, &before.files, &before.files, &typed).is_err() && found(&map, &after.files, &after.files, &typed).is_err());
    }
}

/// The cash register fills one column of text with spaces and another one with zeros. We know one fill for each kind, so this is a no.
#[test]
fn another_fill_than_the_one_that_we_know_is_a_no() {
    let (map, before, after, typed) = real("dhpos");
    assert_eq!(
        found(&map, &before.files, &after.files, &typed),
        Err("other bytes than the typed ones stand in the file for: stock".into())
    );
}

/// Red before: a record with Cafe and the key K11 was the proof for the typed Café and K16, because accents were folded.
#[test]
fn any_other_byte_is_a_no() {
    let (map, before, after, typed) = real("sccv");
    let (file, name) =
        (map.file.as_str(), map.boxes.iter().find(|b| b.mask.is_none() && b.date.is_none() && typed[&b.key].len() > 8).expect("a name"));
    let at = after.files[file].windows(8).rposition(|w| w == &typed[&name.key].as_bytes()[..8]).expect("its place");
    let bytes = |change: &dyn Fn(&mut Vec<u8>)| {
        let mut files = after.files.clone();
        change(files.get_mut(file).expect("file"));
        found(&map, &before.files, &files, &typed)
    };
    assert_eq!(bytes(&|_| ()), Ok(()), "the control");
    for other in [after.files[file][at].to_ascii_lowercase(), 0x80, b' ', 0] {
        assert!(bytes(&|b| b[at] = other).is_err(), "{other}");
    }
    assert!(bytes(&|b| b[at + typed[&name.key].len()] = 0).is_err(), "the fill is a part of the column");
    let (header, record) = (
        usize::from(u16::from_le_bytes([after.files[file][8], after.files[file][9]])),
        usize::from(u16::from_le_bytes([after.files[file][10], after.files[file][11]])),
    );
    let last = header + (after.files[file].len() - 1 - header) / record * record - record;
    assert!(bytes(&|b| b[last] = b'*').is_err(), "a deleted record");
    assert!(bytes(&|b| b[header + 3] ^= 1).is_err(), "an old record changed");
    let twice = |b: &mut Vec<u8>| {
        let more = b[last..last + record].to_vec();
        b.splice(last..last, more);
        let rows = u32::from_le_bytes([b[4], b[5], b[6], b[7]]) + 1;
        b[4..8].copy_from_slice(&rows.to_le_bytes());
    };
    assert!(bytes(&twice).is_err(), "two new records");
}
