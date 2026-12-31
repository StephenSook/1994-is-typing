mod common;

use common::map;
use std::collections::BTreeMap;
use text::{Table, decode, encode};

#[test]
fn arabic_percent_is_not_ascii_percent() {
    let arabic = map("cp864");
    assert_eq!(decode(b"%", &arabic).expect("percent"), "٪");
    assert!(encode("%", &arabic).is_err());
    assert_eq!(encode("٪", &arabic).expect("Arabic percent"), b"%");
}

#[test]
fn double_letters_are_listed() {
    // Some control pictures also have a printable byte. Only the latter can be stored.
    for name in Table::names() {
        let table = Table::by_name(name).expect("table");
        let mut pictures = BTreeMap::<_, Vec<_>>::new();
        for b in 0..=255 {
            if let Some(c) = table.picture(b) {
                pictures.entry(c).or_default().push(b);
            }
        }
        pictures.retain(|_, bytes| bytes.len() > 1);
        let mut expected = BTreeMap::from([(' ', vec![0, 32])]);
        match name {
            "cp775" | "cp850" | "cp857" | "cp858" => expected.extend([('¶', vec![20, 0xf4]), ('§', vec![21, 0xf5])]),
            "cp852" | "cp869" => expected.extend([('§', vec![21, 0xf5])]),
            "cp855" => expected.extend([('§', vec![21, 0xfd])]),
            "cp863" => expected.extend([('¶', vec![20, 0x86]), ('§', vec![21, 0x8f])]),
            "kamenicky" => expected.extend([('§', vec![21, 0xad])]),
            "mik" => expected.extend([('§', vec![21, 0xd6])]),
            _ => {}
        }
        assert_eq!(pictures, expected, "{name}");
        for (letter, bytes) in pictures {
            assert_eq!(table.byte(letter), Some(bytes[1]));
            assert_eq!(table.letter(bytes[0]), None);
        }
    }
}

fn reference() -> BTreeMap<&'static str, Vec<Option<char>>> {
    let mut rows = BTreeMap::new();
    for line in include_str!("../gen/iconv.txt").lines().chain(include_str!("../gen/dosbox.txt").lines()) {
        let mut fields = line.split_whitespace();
        let name = fields.next().expect("table name");
        let row: Vec<_> = fields
            .enumerate()
            .map(|(b, value)| {
                if b < 32 || b == 127 || value == "-" {
                    None
                } else {
                    Some(char::from_u32(u32::from_str_radix(value, 16).expect("hex")).expect("letter"))
                }
            })
            .collect();
        assert_eq!(row.len(), 256, "{name}");
        assert!(rows.insert(name, row).is_none());
    }
    assert!(rows.len() >= 24);
    assert_eq!(rows.keys().copied().collect::<Vec<_>>(), {
        let mut names: Vec<_> = Table::names().collect();
        names.sort_unstable();
        names
    });
    rows
}

#[test]
fn defined_bytes_match_reference() {
    for (name, row) in reference() {
        let table = Table::by_name(name).expect("table");
        for (b, expected) in (0..=255).zip(row) {
            assert_eq!(table.letter(b), expected, "{name} {b:02x}");
            if b >= 32 && b != 127 {
                assert_eq!(table.picture(b), expected, "{name} {b:02x}");
            }
        }
    }
}

#[test]
fn undefined_bytes_are_rejected() {
    for (name, row) in reference() {
        let bytes: Vec<_> = (0..=255).collect();
        let bad: Vec<_> =
            row.iter().enumerate().filter(|(_, c)| c.is_none()).map(|(at, _)| contract::BadByte { at, byte: bytes[at] }).collect();
        assert_eq!(decode(&bytes, &map(name)), Err(text::TextError::Bytes(bad)), "{name}");
    }
}

#[test]
fn every_other_byte_round_trips() {
    for (name, row) in reference() {
        let map = map(name);
        let bytes: Vec<u8> = (0..=255).zip(&row).filter_map(|(b, c)| c.map(|_| b)).collect();
        let text: String = row.into_iter().flatten().collect();
        assert_eq!(decode(&bytes, &map).expect("defined"), text, "{name}");
        assert_eq!(encode(&text, &map).expect("encodable"), bytes, "{name}");
    }
}

#[test]
fn named_dos_variants_have_their_own_letters() {
    for (name, word, bytes) in [
        ("mazovia", "Łódź", &[0x9c, 0xa2, b'd', 0xa6][..]),
        ("kamenicky", "ČŠŤ", &[0x80, 0x9b, 0x86]),
        ("mik", "Яя№", &[0x9f, 0xbf, 0xd5]),
        ("cwi-2", "ŐőŰű", &[0xa7, 0x93, 0x98, 0x96]),
    ] {
        assert_eq!(encode(word, &map(name)).expect("known letters"), bytes);
    }
    assert!(Table::by_name("867").is_none());
}

#[test]
fn dosbox_arabic_extensions_must_be_chosen_by_name() {
    let standard = Table::by_name("cp864").expect("standard");
    let dosbox = Table::by_name("cp864-dosbox").expect("DOSBox Staging");
    assert_eq!(standard.letter(0x9b), None);
    assert_eq!(dosbox.letter(0x9b), Some('\u{fef9}'));
    assert_eq!(standard.letter(0xf1), Some('\u{651}'));
    assert_eq!(dosbox.letter(0xf1), Some('\u{fe7c}'));
    assert_ne!(standard.sha(), dosbox.sha());
}
