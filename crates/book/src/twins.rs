//! Looks for two records with the same key before any row is built. A built row takes hundreds of bytes of memory, so a small
//! broken file with one key a hundred thousand times would need very much of it, only to be refused.
use crate::fixed::register;
use contract::{BookSource, BookTable, Reader};
use std::collections::BTreeSet;

/// The first table with two records whose keys are the same bytes. None says nothing: the reader finds every other fault.
pub fn twin_key(source: &BookSource) -> Option<&str> {
    source.tables.iter().find(|t| source.files.get(&t.file).and_then(|data| repeated(t, data)).unwrap_or(false)).map(|t| t.file.as_str())
}

fn repeated(table: &BookTable, data: &[u8]) -> Option<bool> {
    let dbf = table.reader == Reader::Dbf;
    let (start, width, at, len) = if dbf { in_dbf(table, data)? } else { in_layout(table)? };
    if width == 0 {
        return None;
    }
    let count = if dbf { u32::from_le_bytes(data.get(4..8)?.try_into().ok()?) as usize } else { usize::MAX };
    let stock = table.file == register::FILE;
    let mut seen = BTreeSet::new();
    for record in data.get(start..)?.chunks_exact(width).take(count) {
        let key = record.get(at..at + len)?;
        let empty_place = stock && key.iter().all(|b| *b == b' ');
        if !(dbf && record[0] == b'*' || empty_place || seen.insert(key)) {
            return Some(true);
        }
    }
    Some(false)
}

/// Where the rows start, how long one is, and the place and the length of the key in it.
type Places = (usize, usize, usize, usize);

fn in_dbf(table: &BookTable, data: &[u8]) -> Option<Places> {
    let two = |at: usize| Some(usize::from(u16::from_le_bytes(data.get(at..at + 2)?.try_into().ok()?)));
    let (start, width) = (two(8)?, two(10)?);
    let mut at = 1;
    let fields = || data.get(32..start).unwrap_or_default().as_chunks::<32>().0.iter().take_while(|f| f[0] != 13);
    for field in fields() {
        // Clipper keeps the high byte of a long text field where the decimal places of a number stand.
        let len = usize::from(field[16]) + if field[11] == b'C' { usize::from(field[17]) * 256 } else { 0 };
        if field[..11].split(|b| *b == 0).next() == Some(table.key_column.as_bytes()) {
            // Two people can have one name. The checker looks at such a pair itself.
            if field[11] == b'C' && fields().all(|f| f[11] != b'M') {
                return None;
            }
            return Some((start, width, at, len));
        }
        at += len;
    }
    None
}

fn in_layout(table: &BookTable) -> Option<Places> {
    let layout = table.layout.as_ref()?;
    let key = layout.columns.iter().find(|c| c.name == table.key_column)?;
    Some((layout.header_bytes as usize, layout.record_bytes as usize, key.at as usize, key.len as usize))
}
