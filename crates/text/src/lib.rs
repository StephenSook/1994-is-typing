//! Letter tables of old computers, proven letter by letter.
//!
//! A table has a name, never only a number. Nothing here ever puts in a stand-in letter:
//! a letter that does not fit comes back as an error that names it.

#[rustfmt::skip]
mod tables;

use contract::{BadByte, BadLetter, LetterMap, LetterWhy};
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
            0x20..=0x7e => Some(char::from(byte)),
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
        self.sha().iter().map(|b| format!("{b:02x}")).collect()
    }
}

/// Text to the bytes a program types or stores. Every letter that cannot go in is listed.
pub fn encode(text: &str, map: &LetterMap) -> Result<Vec<u8>, Vec<BadLetter>> {
    let table = Table::by_name(&map.table);
    let mut out = Vec::with_capacity(text.len());
    let mut bad = Vec::new();
    for (at, c) in text.chars().enumerate() {
        match table.and_then(|t| t.byte(c)) {
            Some(b) => out.push(b),
            None => bad.push(BadLetter { at, letter: c.to_string(), why: LetterWhy::NotInTable }),
        }
    }
    if bad.is_empty() { Ok(out) } else { Err(bad) }
}

/// Stored bytes to text. Every byte that is no letter is listed.
pub fn decode(bytes: &[u8], map: &LetterMap) -> Result<String, Vec<BadByte>> {
    let table = Table::by_name(&map.table);
    let mut out = String::with_capacity(bytes.len());
    let mut bad = Vec::new();
    for (at, b) in bytes.iter().enumerate() {
        match table.and_then(|t| t.letter(*b)) {
            Some(c) => out.push(c),
            None => bad.push(BadByte { at, byte: *b }),
        }
    }
    if bad.is_empty() { Ok(out) } else { Err(bad) }
}

#[cfg(test)]
mod tests {
    use super::*;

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
        assert_eq!(encode("ł", &map), Err(vec![BadLetter { at: 0, letter: "ł".into(), why: LetterWhy::NotInTable }]));
        assert_eq!(decode(&encode("não", &map).expect("fits"), &map).expect("letters"), "não");
    }
}
