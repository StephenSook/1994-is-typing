//! What has to hold in a table beyond what a reader needs. The reader shows a table that somebody brings, also an odd one. Here
//! every byte that means something has to mean something that we know.
use crate::dbf::{bad, memo, memo_of, short};
use contract::{BookSource, FileError, Table};
use std::collections::BTreeSet;

/// `table` is what the reader made of this file.
pub fn whole_table(source: &BookSource, table: &Table) -> Result<(), FileError> {
    let file = &table.file;
    let data = source.files.get(file).map_or(&[][..], Vec::as_slice);
    let head = data.get(..32).ok_or_else(|| short(file, data.len()))?;
    // Byte 28 says that the index file with the name of the table belongs to it. Nothing stands in the places around it.
    let (stem, _) = crate::split_extension(file);
    let own_index = source.files.contains_key(&format!("{stem}.CDX"));
    if head[12..28].iter().chain(&head[29..]).any(|b| *b != 0) || head[28] > u8::from(own_index) {
        return Err(bad(file, 12, "the head says something that we cannot read"));
    }
    if !crate::when::head_day_exists([head[1], head[2], head[3]]) {
        return Err(bad(file, 1, "the head has a day that does not exist"));
    }
    let two = |at: usize| usize::from(u16::from_le_bytes([head[at], head[at + 1]]));
    let (start, width) = (two(8), two(10));
    let mut texts = BTreeSet::new();
    for index in 0..table.rows.len() {
        let mut at = start + index * width + 1;
        for column in &table.columns {
            let raw = data.get(at..at + column.len as usize).ok_or_else(|| short(file, data.len()))?;
            match column.kind.as_str() {
                "D" if !real_date(raw) => return Err(bad(file, at, "a date that does not exist")),
                "M" => {
                    let (name, from, text) = memo(source, file, at, raw)?;
                    if !name.is_empty() {
                        texts.insert((from, from + text.len()));
                    }
                }
                _ => {}
            }
            at += raw.len();
        }
    }
    if table.columns.iter().any(|c| c.kind == "M") { memo_file(source, file, &texts) } else { Ok(()) }
}

/// Nothing, or a day of the calendar.
fn real_date(raw: &[u8]) -> bool {
    raw.iter().all(|b| *b == b' ') || std::str::from_utf8(raw).is_ok_and(crate::is_day)
}

/// The head of a memo file names the next free block. The next text goes there, so no text in use may stand behind it, and the
/// file ends before it. Two rows may share one text, but no text may reach into another one.
fn memo_file(source: &BookSource, file: &str, texts: &BTreeSet<(usize, usize)>) -> Result<(), FileError> {
    let (name, data, foxpro) = memo_of(source, file)?;
    let head = data.get(..512).ok_or_else(|| short(name, data.len()))?;
    let (size, next) = if foxpro {
        (usize::from(u16::from_be_bytes([head[6], head[7]])), u32::from_be_bytes([head[0], head[1], head[2], head[3]]))
    } else {
        (512, u32::from_le_bytes([head[0], head[1], head[2], head[3]]))
    };
    let free = next as u64 * size as u64;
    if free < data.len() as u64 || next == 0 {
        return Err(bad(name, 0, "the next free block of the memo file is in use"));
    }
    if texts.iter().zip(texts.iter().skip(1)).any(|(a, b)| b.0 < a.1) {
        return Err(bad(name, 0, "two texts of the memo file overlap"));
    }
    Ok(())
}
