use crate::{Book, BookSource, BookTable, FileError, FileProblem, Folder, Reader, Room, Table, error, field, read_tables};
use contract::{Column, FixedLayout, Vals};
use std::collections::BTreeSet;

#[path = "numbers.rs"]
mod numbers;
#[path = "register.rs"]
pub(crate) mod register;

pub struct Fixed;

impl Book for Fixed {
    fn read(source: &BookSource) -> Result<Folder, FileError> {
        Ok(Folder { tables: read_tables(source, &source.tables, read)?, files: source.files.clone() })
    }
}

fn layout_error(file: &str, why: &str) -> FileError {
    error(file, FileProblem::NoLayout, None, why)
}

// Folder does not retain FixedLayout. An unnamed padding column preserves
// each gap for compare without inventing fields in the user's values.
fn padding(len: u32) -> Column {
    Column { name: String::new(), kind: "padding".into(), len, places: 0 }
}

fn columns(spec: &BookTable, layout: &FixedLayout) -> Result<Vec<Column>, FileError> {
    let file = &spec.file;
    let mut names = BTreeSet::new();
    let mut fields = layout.columns.iter().collect::<Vec<_>>();
    fields.sort_by_key(|c| c.at);
    let mut columns = Vec::new();
    let mut end = 0;
    for col in fields {
        if col.name.is_empty() || !names.insert(&col.name) {
            return Err(layout_error(file, "a column name is empty or repeated"));
        }
        if col.at < end || col.len == 0 || col.at.checked_add(col.len).is_none_or(|n| n > layout.record_bytes) {
            return Err(layout_error(file, "a column overlaps another or does not fit its record"));
        }
        let width = match col.kind.as_str() {
            "text" | "text-nul" | "text-len" | "bcd" | "digits" => col.len,
            "u8" if col.places.unwrap_or_default() == 0 => 1,
            "u8" => return Err(layout_error(file, "a byte is a whole number")),
            "i16-le" => 2,
            "i32-le" | "f32-le" | "mbf32" => 4,
            "f64-le" | "mbf64" | "currency-i64-le" => 8,
            _ => return Err(error(file, FileProblem::UnknownType, Some(col.at as usize), "this column type is unknown")),
        };
        if col.len != width {
            return Err(layout_error(file, "the column has the wrong size for its type"));
        }
        if col.at > end {
            columns.push(padding(col.at - end));
        }
        let places = col.places.unwrap_or(if col.kind == "currency-i64-le" { 4 } else { 0 });
        columns.push(Column { name: col.name.clone(), kind: col.kind.clone(), len: col.len, places });
        end = col.at + col.len;
    }
    if !names.contains(&spec.key_column) {
        return Err(layout_error(file, "the key column is missing"));
    }
    if end < layout.record_bytes {
        columns.push(padding(layout.record_bytes - end));
    }
    Ok(columns)
}

pub(crate) fn read(_: &BookSource, spec: &BookTable, data: &[u8], letters: &text::Table, room: &mut Room) -> Result<Table, FileError> {
    let file = &spec.file;
    let layout = spec
        .layout
        .as_ref()
        .filter(|_| spec.reader == Reader::Fixed)
        .ok_or_else(|| layout_error(file, "this file needs a fixed record layout"))?;
    let columns = columns(spec, layout)?;
    let start = layout.header_bytes as usize;
    let width = layout.record_bytes as usize;
    let stock = file == register::FILE && spec.key_column == "STOCK";
    if stock {
        register::validate(layout, data)?;
    }
    if data.len() < start || !(data.len() - start).is_multiple_of(width) {
        return Err(error(file, FileProblem::CutShort, Some(data.len()), "the header or last record ends early"));
    }
    room.take(file, ((data.len() - start) / width) as u64, layout.columns.len())?;
    let mut rows = Vec::new();
    for (i, record) in data[start..].chunks_exact(width).enumerate() {
        // Keep the physical place and its raw bytes even when it holds no item.
        let free = stock && record[50..64] == [b' '; 14];
        let mut values = Vals::new();
        let mut bytes = Vals::new();
        for col in &layout.columns {
            let offset = col.at as usize;
            let at = start + i * width + offset;
            let raw = &record[offset..offset + col.len as usize];
            bytes.insert(col.name.clone(), field::hex(raw));
            if free && col.name != spec.key_column {
                continue;
            }
            let value = match col.kind.as_str() {
                "text" if stock && col.name == spec.key_column => Some(register::key(raw, at)?),
                "digits" if stock && col.name == "PRICE" && register::heading(record) => Some(String::new()),
                // An item without a price is no item that the register made. Only a heading has none.
                "digits" if stock && col.name == "PRICE" && raw.iter().all(|b| *b == b' ') => {
                    return Err(error(file, FileProblem::UnknownType, Some(at), "the item has no price"));
                }
                "i32-le" if stock => Some(
                    numbers::scaled_i32(raw, usize::from(col.places.unwrap_or_default()))
                        .map_err(|why| error(file, FileProblem::UnknownType, Some(at), why))?,
                ),
                "text" | "text-nul" => {
                    let end = if col.kind == "text-nul" { raw.iter().position(|&b| b == 0).unwrap_or(raw.len()) } else { raw.len() };
                    field::readable(field::letters(file, at, &raw[..end], letters))?.map(|t| t.trim_end_matches(' ').to_owned())
                }
                // Turbo Pascal: the first byte says how many letters follow. A length that does not fit is not guessed.
                "text-len" => match raw.split_first().and_then(|(&len, rest)| rest.get(..usize::from(len))) {
                    Some(said) => field::readable(field::letters(file, at + 1, said, letters))?,
                    None => None,
                },
                kind => Some(numbers::read(kind, raw, col.places).map_err(|why| error(file, FileProblem::UnknownType, Some(at), why))?),
            };
            values.extend(value.map(|v| (col.name.clone(), v)));
        }
        let number = u32::try_from(i + 1).map_err(|_| layout_error(file, "too many records"))?;
        rows.push(field::row(number, free, &spec.key_column, values, bytes));
    }
    Ok(Table { file: file.clone(), columns, rows })
}
