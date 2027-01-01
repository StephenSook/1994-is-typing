//! Tables that the map does not describe. Nobody reads their fields, but the rows can be counted and compared byte for byte.
use crate::{Files, Reason, reason};
use contract::{BookSource, JobKind};

/// The parts of a DBF file: everything around the rows, and the rows.
struct Table<'a> {
    head: &'a [u8],
    rows: std::slice::ChunksExact<'a, u8>,
    end: &'a [u8],
}

/// None when the bytes are no DBF file in which the fields fill the row, and the rows fill the file.
fn table(data: &[u8]) -> Option<Table<'_>> {
    let two = |at: usize| Some(usize::from(u16::from_le_bytes(data.get(at..at + 2)?.try_into().ok()?)));
    let count = u32::from_le_bytes(data.get(4..8)?.try_into().ok()?) as usize;
    let (head, rest) = data.split_at_checked(two(8)?)?;
    let width = two(10)?;
    let fields = head.get(32..)?.as_chunks::<32>().0.iter().take_while(|f| f[0] != 13);
    // Clipper keeps the high byte of a long text field where the decimal places of a number stand.
    let sum: usize = fields.map(|f| usize::from(f[16]) + if f[11] == b'C' { usize::from(f[17]) * 256 } else { 0 }).sum();
    if width < 2 || sum + 1 != width || !head.contains(&13) {
        return None;
    }
    let (rows, end) = rest.split_at_checked(count.checked_mul(width)?)?;
    matches!(end, [] | [26]).then(|| Table { head, rows: rows.chunks_exact(width), end })
}

/// The day in the head of a table that nobody described, when this job wrote another one.
pub fn new_day(name: &str, before: &Files, after: &Files) -> Option<[u8; 3]> {
    let day = |files: &Files| files.get(name).and_then(|d| table(d)).and_then(|t| <[u8; 3]>::try_from(&t.head[1..4]).ok());
    day(after).filter(|now| day(before).as_ref() != Some(now))
}

/// A typed entry may put a line into another table of the program, and the undo of it may take one out. Every other line
/// stays as it is. What stands in the new line is not checked, because nobody knows what it means.
pub fn check(kind: JobKind, parent: &BookSource, new: &BookSource) -> Result<(), Reason> {
    for (name, was) in &parent.files {
        let Some(now) = new.files.get(name) else { continue };
        if was == now || parent.tables.iter().any(|t| t.file == *name) {
            continue;
        }
        let bad = |why| Err(reason("rows", name, why));
        let (a, b) = match (table(was), table(now)) {
            (Some(a), Some(b)) => (a, b),
            // A table by its name or by its bytes, and now one of the two cannot be taken apart.
            (None, None) if !name.to_ascii_uppercase().ends_with(".DBF") => continue,
            _ => return bad("nobody can see which rows of this table changed"),
        };
        if (&a.head[..1], &a.head[8..], a.end) != (&b.head[..1], &b.head[8..], b.end) {
            return bad("the head or the end of another table changed");
        }
        let (mut old, mut left) = (a.rows, b.rows);
        let same = if kind == JobKind::Undo { left.all(|row| old.any(|r| r == row)) } else { old.all(|row| left.next() == Some(row)) };
        if !same {
            return bad("an old row of another table changed");
        }
    }
    Ok(())
}
