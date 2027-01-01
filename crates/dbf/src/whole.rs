//! What has to hold in a table beyond what a reader needs. The reader shows a table that somebody brings, also an odd one. Here
//! every byte that means something has to mean something that we know.
use crate::dbf::{bad, memo, memo_of, short};
use contract::{BookSource, FileError, Table};
use std::collections::BTreeSet;

const WRONG_COUNT: &str =
    "cannot say: the head of the memo file counts other blocks than the file has, so nobody knows where its long texts stand";

/// `table` is what the reader made of this file.
pub fn whole_table(source: &BookSource, table: &Table) -> Result<(), FileError> {
    let file = &table.file;
    let data = source.files.get(file).map_or(&[][..], Vec::as_slice);
    let head = data.get(..32).ok_or_else(|| short(file, data.len()))?;
    // Byte 28 says that the index file with the name of the table belongs to it, and then that file is there. Nothing stands in
    // the places around it.
    let (stem, _) = crate::split_extension(file);
    let own_index = source.files.contains_key(&format!("{stem}.CDX"));
    if head[12..28].iter().chain(&head[29..]).any(|b| *b != 0) || head[28] != u8::from(own_index) {
        return Err(bad(file, 12, "the head says something that we cannot read"));
    }
    if !crate::when::head_day_exists([head[1], head[2], head[3]]) {
        return Err(bad(file, 1, "the head has a day that does not exist"));
    }
    let two = |at: usize| usize::from(u16::from_le_bytes([head[at], head[at + 1]]));
    let (start, width) = (two(8), two(10));
    // Behind the columns stand one mark and zeros.
    let columns = data.get(32..start).unwrap_or_default();
    let (each, behind) = columns.split_at_checked(32 * table.columns.len()).unwrap_or_default();
    if behind.first() != Some(&13) || behind[1..].iter().any(|b| *b != 0) {
        return Err(bad(file, 32 + each.len(), "the head says something behind the columns that we cannot read"));
    }
    if data.get(start + table.rows.len() * width..) != Some(&[0x1a]) {
        return Err(bad(file, data.len(), "the mark for the end of the file is not there"));
    }
    let mut texts = BTreeSet::new();
    let has_memo = table.columns.iter().any(|c| c.kind == "M");
    // FoxPro writes the kind and the length of a text into the eight bytes before it. They belong to the text.
    let before = if has_memo && memo_of(source, file)?.2 { 8 } else { 0 };
    for index in 0..table.rows.len() {
        let mut at = start + index * width + 1;
        for column in &table.columns {
            let raw = data.get(at..at + column.len as usize).ok_or_else(|| short(file, data.len()))?;
            match column.kind.as_str() {
                "D" if !real_date(raw) => return Err(bad(file, at, "a date that does not exist")),
                "M" => {
                    let (name, from, text) = memo(source, file, at, raw)?;
                    if !name.is_empty() {
                        texts.insert((from - before, from + text.len()));
                    }
                }
                _ => {}
            }
            at += raw.len();
        }
    }
    if has_memo { memo_file(source, file, &texts) } else { Ok(()) }
}

/// Nothing, or a day of the calendar.
fn real_date(raw: &[u8]) -> bool {
    raw.iter().all(|b| *b == b' ') || std::str::from_utf8(raw).is_ok_and(crate::is_day)
}

/// The head of a memo file names the next free block. The next text goes there, so it is the first
/// block behind the end of the file. This is also what shows that the blocks have the size that we take them for: with blocks of
/// another size the same file has another number of them. Two rows may share one text, but no text may reach into another one.
fn memo_file(source: &BookSource, file: &str, texts: &BTreeSet<(usize, usize)>) -> Result<(), FileError> {
    let (name, data, foxpro) = memo_of(source, file)?;
    let head = data.get(..512).ok_or_else(|| short(name, data.len()))?;
    let (size, next) = if foxpro {
        (usize::from(u16::from_be_bytes([head[6], head[7]])), u32::from_be_bytes([head[0], head[1], head[2], head[3]]))
    } else {
        (512, u32::from_le_bytes([head[0], head[1], head[2], head[3]]))
    };
    if next as usize != data.len().div_ceil(size) {
        return Err(bad(name, 0, WRONG_COUNT));
    }
    if texts.iter().zip(texts.iter().skip(1)).any(|(a, b)| b.0 < a.1) {
        return Err(bad(name, 0, "two texts of the memo file overlap"));
    }
    Ok(())
}
