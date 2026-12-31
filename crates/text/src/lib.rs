//! Letter tables of old computers, proven letter by letter.
//!
//! A table has a name, never only a number. Nothing here ever puts in a stand-in letter:
//! a letter that does not fit comes back as an error that names it.

#[rustfmt::skip]
mod tables;

mod codec;
mod evidence;
pub mod order;

pub use codec::{TextError, decode, encode, encode_all_tables, encode_proven, raw_hex};
pub use evidence::{count_words, tables_for_box_lines, telling_box_bytes};
use sha2::{Digest, Sha256};

/// What the old screen draws for bytes 0 to 31 and 127, in every table here.
const LOW: [char; 32] = [
    ' ', '☺', '☻', '♥', '♦', '♣', '♠', '•', '◘', '○', '◙', '♂', '♀', '♪', '♫', '☼', '►', '◄', '↕', '‼', '¶', '§', '▬', '↨', '↑', '↓', '→',
    '←', '∟', '↔', '▲', '▼',
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Table {
    name: &'static str,
    high: &'static [Option<char>; 128],
}

impl Table {
    pub fn by_name(name: &str) -> Option<Self> {
        tables::HIGH.iter().find(|(n, _)| *n == name).map(|(name, high)| Self { name, high })
    }

    pub fn names() -> impl Iterator<Item = &'static str> {
        tables::HIGH.iter().map(|(n, _)| *n)
    }

    pub fn name(&self) -> &'static str {
        self.name
    }

    /// The letter a stored byte stands for. Control bytes are no letters.
    pub fn letter(&self, byte: u8) -> Option<char> {
        match byte {
            0x20..=0x7e => Some(tables::printable(self.name, byte)),
            0x80.. => self.high[usize::from(byte - 0x80)],
            _ => None,
        }
    }

    /// The picture the old screen shows for a byte. Unlike `letter`, bytes 0 to 31 have one.
    pub fn picture(&self, byte: u8) -> Option<char> {
        match byte {
            0..=0x1f => Some(LOW[usize::from(byte)]),
            0x7f => Some('⌂'),
            _ => self.letter(byte),
        }
    }

    pub fn byte(&self, letter: char) -> Option<u8> {
        (0x20..=0xffu8).find(|b| self.letter(*b) == Some(letter))
    }

    /// A hash of all 256 places, so two sides can prove that they use the same table.
    pub fn sha(&self) -> [u8; 32] {
        let mut h = Sha256::new();
        for b in 0..=255u8 {
            h.update(self.letter(b).map_or(0, u32::from).to_le_bytes());
        }
        h.finalize().into()
    }

    pub fn sha_hex(&self) -> String {
        raw_hex(&self.sha())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use contract::{BadLetter, LetterMap, LetterWhy};

    #[test]
    fn portuguese_word_in_two_tables() {
        let t860 = Table::by_name("cp860").expect("cp860");
        let t850 = Table::by_name("cp850").expect("cp850");
        assert_eq!(t860.byte('ã'), Some(0x84));
        assert_eq!(t850.byte('ã'), Some(0xc6));
        assert_ne!(t860.sha(), t850.sha());
    }

    #[test]
    fn a_letter_that_does_not_fit_is_named() {
        let map = LetterMap {
            table: "cp860".into(),
            table_sha: Table::by_name("cp860").expect("cp860").sha_hex(),
            proof: contract::LetterProof::None,
            evidence_id: None,
            order: contract::LetterOrder::Logical,
            shaped: false,
        };
        assert_eq!(encode("ł", &map), Err(TextError::Letters(vec![BadLetter { at: 0, letter: "ł".into(), why: LetterWhy::NotInTable }])));
        assert_eq!(decode(&encode("não", &map).expect("fits"), &map).expect("letters"), "não");
    }
}
