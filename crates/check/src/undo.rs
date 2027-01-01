//! Take one record out again. The new book is the head without the row that one earlier job added, and nothing else differs.
//!
//! The book is made again on a side copy, so later rows may stand in other places. Their bytes and their order are the same.
use crate::{Files, Input, OtherRows, Reason, book_sha, reason, rows};
use contract::{BookSource, Checked, Diff, Folder, Job, Proof, ReceiptDraft, Row, RowChange};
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
}

/// The row as it is in the head, after we know that it is the one that the add made and that nobody touched it since.
/// `published` is the whole book as that add left it.
fn target<'a>(i: &Input, parent: &BookSource, before: &'a Folder, published: Option<&Files>) -> Result<&'a Row, Reason> {
    let Job::Undo { target_job_id, expected_head, .. } = &i.job else {
        return Err(reason("request", "kind", "expected an undo"));
    };
    let (Some(undoes), Some(files)) = (&i.undoes, published) else {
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
        || !then.problems().is_empty()
        || i.target_rev != then.parent_rev.checked_add(1)
        || i.target_rev.is_none_or(|rev| rev > i.parent_rev)
        || then.sha != book_sha(files)
    {
        return Err(reason("undo", "targetJobId", "the head, the add or its copy of the book differs"));
    }
    if i.row_version != Some(undoes.row_version) {
        return Err(reason("conflict", &i.map.file, "the record was changed after the add"));
    }
    let then = rows::read(&BookSource { files: files.clone(), ..parent.clone() })?;
    let added = rows::raw(&then, &i.map.file)?.live().find(|(row, _)| row.key == typed.file_row_key);
    let now = rows::raw(before, &i.map.file)?.live().find(|(row, _)| row.key == typed.file_row_key);
    match (added, now) {
        // The bytes of the whole row, and the text of a memo, which stands in a file of its own.
        (Some((a, x)), Some((b, y))) if x == y && a.bytes == b.bytes => Ok(b),
        (Some(_), _) => Err(reason("conflict", &i.map.file, "the record was changed after the add")),
        _ => Err(reason("undo", "targetJobId", "the add did not make this record")),
    }
}

pub fn changes(
    i: &Input,
    parent: &BookSource,
    before: &Folder,
    after: &Folder,
    published: Option<&Files>,
) -> Result<(Diff, rows::Changes), Reason> {
    let file = &i.map.file;
    let row = target(i, parent, before, published)?;
    let (old, new) = (rows::raw(before, file)?, rows::raw(after, file)?);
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
    empty_places(&old, &new).ok_or_else(|| table("a place without a record changed"))?;
    // Every other file and table, by the function that a typed entry goes through.
    let (mut diff, mut changes) = rows::changes(&without(before, file), &without(after, file), &i.map, false)?;
    if let Some(r) = diff.added.iter().chain(&diff.changed).chain(&diff.deleted).next() {
        return Err(reason("rows", &r.file, "a record of another table changed"));
    }
    // What the program adds to an index or a counter when it saves is gone too, so the file may be shorter. But it is there.
    if let Some((name, _)) =
        before.files.iter().find(|(name, was)| after.files.get(*name).is_none_or(|now| now.is_empty() && !was.is_empty()))
    {
        return Err(reason("side", name, "a file is gone or empty"));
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

/// Deleted rows stay as they are. In a file with a fixed number of places the record leaves an empty one behind,
/// and that looks like one of the empty places that are there already.
fn empty_places(old: &rows::Raw, new: &rows::Raw) -> Option<()> {
    let mut left: Vec<_> = new.dead().collect();
    for place in old.dead() {
        left.swap_remove(left.iter().position(|row| *row == place)?);
    }
    let one_less = new.len() + 1 == old.len();
    let emptied = !old.dbf && new.len() == old.len();
    match left[..] {
        [] if one_less => Some(()),
        [row] if emptied && old.dead().any(|place| place == row) => Some(()),
        _ => None,
    }
}
