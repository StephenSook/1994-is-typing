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
    // Each record of the table has one key at most. Without this a small file can unpack into a whole memory full of spaces.
    let width: usize = table.columns.iter().map(|c| c.len as usize).sum();
    let most = cdx::Most { entries: table.rows.len(), bytes: table.rows.len().saturating_mul(8 * width).saturating_add(32 << 20) };
    let file = cdx::read(data, most, number)?;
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
        true => Key::parse(&i.rule, i.key_len, i.foxpro, table).is_some() && matches!(keys(i, table), Ok(lost) if lost.is_empty()),
        false => !named(&i.rule, table).is_empty() && numbers(i, table),
    };
    all.iter().all(fits).then(|| all.iter().map(tag).collect())
}

const UNREAD: &str = "cannot say: nobody can read how the keys of this index are made";
const UNPROVEN: &str = "cannot say: nobody has seen what the program makes of a letter in this key";
pub const MISSING: &str = "the index does not lead to every record";

/// Gives the numbers of the living rows that no key of their own and no other record stands for. `lost` says when that is right.
pub fn prove(f: &BookFile, data: &[u8], table: &Table, map: &FormMap) -> Result<BTreeSet<u32>, Reason> {
    let bad = |why| reason("side", &f.file, why);
    if f.tags.is_empty() {
        return Err(reason("index", &f.file, UNREAD));
    }
    let all = open(data, table).ok_or_else(|| bad("the index is damaged"))?;
    if !all.iter().map(tag).eq(f.tags.iter().cloned()) {
        return Err(bad("the index is made in another way than the program makes it"));
    }
    let mut lost = BTreeSet::new();
    for index in &all {
        match keys(index, table) {
            Ok(more) => lost.extend(more),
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
    Ok(lost)
}

/// Two people have one name, and only the first one is in the index. When the first one gets another name, the program does not
/// put the second one in: nobody finds that record until somebody makes the index anew (docs/spikes/eac.md). So a record may
/// stand there without a key and without another one that holds it, but only when it had no key before with the same words.
/// Both sides are proven, so they hold the same lists in the same order.
pub fn lost(f: &BookFile, (old, was): (&[u8], &Table), (new, now): (&[u8], &Table)) -> Result<(), Reason> {
    let all = |data, table| open(data, table).unwrap_or_default().into_iter().filter(|i| i.unique);
    for (a, b) in all(old, was).zip(all(new, now)) {
        let without = |i: &Index, table: &Table, alone: bool| -> BTreeMap<(String, Vec<u8>), usize> {
            let key = Key::parse(&i.rule, i.key_len, i.foxpro, table);
            let numbers: BTreeSet<u32> = i.entries.iter().map(|(n, _)| *n).collect();
            let held: BTreeSet<&[u8]> = i.entries.iter().map(|(_, key)| key.as_slice()).collect();
            let mut all = BTreeMap::new();
            for row in table.live().filter(|r| !numbers.contains(&r.number)) {
                // Where nobody can read the rule, another record always holds the key. `numbers` has looked at that.
                let Some(key) = key.as_ref().and_then(|k| k.of(row)) else { continue };
                if !(alone && held.contains(key.as_slice())) {
                    *all.entry((row.key.clone(), key)).or_default() += 1;
                }
            }
            all
        };
        let before = without(&a, was, false);
        if without(&b, now, true).iter().any(|(row, n)| before.get(row).is_none_or(|had| had < n)) {
            return Err(reason("side", &f.file, MISSING));
        }
    }
    Ok(())
}

/// A living record that has no key of its own in a list of different keys. The record is saved, and the program does not find it
/// through this index.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NotInIndex {
    /// The table and the key of the record.
    pub file: String,
    pub key: String,
    pub index: String,
    /// The key of the record that holds the same key, so the program finds that one instead. None when nobody holds it any more:
    /// the holder got another name, and the program did not give its key to this one. Then nobody is found.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub same_as: Option<String>,
    /// Every box of the form that the index is made of. Who may not see one of them may not see this note. None when that is not
    /// known, or when a part of the index has no box: then only the owner of the shop may see the note. Never an empty list.
    pub boxes: Option<Vec<String>>,
}

/// A list of different keys, with the record that holds each key.
struct Holders<'a> {
    key: Option<Key<'a>>,
    named: Vec<&'a String>,
    boxes: Option<Vec<String>>,
    numbers: BTreeSet<u32>,
    of: BTreeMap<Vec<u8>, &'a Row>,
}

impl<'a> Holders<'a> {
    fn new(index: &'a Index, table: &'a Table, map: &FormMap) -> Self {
        let key = Key::parse(&index.rule, index.key_len, index.foxpro, table);
        let boxes = key.as_ref().filter(|_| table.file == map.file).and_then(|k| boxes_of(k, map));
        let numbers = index.entries.iter().map(|(n, _)| *n).collect();
        let mut all = Self { key, named: named(&index.rule, table), boxes, numbers, of: BTreeMap::new() };
        for row in table.live().filter(|r| all.numbers.contains(&r.number)).collect::<Vec<_>>() {
            all.of.insert(all.under(row), row);
        }
        all
    }

    /// The key itself. When nobody can say what it is, the cells that it is made of, each in its full width. The first byte says
    /// which of the two it is.
    fn under(&self, row: &Row) -> Vec<u8> {
        let (mut all, more) = match self.key.as_ref().and_then(|k| k.of(row)) {
            Some(key) => (vec![1], key),
            None => (vec![0], self.named.iter().filter_map(|name| row.bytes.get(*name)).flat_map(|cell| cell.bytes()).collect()),
        };
        all.extend(more);
        all
    }
}

/// `table` and the index of it are proven. Each record is looked at once, because a book can have thousands that share one key.
pub fn left_out(f: &BookFile, data: &[u8], table: &Table, map: &FormMap) -> Vec<NotInIndex> {
    let all = open(data, table).unwrap_or_default();
    let lists: Vec<_> = all.iter().filter(|i| i.unique).map(|i| Holders::new(i, table, map)).collect();
    let mut notes = Vec::new();
    for row in table.live() {
        let mut note: Option<NotInIndex> = None;
        for list in lists.iter().filter(|l| !l.numbers.contains(&row.number)) {
            let holder = list.of.get(&list.under(row)).map(|h| h.key.clone()).or_else(|| note.as_ref()?.same_as.clone());
            // A file can hold two such lists. The record is named once, with the boxes of both. What is not known stays so.
            let boxes = match note.take() {
                None => list.boxes.clone(),
                Some(n) => n.boxes.zip(list.boxes.as_ref()).map(|(mut all, more)| {
                    more.iter().for_each(|b| {
                        if !all.contains(b) {
                            all.push(b.clone())
                        }
                    });
                    all
                }),
            };
            note = Some(NotInIndex { file: table.file.clone(), key: row.key.clone(), index: f.file.clone(), same_as: holder, boxes });
        }
        notes.extend(note);
    }
    notes
}

/// A list of different keys may leave a record out, but only one that had no key before, or that this job wrote. Both sides are
/// proven, so they hold the same lists in the same order.
pub fn lets_go((old, was): (&[u8], &Table), (new, now): (&[u8], &Table)) -> bool {
    let all = |data, table| open(data, table).unwrap_or_default().into_iter().filter(|i| i.unique);
    all(old, was).zip(all(new, now)).any(|(a, b)| {
        let numbers = |i: &Index| i.entries.iter().map(|(n, _)| *n).collect::<BTreeSet<u32>>();
        let (had, has) = (numbers(&a), numbers(&b));
        // How often each record was in the list, lives now, and is in the list now. Two people can have the same words.
        let mut all: BTreeMap<(&str, &contract::Vals), [usize; 3]> = BTreeMap::new();
        for r in was.live().filter(|r| had.contains(&r.number)) {
            all.entry((&r.key, &r.bytes)).or_default()[0] += 1;
        }
        for r in now.live() {
            if let Some(n) = all.get_mut(&(r.key.as_str(), &r.bytes)) {
                n[1] += 1;
                n[2] += usize::from(has.contains(&r.number));
            }
        }
        all.values().any(|[had, lives, has]| has < had.min(lives))
    })
}

/// The boxes of all columns of the key. None when one of the columns has no box.
fn boxes_of(key: &Key, map: &FormMap) -> Option<Vec<String>> {
    let mut all = Vec::new();
    for column in key.columns() {
        let before = all.len();
        all.extend(map.boxes.iter().filter(|b| b.column == column).map(|b| b.key.clone()));
        if all.len() == before {
            return None;
        }
    }
    (!all.is_empty()).then_some(all)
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
/// the same bytes in every column of the rule. For a record that lives that one must live too.
fn numbers(index: &Index, table: &Table) -> bool {
    let named = named(&index.rule, table);
    let cells = |row: &Row| named.iter().map(|name| row.bytes.get(*name).cloned()).collect::<Vec<_>>();
    let mut left: BTreeMap<u32, &Row> = table.rows.iter().map(|r| (r.number, r)).collect();
    let there = index.entries.iter().map(|(n, _)| left.remove(n).map(|row| (cells(row), !row.deleted)));
    let Some(there) = there.collect::<Option<BTreeSet<_>>>() else { return false };
    let held = |row: &Row| there.contains(&(cells(row), true)) || row.deleted && there.contains(&(cells(row), false));
    left.values().all(|row| index.unique && !named.is_empty() && held(row))
}

/// Gives the numbers of the living rows whose key nobody holds, in a list of different keys.
fn keys(index: &Index, table: &Table) -> Result<BTreeSet<u32>, Why> {
    // No row and no key: this is right by every rule.
    if index.entries.is_empty() && table.rows.is_empty() {
        return Ok(BTreeSet::new());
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
    // A list of different keys keeps the first record of each. A record that lives needs one that lives under its key, or the key
    // is not there at all.
    let mut lost = BTreeSet::new();
    for row in left.values() {
        let want = key.of(row).ok_or(Why::Unproven)?;
        match found.get(want.as_slice()) {
            _ if !index.unique => return Err(Why::Wrong),
            Some(lives) if *lives || row.deleted => {}
            None if !row.deleted => drop(lost.insert(row.number)),
            _ => return Err(Why::Wrong),
        }
    }
    Ok(lost)
}

#[cfg(test)]
mod tests {
    use super::*;
    use contract::Column;

    type List<'a> = (&'a str, u16, &'a [(u16, &'a str)]);

    /// A FoxPro file with lists of different keys. Each has a rule, the length of its key, and its records with their keys.
    fn file(lists: &[List]) -> Vec<u8> {
        let names: Vec<String> = (0..lists.len()).map(|i| format!("LIST{i:02}")).collect();
        let places: Vec<(u16, &str)> = names.iter().enumerate().map(|(i, n)| (1536 * (i as u16 + 1), n.as_str())).collect();
        let mut d = Vec::new();
        for (kind, (rule, len, keys)) in std::iter::once((0xe0, ("", 10, &places[..]))).chain(lists.iter().map(|l| (0x61, *l))) {
            let mut block = vec![0u8; 1536];
            block[..4].copy_from_slice(&(d.len() as u32 + 1024).to_le_bytes());
            block[12..14].copy_from_slice(&len.to_le_bytes());
            block[14] = kind;
            block[512..512 + rule.len()].copy_from_slice(rule.as_bytes());
            let page = &mut block[1024..];
            page[0] = 3;
            page[2] = keys.len() as u8;
            page[4..12].fill(0xff);
            page[14..24].copy_from_slice(&[0xff, 0xff, 0, 0, 0xff, 0xff, 16, 8, 8, 4]);
            let mut end = 512;
            for (i, (record, key)) in keys.iter().enumerate() {
                let item = u32::from(*record) | (u32::from(len) - key.len() as u32) << 24;
                page[24 + 4 * i..28 + 4 * i].copy_from_slice(&item.to_le_bytes());
                page[end - key.len()..end].copy_from_slice(key.as_bytes());
                end -= key.len();
            }
            page[12..14].copy_from_slice(&((end - 24 - 4 * keys.len()) as u16).to_le_bytes());
            d.extend(block);
        }
        d
    }

    const TWO: &[(u16, &str)] = &[(1, "ANNA")];

    /// Two people with one name in every column. Only the first one is in the lists.
    fn table(name: &str) -> Table {
        let columns = ["NAME", "CITY", "SECRET"];
        let row = |number| Row {
            number,
            key: number.to_string(),
            deleted: false,
            values: Default::default(),
            bytes: columns.iter().map(|c| (c.to_string(), "414e4e41".to_owned())).collect(),
        };
        let column = |name: &str| Column { name: name.into(), kind: "C".into(), len: 4, places: 0 };
        Table { file: name.into(), columns: columns.map(column).into(), rows: vec![row(1), row(2)] }
    }

    /// The word of the note about the boxes, when the table has the boxes `name` and `city` and none for SECRET.
    fn told(table_name: &str, lists: &[List]) -> serde_json::Value {
        let mut map: serde_json::Value = serde_json::from_str(include_str!("../../../programs/camera3/map.json")).expect("map");
        map["file"] = "PEOPLE.DBF".into();
        let boxes = map["boxes"].as_array_mut().expect("boxes");
        boxes.truncate(2);
        for (b, (key, column)) in boxes.iter_mut().zip([("name", "NAME"), ("city", "CITY")]) {
            b["key"] = key.into();
            b["column"] = column.into();
        }
        let map: FormMap = serde_json::from_value(map).expect("map");
        let f: BookFile = serde_json::from_str(r#"{"file": "PEOPLE.CDX", "role": "index"}"#).expect("file");
        let notes = left_out(&f, &file(lists), &table(table_name), &map);
        assert_eq!(notes.len(), 1, "one note for the record");
        assert_eq!((notes[0].key.as_str(), notes[0].same_as.as_deref()), ("2", Some("1")));
        serde_json::to_value(&notes[0]).expect("note")["boxes"].clone()
    }

    #[test]
    fn a_note_names_all_boxes_of_its_index() {
        assert_eq!(told("PEOPLE.DBF", &[("NAME", 4, TWO)]), serde_json::json!(["name"]));
        assert_eq!(told("PEOPLE.DBF", &[("NAME+CITY", 8, &[(1, "ANNAANNA")])]), serde_json::json!(["name", "city"]));
        assert_eq!(told("PEOPLE.DBF", &[("NAME", 4, TWO), ("CITY", 4, TWO)]), serde_json::json!(["name", "city"]));
        assert_eq!(told("PEOPLE.DBF", &[("NAME", 4, TWO), ("UPPER(NAME)", 4, TWO)]), serde_json::json!(["name"]));
    }

    #[test]
    fn an_index_with_a_column_that_no_box_shows_is_not_known() {
        assert!(told("PEOPLE.DBF", &[("NAME+SECRET", 8, &[(1, "ANNAANNA")])]).is_null());
        assert!(told("PEOPLE.DBF", &[("SECRET+NAME", 8, &[(1, "ANNAANNA")])]).is_null());
        assert!(told("PEOPLE.DBF", &[("SECRET", 4, TWO)]).is_null());
    }

    #[test]
    fn two_lists_of_which_one_is_not_known_are_not_known() {
        assert!(told("PEOPLE.DBF", &[("NAME", 4, TWO), ("SECRET", 4, TWO)]).is_null());
        assert!(told("PEOPLE.DBF", &[("SECRET", 4, TWO), ("NAME", 4, TWO)]).is_null());
        // A third one does not make it known again.
        assert!(told("PEOPLE.DBF", &[("NAME", 4, TWO), ("SECRET", 4, TWO), ("CITY", 4, TWO)]).is_null());
    }

    #[test]
    fn an_index_of_another_table_is_not_known() {
        assert!(told("OTHER.DBF", &[("NAME", 4, TWO)]).is_null());
    }

    #[test]
    fn a_rule_that_cannot_be_read_whole_is_not_known() {
        assert!(told("PEOPLE.DBF", &[("NAME+HIDDEN()", 4, TWO)]).is_null());
        assert!(told("PEOPLE.DBF", &[("LEFT(NAME,4)", 4, TWO)]).is_null());
        assert!(told("PEOPLE.DBF", &[("NAME", 4, TWO), ("LEFT(NAME,4)", 4, TWO)]).is_null());
    }

    /// Every record is named, and the work grows with the book and not with its square.
    #[test]
    fn a_book_full_of_one_name_is_looked_at_once() {
        let mut people = table("PEOPLE.DBF");
        let row = people.rows[1].clone();
        people.rows.extend((3..=40_000).map(|number| Row { number, key: number.to_string(), ..row.clone() }));
        let map: FormMap = serde_json::from_str(include_str!("../../../programs/camera3/map.json")).expect("map");
        let f: BookFile = serde_json::from_str(r#"{"file": "PEOPLE.CDX", "role": "index"}"#).expect("file");
        // The one that holds the key is the last one.
        const LAST: &[(u16, &str)] = &[(40_000, "ANNA")];
        let data = file(&[("NAME", 4, LAST), ("LEFT(NAME,4)", 4, LAST)]);
        let start = std::time::Instant::now();
        let notes = left_out(&f, &data, &people, &map);
        assert_eq!(notes.len(), 39_999);
        assert!(notes.iter().all(|n| n.same_as.as_deref() == Some("40000")));
        assert!(start.elapsed().as_secs() < 3, "{:?}", start.elapsed());
    }

    /// Also where nobody reads the rule: a record that lives is not left out for one that is gone.
    #[test]
    fn a_record_that_is_gone_holds_no_key_for_one_that_lives() {
        let data = file(&[("LEFT(NAME,4)", 4, TWO)]);
        let mut people = table("PEOPLE.DBF");
        assert!(tags(&data, &people, false).is_some());
        people.rows[0].deleted = true;
        assert!(tags(&data, &people, false).is_none());
        people.rows[1].deleted = true;
        assert!(tags(&data, &people, false).is_some());
    }
}
