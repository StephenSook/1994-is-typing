//! Take one record out again. The new book is the head without the row that one earlier job added, and nothing else differs.
//!
//! The book is made again on a side copy, so later rows may stand in other places. Their bytes and their order are the same.
use crate::{Files, Grew, Input, OtherRows, Reason, View, book_sha, keys, reason, rows};
use contract::{Checked, Diff, Folder, Job, Proof, ReceiptDraft, Row, RowChange, Vals};
use serde::{Deserialize, Serialize};

/// The add that is undone, as the database kept it. None of this comes from the runner.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Undoes {
    /// What the checker accepted then. Its hash ties it to the files of that revision.
    pub receipt: ReceiptDraft,
    /// The version that the record got from that add. `Input::row_version` is the one it has now.
    pub row_version: u32,
    /// `Answer::other_rows` of that add, as the database kept it. Without it the undo takes no row out of another table.
    #[serde(default, skip_serializing_if = "OtherRows::is_empty")]
    pub other_rows: OtherRows,
    /// `Answer::grew` of that add. It is always empty now, and the field stays because the database keeps it.
    #[serde(default, skip_serializing_if = "Grew::is_empty")]
    pub grew: Grew,
}

/// Nothing came after the add. The head is the very book that it left: `target` looks at that.
pub fn nothing_since(i: &Input) -> bool {
    i.target_rev == Some(i.parent_rev)
}

/// The row as it is in the head, after we know that it is the one that the add made and that nobody touched it since.
/// `published` is the whole book as that add left it.
fn target<'a>(i: &Input, before: &'a Folder, published: Option<(&Files, &View)>) -> Result<&'a Row, Reason> {
    let Job::Undo { target_job_id, expected_head, .. } = &i.job else {
        return Err(reason("request", "kind", "expected an undo"));
    };
    let (Some(undoes), Some((files, view))) = (&i.undoes, published) else {
        return Err(reason("undo", "targetJobId", "the add and its copy of the book are missing"));
    };
    let then = &undoes.receipt;
    let Proof::Add { typed, .. } = &then.proof else {
        return Err(reason("undo", "targetJobId", "only an add can be undone"));
    };
    if *expected_head != i.parent_rev
        || then.job_id != *target_job_id
        || then.place != i.job.place()
        || typed.file != i.map.file
        // Asked before anything else adds to these numbers.
        || typed.rows_before.checked_add(1) != Some(typed.rows_after)
        || !then.problems().is_empty()
        || i.target_rev != then.parent_rev.checked_add(1)
        || i.target_rev.is_none_or(|rev| rev > i.parent_rev)
        || then.sha != book_sha(files)
        || nothing_since(i) && then.sha != i.parent_sha
    {
        return Err(reason("undo", "targetJobId", "the head, the add or its copy of the book differs"));
    }
    if i.row_version != Some(undoes.row_version) {
        return Err(reason("conflict", &i.map.file, "the record was changed after the add"));
    }
    keys::alone(rows::table(before, &i.map.file)?, &typed.file_row_key)?;
    let added = rows::raw_in(&view.folder, &i.map.file)?.live().find(|(row, _)| row.key == typed.file_row_key);
    let now = rows::raw_in(before, &i.map.file)?.live().find(|(row, _)| row.key == typed.file_row_key);
    match (added, now) {
        // The bytes of the whole row, and the text of a memo, which stands in a file of its own.
        (Some((a, x)), Some((b, y))) if x == y && a.bytes == b.bytes => Ok(b),
        (Some(_), _) => Err(reason("conflict", &i.map.file, "the record was changed after the add")),
        _ => Err(reason("undo", "targetJobId", "the add did not make this record")),
    }
}

pub fn changes(i: &Input, before: &Folder, after: &Folder, published: Option<(&Files, &View)>) -> Result<(Diff, rows::Changes), Reason> {
    let file = &i.map.file;
    let row = target(i, before, published)?;
    let (old, new) = (rows::raw_in(before, file)?, rows::raw_in(after, file)?);
    let table = |why| reason("rows", file, why);
    if old.columns != new.columns || !old.same_frame(&new) {
        return Err(reason("side", file, "the header of the table or its end changed"));
    }
    if new.live().any(|(r, _)| r.key == row.key) {
        return Err(table("the record is still there"));
    }
    let stays = old.live().filter(|(r, _)| r.key != row.key);
    if !stays.map(|(r, raw)| (&r.bytes, raw)).eq(new.live().map(|(r, raw)| (&r.bytes, raw))) {
        return Err(table("another record changed or is gone"));
    }
    if !places_stay(&old, &new, row) {
        return Err(table("a place without a record changed"));
    }
    // Every other file and table, by the function that a typed entry goes through. That one lets dates and counters pass that
    // the program moves by itself. An undo moves none: the add left them as they are, or a later job did.
    let (mut diff, mut changes) = rows::changes(&without(before, file), &without(after, file), &i.map, false)?;
    let moved = [&diff.added, &diff.changed, &diff.deleted, &changes.added, &changes.changed, &changes.deleted];
    if let Some(r) = moved.into_iter().flatten().next() {
        return Err(reason("rows", &r.file, "a record of another table changed"));
    }
    let gone = RowChange {
        file: file.clone(),
        row_number: row.number,
        key: row.key.clone(),
        before: Some(row.values.clone()),
        after: None,
        before_bytes: Some(row.bytes.clone()),
        after_bytes: None,
    };
    let count = |folder: &Folder| folder.tables.iter().map(|t| t.live().count() as u32).sum();
    (diff.rows_before, diff.rows_after) = (count(before), count(after));
    diff.deleted.push(gone.clone());
    changes.deleted.push(gone);
    Ok((diff, changes))
}

fn without(folder: &Folder, file: &str) -> Folder {
    let mut rest = folder.clone();
    rest.files.remove(file);
    rest.tables.retain(|t| t.file != file);
    rest
}

/// The places without a record: what the fields say, because the text of a memo stands in another file, and the bytes.
fn dead<'a>(table: &rows::Raw<'a>) -> Vec<(&'a Vals, &'a [u8])> {
    table.places().iter().filter(|(r, _)| r.deleted).map(|(r, raw)| (&r.bytes, *raw)).collect()
}

/// Deleted rows stay as they are and where they are. In a file with a fixed number of places the record leaves an empty one
/// behind, and the later ones may stand one place earlier.
fn places_stay(old: &rows::Raw, new: &rows::Raw, gone: &Row) -> bool {
    type Place<'a> = (&'a Row, &'a [u8]);
    let same = |a: &Place, b: &Place| (a.0.deleted, &a.0.bytes, a.1) == (b.0.deleted, &b.0.bytes, b.1);
    if new.len() + 1 == old.len() {
        let rest = old.places().iter().filter(|(r, _)| r.number != gone.number);
        return rest.zip(new.places()).all(|(a, b)| same(a, b));
    }
    if old.dbf || new.len() != old.len() {
        return false;
    }
    let (was, mut now) = (dead(old), dead(new));
    let at = was.iter().zip(&now).take_while(|(a, b)| a == b).count();
    if at >= now.len() {
        return false;
    }
    let freed = now.remove(at);
    // No word is left in it, or it looks like another empty one. A full file has no other one to compare it with.
    now == was && (was.contains(&freed) || freed.1.iter().all(|b| matches!(b, 0 | b' ' | b'0')))
}
