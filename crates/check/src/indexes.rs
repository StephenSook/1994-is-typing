//! The old program finds a record through its own index. A save that leaves the record out of it is lost work:
//! the row is in the file, and nobody at the counter can open it.
//!
//! We read two kinds: Clipper (NTX) and FoxPro (CDX). The list of files says by which rule each index is made. Every key must be
//! the one that this rule makes out of its row, every row must stand there, and the keys must stand in the order of their bytes.
//! Nothing is learned from the index that is looked at.
use crate::{BookFile, Reason, Tag, index_key::Key, reason};
use book::{cdx, ntx};
use contract::{FormMap, Row, Table};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

/// One index. A FoxPro file can hold more than one of them.
struct Index {
    name: String,
    rule: String,
    head: String,
    key_len: usize,
    foxpro: bool,
    /// Of records with the same key only one is in here.
    unique: bool,
    entries: Vec<(u32, Vec<u8>)>,
}

/// None for a file that is no index of these two kinds, or a damaged one.
fn open(data: &[u8], table: &Table) -> Option<Vec<Index>> {
    let head = |parts: &[&[u8]]| text::raw_hex(&Sha256::digest(parts.concat()));
    if let Some(i) = ntx::read(data) {
        return Some(vec![Index {
            name: String::new(),
            rule: i.expression.to_owned(),
            head: head(&[i.shape, i.expression.as_bytes()]),
            key_len: i.key_len,
            foxpro: false,
            unique: false,
            entries: i.entries.into_iter().map(|(n, key)| (n, key.to_vec())).collect(),
        }]);
    }
    let number = |rule: &str| {
        let name = rule.rsplit("->").next().unwrap_or(rule).trim();
        table.columns.iter().any(|c| c.name.eq_ignore_ascii_case(name) && c.kind != "C")
    };
    let file = cdx::read(data, number)?;
    let one = |t: cdx::Tag| {
        // Only for some of the records, by a rule that we do not read.
        (!t.partial).then(|| Index {
            name: String::from_utf8_lossy(&t.name).trim_end().to_owned(),
            rule: t.expression.to_owned(),
            head: head(&[file.shape, t.shape]),
            key_len: t.key_len,
            foxpro: true,
            unique: t.unique,
            entries: t.entries,
        })
    };
    file.tags.into_iter().map(one).collect()
}

fn tag(i: &Index) -> Tag {
    Tag { name: i.name.clone(), rule: i.rule.clone(), head: i.head.clone() }
}

/// What an index file holds, when it is an index of this table. With `read` its rule is one that we can read and its keys are
/// proven. Without, the rule only speaks of columns of this table, and every row has its number there.
pub fn tags(data: &[u8], table: &Table, read: bool) -> Option<Vec<Tag>> {
    let all = open(data, table)?;
    let fits = |i: &Index| match read {
        true => Key::parse(&i.rule, i.key_len, i.foxpro, table).is_some() && keys(i, table).is_ok(),
        false => !named(&i.rule, table).is_empty() && numbers(i, table),
    };
    all.iter().all(fits).then(|| all.iter().map(tag).collect())
}

const UNREAD: &str = "cannot say: nobody can read how the keys of this index are made";
const UNPROVEN: &str = "cannot say: nobody has seen what the program makes of a letter in this key";
const MISSING: &str = "the index does not lead to every record";

pub fn prove(f: &BookFile, data: &[u8], table: &Table, map: &FormMap) -> Result<(), Reason> {
    let bad = |why| reason("side", &f.file, why);
    if f.tags.is_empty() {
        return Err(reason("index", &f.file, UNREAD));
    }
    let all = open(data, table).ok_or_else(|| bad("the index is damaged"))?;
    if !all.iter().map(tag).eq(f.tags.iter().cloned()) {
        return Err(bad("the index is made in another way than the program makes it"));
    }
    for index in &all {
        match keys(index, table) {
            Ok(()) => {}
            Err(Why::Wrong) => return Err(bad(MISSING)),
            // The list says so, with a reason. Never for the table of the form.
            Err(Why::Unread | Why::Unproven) if f.why.is_some() && table.file != map.file => {
                if !numbers(index, table) {
                    return Err(bad(MISSING));
                }
            }
            Err(Why::Unread) => return Err(reason("index", &f.file, UNREAD)),
            Err(Why::Unproven) => return Err(reason("index", &f.file, UNPROVEN)),
        }
    }
    Ok(())
}

/// A living record that has no key of its own in a list of different keys, because another one holds the same key. The record is
/// saved, and the program does not find it through this index.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotInIndex {
    /// The table and the key of the record.
    pub file: String,
    pub key: String,
    pub index: String,
    /// The key of the record that the program finds instead.
    pub same_as: String,
    /// The boxes of the form that the index is made of. Who may not see one of them may not see this note. An empty list says
    /// that no box shows what the index is made of.
    pub boxes: Vec<String>,
}

/// `table` and the index of it are proven.
pub fn left_out(f: &BookFile, data: &[u8], table: &Table, map: &FormMap) -> Vec<NotInIndex> {
    let mut all = Vec::new();
    for index in open(data, table).unwrap_or_default().iter().filter(|i| i.unique) {
        let key = Key::parse(&index.rule, index.key_len, index.foxpro, table);
        let named = named(&index.rule, table);
        let same = |a: &Row, b: &Row| match key.as_ref().and_then(|k| k.of(a).zip(k.of(b))) {
            Some((a, b)) => a == b,
            None => named.iter().all(|name| a.bytes.get(*name) == b.bytes.get(*name)),
        };
        let shown = map.boxes.iter().filter(|b| table.file == map.file && named.contains(&&b.column));
        let boxes: Vec<String> = shown.map(|b| b.key.clone()).collect();
        let there: BTreeSet<u32> = index.entries.iter().map(|(n, _)| *n).collect();
        for row in table.live().filter(|r| !there.contains(&r.number)) {
            let Some(holder) = table.live().find(|r| there.contains(&r.number) && same(r, row)) else { continue };
            // A file can hold two such lists. The record is named once, with the boxes of both.
            if let Some(n) = all.iter_mut().find(|n: &&mut NotInIndex| n.key == row.key) {
                n.boxes.extend(boxes.iter().filter(|b| !n.boxes.contains(b)).cloned().collect::<Vec<_>>());
                continue;
            }
            let (file, index, same_as) = (table.file.clone(), f.file.clone(), holder.key.clone());
            all.push(NotInIndex { file, key: row.key.clone(), index, same_as, boxes: boxes.clone() });
        }
    }
    all
}

enum Why {
    Wrong,
    Unread,
    Unproven,
}

/// The columns of the table that the rule speaks of.
fn named<'a>(rule: &str, table: &'a Table) -> Vec<&'a String> {
    let rule = rule.to_ascii_uppercase();
    let words: BTreeSet<_> = rule.split(|c: char| !c.is_ascii_alphanumeric() && c != '_').collect();
    table.columns.iter().map(|c| &c.name).filter(|name| words.contains(name.to_ascii_uppercase().as_str())).collect()
}

/// The number of every row stands there once. A list of different keys leaves a row out only when another one that it has holds
/// the same bytes in every column of the rule.
fn numbers(index: &Index, table: &Table) -> bool {
    let named = named(&index.rule, table);
    let cells = |row: &Row| named.iter().map(|name| row.bytes.get(*name).cloned()).collect::<Vec<_>>();
    let mut left: BTreeMap<u32, &Row> = table.rows.iter().map(|r| (r.number, r)).collect();
    let Some(there) = index.entries.iter().map(|(n, _)| left.remove(n).map(cells)).collect::<Option<BTreeSet<_>>>() else { return false };
    left.values().all(|row| index.unique && !named.is_empty() && there.contains(&cells(row)))
}

fn keys(index: &Index, table: &Table) -> Result<(), Why> {
    // No row and no key: this is right by every rule.
    if index.entries.is_empty() && table.rows.is_empty() {
        return Ok(());
    }
    let key = Key::parse(&index.rule, index.key_len, index.foxpro, table).ok_or(Why::Unread)?;
    let mut left: BTreeMap<u32, &Row> = table.rows.iter().map(|r| (r.number, r)).collect();
    // For each key, whether the record that it leads to is there.
    let mut found: BTreeMap<&[u8], bool> = BTreeMap::new();
    let mut before: Option<&[u8]> = None;
    for (number, have) in &index.entries {
        let row = left.remove(number).ok_or(Why::Wrong)?;
        let twice = found.insert(have, !row.deleted).is_some();
        if key.of(row).ok_or(Why::Unproven)? != *have || before.is_some_and(|b| b > have.as_slice()) || twice && index.unique {
            return Err(Why::Wrong);
        }
        before = Some(have);
    }
    // A list of different keys keeps the first record of each. A record that lives needs one that lives under its key.
    for row in left.values() {
        let want = key.of(row).ok_or(Why::Unproven)?;
        if !index.unique || !found.get(want.as_slice()).is_some_and(|lives| *lives || row.deleted) {
            return Err(Why::Wrong);
        }
    }
    Ok(())
}
