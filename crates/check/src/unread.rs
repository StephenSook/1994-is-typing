//! Tables that the map does not describe. Nobody knows what their fields mean, but every row of them is read and compared.
use crate::{Input, OtherRows, Reason, View, reason, rows, tables, undo};
use contract::{BookSource, JobKind, Table};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

const AT_THE_SHOP: &str = "a later job can have changed this file, so only the program at the shop can take the record out";
const TEXT_IS_GONE: &str = "cannot say: the text of a deleted record changed, so only the program at the shop can take the record out";

/// One place of a table: the bytes in the file, and the texts of its memo fields, which stand in a file of their own.
#[derive(PartialEq, Eq)]
struct Place<'a> {
    raw: &'a [u8],
    texts: Vec<Option<&'a String>>,
    lives: bool,
}

fn places<'a>(view: &'a View, t: &'a Table) -> Result<Vec<Place<'a>>, Reason> {
    let memos: Vec<_> = t.columns.iter().filter(|c| c.kind == "M").map(|c| &c.name).collect();
    let texts = |row: &'a contract::Row| memos.iter().map(|name| row.bytes.get(*name)).collect();
    let raw = rows::raw(t, view.data(&t.file))?;
    Ok(raw.places().iter().map(|(row, raw)| Place { raw, texts: texts(row), lives: !row.deleted }).collect())
}

/// What one job from the phone may do to such a table. A new customer can bring one line, and the undo of it takes this line out
/// again. An edit brings none: no real save shows one that does. Every other line stays as it is. What stands in the new line is
/// not checked, because nobody knows what it means. The answer names it among the rows that are new.
pub fn check(i: &Input, before: &View, after: &View) -> Result<OtherRows, Reason> {
    let mut brought = OtherRows::new();
    for (a, b) in before.others.iter().zip(&after.others) {
        let (name, bad) = (&a.file, |why| Err(reason("rows", &a.file, why)));
        if !rows::raw(a, before.data(name))?.same_frame(&rows::raw(b, after.data(name))?) {
            return bad("the head or the end of another table changed");
        }
        let (old, left) = (places(before, a)?, places(after, b)?);
        if i.job.kind() == JobKind::Undo {
            own_line(i, name, &old, &left)?;
            continue;
        }
        if left.get(..old.len()) != Some(&old[..]) {
            return bad("an old row of another table changed or is gone");
        }
        match &left[old.len()..] {
            [] => {}
            [new] if i.job.kind() == JobKind::Add && new.lives => drop(brought.insert(name.clone(), sha(new))),
            _ => return bad("another table has more new rows than this entry can bring"),
        }
    }
    Ok(brought)
}

/// At the desk a person may change any table of the program, and a book from outside is a new book. But the same program made the
/// head of every table, and a record that was deleted before stays as it was until its place is used again.
/// The answer names every deleted row that this job brought or changed. Nobody sees it in the program, but it is in the file.
pub fn whole_book((before, parent): (&View, &BookSource), (after, child): (&View, &BookSource)) -> Result<Vec<DeletedPlace>, Reason> {
    let mut named = Vec::new();
    for a in before.tables() {
        let b = after.table(&a.file).ok_or_else(|| reason("file", &a.file, "missing table"))?;
        if !rows::raw(a, before.data(&a.file))?.same_frame(&rows::raw(b, after.data(&a.file))?) {
            return Err(reason("side", &a.file, "the head of the table or its end changed"));
        }
        let (old, new) = (places(before, a)?, places(after, b)?);
        // After a cleaning of the table the places move, and a record that was deleted in this visit can stand anywhere.
        let known: BTreeSet<&[u8]> = old.iter().map(|o| &o.raw[1..]).collect();
        let stays = |(at, p): (usize, &Place)| match old.get(at) {
            _ if p.lives => true,
            _ if new.len() < old.len() => known.contains(&p.raw[1..]),
            Some(was) => was.lives || was == p,
            None => true,
        };
        if !new.iter().enumerate().all(stays) {
            return Err(reason("rows", &a.file, "a deleted record changed"));
        }
        // Every text here can be read, also behind a deleted row. `look` has refused the book otherwise.
        let text = |b, row| book::texts_of(b, &a.file, &a.columns, row);
        for (at, p) in new.iter().enumerate().filter(|(_, p)| !p.lives) {
            let quiet = old.get(at).is_some_and(|was| {
                // The list of records already names an item that is gone, and its place is empty then.
                was.lives && !tables::is_dbf(a) || was.raw[1..] == p.raw[1..] && text(parent, p.raw) == text(child, p.raw)
            });
            if !quiet {
                named.push(DeletedPlace { file: a.file.clone(), row_number: at as u32 + 1 });
            }
        }
    }
    Ok(named)
}

/// A job from the phone leaves the texts behind the deleted rows alone, because the program can bring such a row back. One change is
/// right: a program may give the block of a deleted row to a new text. Then a living row leads there, its text is looked at like
/// every other one, and the answer names the deleted row. After an undo no living row leads there any more, and nobody tells us
/// what stood there before the add. So that undo is refused.
pub fn deleted_texts(
    i: &Input,
    (before, parent): (&View, &BookSource),
    (after, child): (&View, &BookSource),
) -> Result<Vec<DeletedPlace>, Reason> {
    let mut named = Vec::new();
    let why = match i.job.kind() {
        JobKind::Undo => TEXT_IS_GONE,
        _ => "cannot say: the text of a deleted record changed, and the program can bring it back",
    };
    for a in before.tables().filter(|t| tables::is_dbf(t) && t.columns.iter().any(|c| c.kind == "M")) {
        let b = after.table(&a.file).ok_or_else(|| reason("file", &a.file, "missing table"))?;
        let (old, new) = (places(before, a)?, places(after, b)?);
        let text = |book, row| book::texts_of(book, &a.file, &a.columns, row);
        let taken: BTreeSet<_> = new.iter().filter(|p| p.lives).flat_map(|p| blocks(a, p.raw)).collect();
        for (at, p) in old.iter().enumerate().filter(|(_, p)| !p.lives) {
            let texts = text(parent, p.raw).into_iter().zip(text(child, p.raw));
            let mut changed = texts.zip(blocks(a, p.raw)).filter(|((was, now), _)| was != now).peekable();
            if changed.peek().is_none() {
                continue;
            }
            if !changed.all(|(_, block)| taken.contains(block)) {
                return Err(reason("rows", &a.file, why));
            }
            // A place that holds a new record now stands in the list of rows. An undo can move the rows, and then `at` would be
            // another one. But it does not come here: a living row leads to the changed text, and an undo changes no such text.
            if new.get(at).is_some_and(|now| !now.lives) {
                named.push(DeletedPlace { file: a.file.clone(), row_number: at as u32 + 1 });
            }
        }
    }
    Ok(named)
}

/// The numbers of the blocks that the memo columns of one raw row lead to.
fn blocks<'a>(t: &'a Table, raw: &'a [u8]) -> impl Iterator<Item = &'a [u8]> {
    let mut at = 1;
    let cells = t.columns.iter().filter_map(move |c| {
        let from = at;
        at += c.len as usize;
        (c.kind == "M").then(|| raw.get(from..at).unwrap_or_default())
    });
    cells.map(|cell| {
        let digits = cell.trim_ascii();
        &digits[digits.iter().take_while(|b| **b == b'0').count()..]
    })
}

/// A place in a table, counted from one, with a row that is marked as deleted.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedPlace {
    pub file: String,
    pub row_number: u32,
}

fn sha(place: &Place) -> String {
    text::raw_hex(&Sha256::digest(place.raw))
}

/// The line that the add wrote into this table is gone, and no other one. Only when nothing came after the add: then it is the
/// last line. Later somebody can have deleted it and written the same words again, and nothing that we get would show that.
fn own_line(i: &Input, name: &str, old: &[Place], left: &[Place]) -> Result<(), Reason> {
    let Some(kept) = i.undoes.as_ref().and_then(|u| u.other_rows.get(name)) else {
        return if old == left { Ok(()) } else { Err(reason("rows", name, "the add did not write a line into this table")) };
    };
    match old.split_last().filter(|(own, _)| undo::nothing_since(i) && sha(own) == *kept) {
        None => Err(reason("undo", name, AT_THE_SHOP)),
        Some((_, rest)) if rest == left => Ok(()),
        Some(_) => Err(reason("rows", name, "the undo takes out the line of the add, and nothing else")),
    }
}
