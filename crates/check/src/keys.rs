//! When two keys name one record.
//!
//! A number is compared as a number and a text as text, and the column says which one it is. For a new record the rule is
//! stricter: its key may not even look like another one, because nobody could say later which of the two is meant.
use crate::{Reason, reason, values};
use contract::{Column, FormMap, Row, RowChange, Table};
use std::collections::BTreeSet;

pub fn column<'a>(t: &'a Table, name: &str) -> Result<&'a Column, Reason> {
    t.columns.iter().find(|c| c.name == name && !name.is_empty()).ok_or_else(|| reason("key", &t.file, "the key column is missing"))
}

/// `+023`, `23.0` and `23` are one number. None when it is no number, like the stars of a number that did not fit.
pub fn number(s: &str) -> Option<String> {
    let s = s.trim();
    let digits = s.strip_prefix(['-', '+']).unwrap_or(s);
    let (whole, part) = digits.split_once('.').unwrap_or((digits, ""));
    if whole.len() + part.len() == 0 || !whole.bytes().chain(part.bytes()).all(|b| b.is_ascii_digit()) {
        return None;
    }
    let (whole, part) = (whole.trim_start_matches('0'), part.trim_end_matches('0'));
    let minus = if s.starts_with('-') && !(whole.is_empty() && part.is_empty()) { "-" } else { "" };
    Some(format!("{minus}{whole}.{part}"))
}

fn is_number(c: &Column) -> bool {
    !matches!(c.kind.as_str(), "C" | "D" | "L" | "M" | "text" | "text-nul" | "text-len" | "padding")
}

/// The key is a number to the program. The cash register keeps its stock numbers as text, but its index marks each item
/// by the value of the number, so there a zero in front makes no other item.
fn by_value(file: &str, c: &Column) -> bool {
    is_number(c) || values::is_stock(file, c)
}

/// Two people can have one name, and the old program lets them. Numbers are given by the program, so two of them are a fault.
/// A table with texts in another file is left out: there we look for a record by its key alone.
pub fn may_repeat(t: &Table, c: &Column) -> bool {
    c.kind == "C" && t.columns.iter().all(|c| c.kind != "M")
}

/// A job from a phone names its record by the key, so no other record may have the same one.
pub fn alone(t: &Table, key: &str) -> Result<(), Reason> {
    if t.live().filter(|r| r.key == key).nth(1).is_some() {
        return Err(reason("key", &t.file, "cannot say: two records have this key, and nobody knows which one is meant"));
    }
    Ok(())
}

/// One name for every way to write this key. Every question about "the same record" goes through here.
pub fn identity(file: &str, c: &Column, key: &str) -> String {
    number(key).filter(|_| by_value(file, c)).unwrap_or_else(|| key.to_owned())
}

/// What a person, or the index of a program, can take for the same key: another case, or spaces at the ends.
fn looks(file: &str, c: &Column, key: &str) -> String {
    let name = identity(file, c, key);
    if by_value(file, c) { name } else { name.trim().chars().map(capital).collect() }
}

/// The capital of a letter, when the two are one pair. One letter stays one letter, as in the old program, which changes one
/// byte at a time: the German sharp s has no capital there, and the Turkish i without a dot is not the i with one.
pub fn capital(c: char) -> char {
    let mut all = c.to_uppercase();
    match (all.next(), all.next()) {
        (Some(big), None) if big.to_lowercase().eq([c]) => big,
        _ => c,
    }
}

/// Compare additions with one another and with every old name, even a name removed in this visit.
/// Two old names may already look alike. They do not stop an unrelated addition.
pub fn distinct<'a>(before: &Table, c: &Column, mut added: impl Iterator<Item = &'a str>) -> Result<(), Reason> {
    let mut names = BTreeSet::new();
    if added.any(|key| !names.insert(looks(&before.file, c, key)))
        || (!names.is_empty() && before.live().any(|row| names.contains(&looks(&before.file, c, &row.key))))
    {
        return Err(reason("key", &before.file, "another record has this key, or one that looks the same"));
    }
    Ok(())
}

/// A typed add also needs a free row and the bytes the program itself would write.
pub fn is_new(before: &Table, map: &FormMap, c: &Column, new: &Row) -> Result<(), Reason> {
    distinct(before, c, std::iter::once(new.key.as_str()))?;
    if before.live().any(|r| r.number == new.number) {
        return Err(reason("key", &before.file, "another record occupies this row"));
    }
    let raw = new.values.get(&c.name).ok_or_else(|| reason("key", &before.file, "the new key cannot be read"))?;
    if !as_written(c, map, raw, new.bytes.get(&c.name)) {
        return Err(reason("key", &before.file, NOT_AS_WRITTEN));
    }
    Ok(())
}

/// The program gave this number by itself. It is above zero and above every number that lives.
pub fn is_highest(before: &Table, key: &str) -> Result<(), Reason> {
    let value = |s: &str| s.trim().parse::<i64>().ok();
    let highest = before.live().filter_map(|r| value(&r.key)).fold(0, i64::max);
    if value(key).is_none_or(|n| n <= highest) {
        return Err(reason("key", &before.file, "the program gives a new record a number above all others, and this one is not"));
    }
    Ok(())
}

const NOT_AS_WRITTEN: &str = "the new key is not written as the program writes it";

fn as_written(c: &Column, map: &FormMap, raw: &str, bytes: Option<&String>) -> bool {
    (!is_number(c) || values::plain_number(raw, c.places))
        && values::stored(c, map, raw).is_none_or(|(_, whole)| bytes == Some(&text::raw_hex(&whole)))
}

/// A number that a job about the whole book brings into the key column. At the desk the program wrote it, so it has the
/// shape the program gives it. A book from outside may be older than the program, but its new keys must be numbers.
/// A key that was there before with the same bytes stays as it is.
pub fn brought(c: &Column, map: &FormMap, at_desk: bool, change: &RowChange) -> Result<(), Reason> {
    let bytes = change.after_bytes.as_ref().and_then(|b| b.get(&c.name));
    if !is_number(c) || change.before_bytes.as_ref().is_some_and(|b| b.get(&c.name) == bytes) {
        return Ok(());
    }
    let raw = change.after.as_ref().and_then(|v| v.get(&c.name)).map_or("", String::as_str);
    let places = raw.trim().split_once('.').map_or(0, |(_, part)| part.len());
    if number(raw).is_none() || places > usize::from(c.places) {
        return Err(reason("key", &change.file, "a new key is not a number of this column"));
    }
    if at_desk && !as_written(c, map, raw, bytes) {
        return Err(reason("key", &change.file, NOT_AS_WRITTEN));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::capital;

    /// Every letter that any of our tables has, and the Turkish ones, which change into the capital of another letter.
    #[test]
    fn a_letter_has_one_capital_or_none() {
        let word = |s: &str| s.chars().map(capital).collect::<String>();
        assert_eq!(word("straße, ÿ é ñ я ω"), "STRAßE, Ÿ É Ñ Я Ω");
        assert_eq!(word("ıİiI ŉ ǰ ﬁ ſ ς"), "ıİII ŉ ǰ ﬁ ſ ς");
        for c in ('\0'..='\u{ffff}').filter(|c| c.is_alphabetic()) {
            assert!(capital(c) == c || capital(c).to_lowercase().eq([c]), "{c}");
        }
    }
}
