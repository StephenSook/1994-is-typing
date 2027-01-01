//! Tables that the map does not describe. Nobody knows what their fields mean, but every row of them is read and compared.
use crate::{Input, OtherRows, Reason, View, files::AT_THE_SHOP, own, reason, rows};
use contract::{JobKind, Table};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

/// The files that got a row and still have the day from before in the head. Either the program does not date its file, and then
/// every entry of it will be refused, or the last save before was on the same day. Only the day of that computer could tell.
pub fn undated(before: &View, after: &View) -> Result<Vec<String>, Reason> {
    Ok(own::heads(before, after, true)?.into_iter().filter(|h| h.kept).map(|h| h.file).collect())
}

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
/// not checked, because nobody knows what it means. `published` is the book as the undone add left it.
pub fn check(i: &Input, before: &View, after: &View, published: Option<&View>) -> Result<OtherRows, Reason> {
    let mut brought = OtherRows::new();
    for (a, b) in before.others.iter().zip(&after.others) {
        let (name, bad) = (&a.file, |why| Err(reason("rows", &a.file, why)));
        if !rows::raw(a, before.data(name))?.same_frame(&rows::raw(b, after.data(name))?) {
            return bad("the head or the end of another table changed");
        }
        let (old, left) = (places(before, a)?, places(after, b)?);
        if i.job.kind() == JobKind::Undo {
            own_line(i, name, &old, &left, published)?;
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
pub fn whole_book(before: &View, after: &View) -> Result<(), Reason> {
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
    }
    Ok(())
}

fn sha(place: &Place) -> String {
    text::raw_hex(&Sha256::digest(place.raw))
}

/// The line that the add wrote into this table is gone, and no other one. It is the one that the checker saw when it accepted the
/// add, it stands where the add wrote it, and no other line looks the same. Otherwise nobody could say whose line it is.
fn own_line(i: &Input, name: &str, old: &[Place], left: &[Place], published: Option<&View>) -> Result<(), Reason> {
    let Some(kept) = i.undoes.as_ref().and_then(|u| u.other_rows.get(name)) else {
        return if old == left { Ok(()) } else { Err(reason("rows", name, "the add did not write a line into this table")) };
    };
    let no = || reason("undo", name, AT_THE_SHOP);
    let then = published.ok_or_else(no)?;
    let then = places(then, then.table(name).ok_or_else(no)?)?;
    let (own, earlier) = then.split_last().ok_or_else(no)?;
    let at = earlier.len();
    if sha(own) != *kept || old.iter().filter(|p| p.raw == own.raw).count() != 1 || old.get(at) != Some(own) {
        return Err(no());
    }
    if left.len() + 1 != old.len() || old[..at] != left[..at] || old[at + 1..] != left[at..] {
        return Err(reason("rows", name, "the undo takes out the line of the add, and nothing else"));
    }
    Ok(())
}
