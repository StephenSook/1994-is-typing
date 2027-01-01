//! Tables that the map does not describe. Nobody reads their fields, but the rows can be counted and compared byte for byte.
use crate::{Files, Input, OtherRows, Reason, reason};
use contract::{BookSource, JobKind};
use sha2::{Digest, Sha256};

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

/// The day in the head of a table that nobody described, when this job wrote another one there, or with `adds` another number
/// of rows. The second answer says that it is the day from before.
pub fn new_day(name: &str, before: &Files, after: &Files, adds: bool) -> Option<([u8; 3], bool)> {
    let head =
        |files: &Files| files.get(name).and_then(|d| table(d)).and_then(|t| Some((<[u8; 3]>::try_from(&t.head[1..4]).ok()?, t.rows.len())));
    let (was, now) = (head(before), head(after)?);
    was.is_none_or(|was| was.0 != now.0 || adds && was.1 != now.1).then(|| (now.0, was.is_some_and(|was| was.0 == now.0)))
}

/// The files that got a row and still have the day from before in the head. Either the program does not date its file, and then
/// every entry of it will be refused, or the last save before was on the same day. Only the day of that computer could tell.
pub fn undated(parent: &BookSource, new: &BookSource) -> Vec<String> {
    let kept = |name: &&String| new_day(name, &parent.files, &new.files, true).is_some_and(|(_, kept)| kept);
    parent.files.keys().filter(kept).cloned().collect()
}

/// What one job may do to a table that the map does not describe. A new customer can bring one line, and the undo of it takes
/// this line out again. An edit brings none: no real save shows one that does. Every other line stays as it is. What stands
/// in the new line is not checked, because nobody knows what it means. `published` is the book as the undone add left it.
pub fn check(i: &Input, parent: &BookSource, new: &BookSource, published: Option<&Files>) -> Result<OtherRows, Reason> {
    let mut brought = OtherRows::new();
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
            (Some(_), None) if now.len() < was.len() => return Err(reason("side", name, "a file is cut off")),
            _ => return bad("nobody can see which rows of this table changed"),
        };
        if (&a.head[..1], &a.head[8..], a.end) != (&b.head[..1], &b.head[8..], b.end) {
            return bad("the head or the end of another table changed");
        }
        let (old, left): (Vec<_>, Vec<_>) = (a.rows.collect(), b.rows.collect());
        let most = usize::from(i.job.kind() == JobKind::Add);
        if left.len() > old.len() + most {
            return bad("another table has more new rows than this entry can bring");
        }
        if left.len() >= old.len() {
            if left[..old.len()] != old[..] {
                return bad("an old row of another table changed");
            }
            brought.extend(left.get(old.len()).map(|row| (name.clone(), row_sha(row))));
            continue;
        }
        if i.job.kind() != JobKind::Undo || left.len() + 1 < old.len() {
            return bad("rows of another table are missing");
        }
        if !own_line(i, name, &old, &left, published) {
            return bad("the row that is missing from another table is not the one of the add");
        }
    }
    Ok(brought)
}

fn row_sha(row: &[u8]) -> String {
    text::raw_hex(&Sha256::digest(row))
}

/// One line is gone. It is the one that the checker saw when it accepted the add, and it stands where the add wrote it.
/// That the add changed this file is no proof: it may have written only the day into the head.
fn own_line(i: &Input, name: &str, old: &[&[u8]], left: &[&[u8]], published: Option<&Files>) -> bool {
    let Some(kept) = i.undoes.as_ref().and_then(|u| u.other_rows.get(name)) else { return false };
    let Some(then) = published.and_then(|files| files.get(name)).and_then(|data| table(data)) else { return false };
    let then: Vec<_> = then.rows.collect();
    let Some((own, earlier)) = then.split_last() else { return false };
    let gone = |at: usize| old[at] == *own && old[..at] == left[..at] && old[at + 1..] == left[at..];
    // Lines only come at the end, so it stands where the add wrote it, or higher when an earlier add was undone since.
    row_sha(own) == *kept && if old.starts_with(&then) { gone(earlier.len()) } else { (0..old.len().min(earlier.len())).any(gone) }
}
