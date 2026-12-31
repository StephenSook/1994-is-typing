use crate::Table;
use contract::{BadByte, BadLetter, LetterMap, LetterProof, LetterWhy, TextRule};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TextError {
    NoTables,
    UnknownTable(String),
    TableShaMismatch(String),
    Letters(Vec<BadLetter>),
    Bytes(Vec<BadByte>),
}

fn checked(map: &LetterMap) -> Result<Table, TextError> {
    let table = Table::by_name(&map.table).ok_or_else(|| TextError::UnknownTable(map.table.clone()))?;
    if table.sha_hex() != map.table_sha {
        return Err(TextError::TableShaMismatch(map.table.clone()));
    }
    Ok(table)
}

fn encode_letters(text: &str, byte: impl Fn(char) -> Result<u8, LetterWhy>) -> Result<Vec<u8>, TextError> {
    let mut out = Vec::with_capacity(text.len());
    let mut bad = Vec::new();
    for (at, c) in text.chars().enumerate() {
        match byte(c) {
            Ok(b) => out.push(b),
            Err(why) => bad.push(BadLetter { at, letter: c.to_string(), why }),
        }
    }
    if bad.is_empty() { Ok(out) } else { Err(TextError::Letters(bad)) }
}

/// Convert with one named map. For typing, use encode_proven with the whole rule.
pub fn encode(text: &str, map: &LetterMap) -> Result<Vec<u8>, TextError> {
    let table = checked(map)?;
    encode_letters(text, |c| table.byte(c).ok_or(LetterWhy::NotInTable))
}

/// The three maps can differ. Only the input map supplies the bytes to type.
/// A file mark alone is a hint, so even tested keys are limited to letters A-Z, a-z and digits.
pub fn encode_proven(text: &str, rule: &TextRule) -> Result<Vec<u8>, TextError> {
    let input = checked(&rule.input)?;
    checked(&rule.screen)?;
    checked(&rule.storage)?;
    let uncertain = [&rule.input, &rule.screen, &rule.storage].iter().any(|m| matches!(m.proof, LetterProof::None | LetterProof::Mark));
    encode_letters(text, |c| {
        if !rule.proven_letters.contains(c) || (uncertain && !c.is_ascii_alphanumeric()) {
            return Err(LetterWhy::NotProven);
        }
        input.byte(c).ok_or(LetterWhy::NotInTable)
    })
}

/// Check the finder's remaining candidates. Agreement alone does not prove a key.
pub fn encode_all_tables(text: &str, maps: &[LetterMap]) -> Result<Vec<u8>, TextError> {
    let tables = maps.iter().map(checked).collect::<Result<Vec<_>, _>>()?;
    let (first, rest) = tables.split_first().ok_or(TextError::NoTables)?;
    encode_letters(text, |c| {
        let entry = |t: &Table| t.byte(c).map(|b| (b, t.picture(b)));
        let expected = entry(first);
        if rest.iter().any(|t| entry(t) != expected) {
            return Err(LetterWhy::TwoTablesDisagree);
        }
        expected.map(|(b, _)| b).ok_or(LetterWhy::NotInTable)
    })
}

/// Stored bytes to text. Every byte that is no letter is listed.
pub fn decode(bytes: &[u8], map: &LetterMap) -> Result<String, TextError> {
    let table = checked(map)?;
    let mut out = String::with_capacity(bytes.len());
    let mut bad = Vec::new();
    for (at, &byte) in bytes.iter().enumerate() {
        match table.letter(byte) {
            Some(c) => out.push(c),
            None => bad.push(BadByte { at, byte }),
        }
    }
    if bad.is_empty() { Ok(out) } else { Err(TextError::Bytes(bad)) }
}

/// Keep the original bytes for a receipt, including leading zeroes.
pub fn raw_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(char::from(HEX[usize::from(b >> 4)]));
        out.push(char::from(HEX[usize::from(b & 15)]));
    }
    out
}
