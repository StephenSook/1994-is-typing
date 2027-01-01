use crate::{Book, BookSource, BookTable, FileError, FileProblem, Folder, Reader, Room, Table, error, field, read_tables};
use contract::{Column, Vals};
use std::collections::BTreeSet;

pub struct Dbf;

/// What the owner of the shop can read in an answer.
const NO_TEXTS: &str = "cannot say: the table says that it has no long texts, and it has a column for them";
const OTHER_TEXTS: &str =
    "cannot say: a long text stands here in another form than the table says, so nobody can see if a word of it changed";

/// Text that one table may hold beyond the length of its own memo files. Many rows can point at the same text.
const SHARED: usize = 16 << 20;

pub(crate) fn known_version(version: u8) -> bool {
    matches!(version, 0x03 | 0x83 | 0xf5 | 0xfb)
}

impl Book for Dbf {
    fn read(source: &BookSource) -> Result<Folder, FileError> {
        Ok(Folder { tables: read_tables(source, &source.tables, read)?, files: source.files.clone() })
    }
}

pub(crate) fn bad(file: &str, at: usize, why: &str) -> FileError {
    error(file, FileProblem::BadHeader, Some(at), why)
}

pub(crate) fn short(file: &str, at: usize) -> FileError {
    error(file, FileProblem::CutShort, Some(at), "the file ends early")
}

fn columns(file: &str, header: &[u8], letters: &text::Table) -> Result<Vec<Column>, FileError> {
    let mut columns = Vec::new();
    let mut names = BTreeSet::new();
    let mut at = 32;
    while header.get(at) != Some(&13) {
        let f = header.get(at..at + 32).ok_or_else(|| bad(file, at, "the field list has no end mark"))?;
        let end = f[..11].iter().position(|&b| b == 0).unwrap_or(11);
        let name = field::letters(file, at, &f[..end], letters)?.trim_end_matches(' ').to_owned();
        if name.is_empty() || !names.insert(name.clone()) {
            return Err(bad(file, at, "a field name is empty or repeated"));
        }
        let kind = f[11];
        // Clipper uses the decimal count as the high byte of a long text field.
        let len = if kind == b'C' { u16::from_le_bytes([f[16], f[17]]) as u32 } else { u32::from(f[16]) };
        let valid = match kind {
            b'C' | b'N' | b'F' => len > 0,
            b'D' => len == 8,
            b'L' => len == 1,
            b'M' => len == 10,
            _ => return Err(error(file, FileProblem::UnknownType, Some(at + 11), "this field type is unknown")),
        };
        if !valid {
            return Err(bad(file, at + 16, "the field has the wrong size"));
        }
        let places = if matches!(kind, b'N' | b'F') { f[17] } else { 0 };
        columns.push(Column { name, kind: char::from(kind).to_string(), len, places });
        at += 32;
    }
    if columns.is_empty() || header.len() > at + 2 {
        return Err(bad(file, at, "the field list does not fit the header"));
    }
    Ok(columns)
}

pub(crate) fn read(source: &BookSource, spec: &BookTable, data: &[u8], letters: &text::Table, room: &mut Room) -> Result<Table, FileError> {
    let file = &spec.file;
    if spec.reader != Reader::Dbf {
        return Err(error(file, FileProblem::NoLayout, None, "expected a DBF table"));
    }
    if data.first().is_some_and(|&version| !known_version(version)) {
        return Err(bad(file, 0, "this file version is unknown"));
    }
    if data.len() < 32 {
        return Err(short(file, data.len()));
    }
    let count = u32::from_le_bytes([data[4], data[5], data[6], data[7]]);
    let start = u16::from_le_bytes([data[8], data[9]]) as usize;
    let width = u16::from_le_bytes([data[10], data[11]]) as usize;
    let header = data.get(..start).ok_or_else(|| short(file, data.len()))?;
    let columns = columns(file, header, letters)?;
    // Each kind of table keeps its texts in another way, and 0x03 says that there are none. We do not guess their form.
    if data[0] == 0x03 && columns.iter().any(|c| c.kind == "M") {
        return Err(bad(file, 0, NO_TEXTS));
    }
    // Byte 14 is a change that never ended, and byte 15 says that the rows are in secret writing.
    if header[14..16] != [0, 0] {
        return Err(bad(file, 14, "the table is locked, or a change of it never ended"));
    }
    if 1 + columns.iter().map(|c| c.len as usize).sum::<usize>() != width {
        return Err(bad(file, 10, "the row size does not match the fields"));
    }
    if !columns.iter().any(|c| c.name == spec.key_column) {
        return Err(bad(file, 32, "the key field is missing"));
    }
    // Compare in 64 bits before indexing or reserving memory, including on wasm.
    let end = start as u64 + u64::from(count) * width as u64;
    if end > data.len() as u64 {
        return Err(short(file, data.len()));
    }
    let end = end as usize;
    if !matches!(&data[end..], [] | [26]) {
        return Err(bad(file, 4, "the file has extra bytes after the stated row count"));
    }
    room.take(file, u64::from(count), columns.len())?;
    let mut left = SHARED + source.files.values().map(Vec::len).sum::<usize>();
    let mut rows = Vec::new();
    for (index, record) in data[start..end].chunks_exact(width).enumerate() {
        let base = start + index * width;
        let deleted = match record[0] {
            b' ' => false,
            b'*' => true,
            _ => return Err(bad(file, base, "the row has an unknown deletion mark")),
        };
        let mut values = Vals::new();
        let mut bytes = Vals::new();
        let mut offset = 1;
        for col in &columns {
            let raw = &record[offset..offset + col.len as usize];
            let mut kept = raw;
            let value = match col.kind.as_str() {
                // A deleted row's block may now belong to another row. Keep only the pointer.
                "M" if deleted => None,
                "M" => {
                    let (name, at, memo) = memo(source, file, base + offset, raw)?;
                    left = left.checked_sub(memo.len()).ok_or_else(|| bad(file, base + offset, "too many rows share one memo"))?;
                    kept = memo;
                    field::readable(field::memo_letters(&name, at, memo, letters))?
                }
                kind => field::readable(field::letters(file, base + offset, raw, letters))?
                    .map(|text| if kind == "C" { text.trim_end_matches(' ').to_owned() } else { text.trim_matches(' ').to_owned() }),
            };
            values.extend(value.map(|v| (col.name.clone(), v)));
            bytes.insert(col.name.clone(), field::hex(kept));
            offset += raw.len();
        }
        rows.push(field::row(index as u32 + 1, deleted, &spec.key_column, values, bytes));
    }
    Ok(Table { file: file.clone(), columns, rows })
}

/// The file where the texts of this table stand. Another one beside it, like an old .FPT beside a .DBT, is read by nobody.
pub fn memo_name(file: &str, table: &[u8]) -> String {
    let (stem, _) = crate::split_extension(file);
    format!("{stem}.{}", if table.first() == Some(&0xf5) { "FPT" } else { "DBT" })
}

/// The memo file of a table, and whether its blocks are of the FoxPro kind.
pub(crate) fn memo_of<'a>(source: &'a BookSource, file: &str) -> Result<(&'a String, &'a Vec<u8>, bool), FileError> {
    let table = source.files.get(file).map_or(&[][..], Vec::as_slice);
    let (name, foxpro) = (memo_name(file, table), table.first() == Some(&0xf5));
    let found = source.files.iter().find(|(path, _)| path.eq_ignore_ascii_case(&name));
    let (name, data) = found.ok_or_else(|| error(&name, FileProblem::Missing, None, "the memo file is missing"))?;
    // Some Clipper programs write the dBase kind of memo under the FoxPro name. Its block size reads as zero.
    Ok((name, data, foxpro && data.get(6..8) != Some(&[0, 0])))
}

/// The memo file, the place of the text in it, and the text as raw bytes.
pub(crate) type Memo<'a> = (String, usize, &'a [u8]);

pub(crate) fn memo<'a>(source: &'a BookSource, file: &str, at: usize, raw: &[u8]) -> Result<Memo<'a>, FileError> {
    if raw == [0; 10] {
        return Ok((String::new(), 0, &[]));
    }
    let invalid = || bad(file, at, "the memo block number is invalid");
    let pointer = std::str::from_utf8(raw).map_err(|_| invalid())?.trim_matches(' ');
    if pointer.is_empty() {
        return Ok((String::new(), 0, &[]));
    }
    if !pointer.bytes().all(|b| b.is_ascii_digit()) {
        return Err(invalid());
    }
    let block = pointer.parse::<usize>().map_err(|_| invalid())?;
    if block == 0 {
        return Ok((String::new(), 0, &[]));
    }
    let (name, data, foxpro) = memo_of(source, file)?;
    if foxpro {
        return fox_memo(name.clone(), data, block, || bad(file, at, "the memo block is inside the header of the memo file"));
    }
    let start = block.checked_mul(512).ok_or_else(|| bad(file, at, "the memo block is out of range"))?;
    let rest = data.get(start..).ok_or_else(|| short(name, data.len()))?;
    // FoxPro writes a kind and a length before the text, and the kind begins with 00 00 00. dBASE IV writes ff ff 08 00. The length
    // can hold the byte that ends a text here, and then the rest of the text would not be looked at. A 00 is no letter, so a
    // typed text does not begin like one of these.
    if rest.starts_with(&[0, 0, 0]) || rest.starts_with(&[0xff, 0xff, 8, 0]) {
        return Err(bad(name, start, OTHER_TEXTS));
    }
    let end = rest.iter().position(|&b| b == 26).ok_or_else(|| short(name, data.len()))?;
    Ok((name.clone(), start, &rest[..end]))
}

/// The texts that the memo columns of one raw row lead to, also of a deleted row. None where nothing readable stands there:
/// after a row is deleted its block can belong to another text.
pub fn texts_of<'a>(source: &'a BookSource, file: &str, columns: &[Column], row: &[u8]) -> Vec<Option<&'a [u8]>> {
    let mut at = 1;
    let mut all = Vec::new();
    for c in columns {
        let end = at + c.len as usize;
        if c.kind == "M" {
            all.push(row.get(at..end).and_then(|raw| Some(memo(source, file, at, raw).ok()?.2)));
        }
        at = end;
    }
    all
}

/// FoxPro keeps the block size in the memo file (`memo_of` has seen that it is not zero), and the kind and length before each text. All big end first.
fn fox_memo(file: String, data: &[u8], block: usize, in_header: impl Fn() -> FileError) -> Result<Memo<'_>, FileError> {
    let name = file.as_str();
    let number = |at: usize| data.get(at..at + 4).map(|b| u32::from_be_bytes([b[0], b[1], b[2], b[3]]) as usize);
    let size = data.get(6..8).map(|b| usize::from(u16::from_be_bytes([b[0], b[1]]))).ok_or_else(|| short(name, data.len()))?;
    let start = block.checked_mul(size).filter(|s| *s < data.len()).ok_or_else(|| short(name, data.len()))?;
    // The header takes 512 bytes, also when the blocks are smaller than that.
    if start < 512 {
        return Err(in_header());
    }
    let kind = number(start).ok_or_else(|| short(name, data.len()))?;
    let len = number(start + 4).ok_or_else(|| short(name, data.len()))?;
    if kind != 1 {
        return Err(error(name, FileProblem::UnknownType, Some(start), OTHER_TEXTS));
    }
    let text = data.get(start + 8..).and_then(|d| d.get(..len)).ok_or_else(|| short(name, data.len()))?;
    Ok((file, start + 8, text))
}
