use crate::error;
use contract::{FileError, FileProblem, Row, Vals};

pub(crate) fn letters(file: &str, at: usize, bytes: &[u8], table: &text::Table) -> Result<String, FileError> {
    bytes
        .iter()
        .enumerate()
        .map(|(i, &b)| {
            table
                .letter(b)
                .ok_or_else(|| error(file, FileProblem::UnknownLetter, Some(at + i), "this byte has no letter in the selected table"))
        })
        .collect()
}

/// A memo has real line breaks (CR LF) and soft ones (8D LF) where the old editor wrapped a line in place of a space.
pub(crate) fn memo_letters(file: &str, at: usize, bytes: &[u8], table: &text::Table) -> Result<String, FileError> {
    let (mut out, mut from, mut i) = (String::new(), 0, 0);
    while i < bytes.len() {
        let line_break = match bytes[i..] {
            [0x0d, 0x0a, ..] => '\n',
            [0x8d, 0x0a, ..] => ' ',
            _ => {
                i += 1;
                continue;
            }
        };
        out.push_str(&letters(file, at + from, &bytes[from..i], table)?);
        out.push(line_break);
        i += 2;
        from = i;
    }
    out.push_str(&letters(file, at + from, &bytes[from..], table)?);
    Ok(out)
}

/// One dirty byte in one old record must not close the whole book. A value that cannot be read is left out,
/// never guessed. Its bytes are always kept, so a change is still seen and a new record without it is refused.
pub(crate) fn readable(value: Result<String, FileError>) -> Result<Option<String>, FileError> {
    match value {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.code == FileProblem::UnknownLetter => Ok(None),
        Err(e) => Err(e),
    }
}

pub(crate) fn hex(bytes: &[u8]) -> String {
    const DIGITS: &[u8] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &byte in bytes {
        out.push(DIGITS[(byte >> 4) as usize] as char);
        out.push(DIGITS[(byte & 15) as usize] as char);
    }
    out
}

pub(crate) fn row(number: u32, deleted: bool, key: &str, values: Vals, bytes: Vals) -> Row {
    // Double the reserved prefix on literal text. Raw hex can never contain a second colon.
    let name = match values.get(key) {
        Some(text) if text.starts_with("hex:") => format!("hex:{text}"),
        Some(text) => text.clone(),
        None => format!("hex:{}", bytes.get(key).map_or("", String::as_str)),
    };
    Row { number, deleted, key: name, values, bytes }
}
