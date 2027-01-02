//! The rows of an answer in the words of the form, as a person reads them. For the server only: hidden fields are in here too.
//!
//! There is one rule for showing a stored value, `values::display`, and this is where it meets the database.
use crate::{BookFile, Reason, View, list, prove, reason, rows, values};
use contract::{BookSource, Checked, FormMap, Row, RowChange, Table, Vals};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

/// The same rows as `rowChanges`, in the same order.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Records {
    pub added: Vec<Record>,
    pub changed: Vec<Record>,
    pub deleted: Vec<Record>,
}

/// A row of the form's file has `formId`. A row of any other table has `file`, no `values`, and all its columns in `other`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub form_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    /// The same text as in `rowChanges`.
    pub key: String,
    /// Every box of the form, by its key, after the change. For a deleted row, as it was before.
    pub values: Vals,
    /// The columns that changed and that no box stands for. For a row that is new or gone, those that hold something.
    pub other: Vec<String>,
    /// Boxes whose stored value the rule of the box cannot show, like a birthday in another century. We do not guess it.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub unread: Vec<String>,
}

/// One live row of the form's file.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FormRecord {
    pub form_id: String,
    pub key: String,
    pub values: Vals,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub unread: Vec<String>,
}

/// What each box shows for this row, and the boxes that cannot show it.
fn shown(map: &FormMap, row: &Vals) -> (Vals, Vec<String>) {
    let (mut shown, mut unread) = (Vals::new(), Vec::new());
    for b in &map.boxes {
        match row.get(&b.column).map(|stored| values::display(b, stored)) {
            // A number has no zeros in front, so a postcode can be shorter than its mask. Its own rule has read it.
            Some(Ok(value)) if values::shown_in_mask(b, &value) => drop(shown.insert(b.key.clone(), value)),
            _ => unread.push(b.key.clone()),
        }
    }
    unread.sort();
    (shown, unread)
}

fn record(map: &FormMap, change: &RowChange, moved: &[String]) -> Record {
    let nothing = Vals::new();
    let of = |side: &Option<Vals>| side.clone().unwrap_or_default();
    let (before, after) = (of(&change.before), of(&change.after));
    let row = if change.after.is_some() { &after } else { &before };
    let form = change.file == map.file;
    let (values, unread) = if form { shown(map, row) } else { Default::default() };
    // A row that stays is compared by its bytes. The value of a number can be the same in other bytes.
    let both = change.before_bytes.as_ref().zip(change.after_bytes.as_ref());
    let differs = |name: &String| match both {
        Some((was, now)) => was.get(name) != now.get(name) || moved.contains(name),
        None => row.get(name).is_some_and(|value| !value.is_empty()),
    };
    let names = both.map_or(&nothing, |(was, _)| was).keys().chain(row.keys());
    let mut other: Vec<String> =
        names.filter(|name| differs(name) && !(form && map.boxes.iter().any(|b| b.column == **name))).cloned().collect();
    other.sort();
    other.dedup();
    Record {
        form_id: form.then(|| map.form_id.clone()),
        file: (!form).then(|| change.file.clone()),
        key: change.key.clone(),
        values,
        other,
        unread,
    }
}

type Places<'a> = BTreeMap<(&'a str, &'a str), (&'a Table, &'a Row)>;

/// The living rows with a memo field, by file and key.
fn with_texts(view: &View) -> Places<'_> {
    let tables = view.tables().filter(|t| t.columns.iter().any(|c| c.kind == "M"));
    tables.flat_map(|t| t.live().map(move |r| ((t.file.as_str(), r.key.as_str()), (t, r)))).collect()
}

/// `before` and `after` are the books of these changes. The value of a memo field is its text, and a changed row can point to
/// another place with the same text.
pub fn of_changes(map: &FormMap, changes: &rows::Changes, before: &View, after: &View) -> Records {
    let (old, new) = (with_texts(before), with_texts(after));
    let moved = |change: &RowChange| {
        let key = (change.file.as_str(), change.key.as_str());
        let Some(((was_in, was), (now_in, now))) = old.get(&key).zip(new.get(&key)) else { return Vec::new() };
        let memos = was_in.columns.iter().filter(|c| c.kind == "M").map(|c| &c.name);
        memos
            .filter(|name| rows::memo_pointer(&before.folder, was_in, was, name) != rows::memo_pointer(&after.folder, now_in, now, name))
            .cloned()
            .collect()
    };
    let list = |rows: &[RowChange]| rows.iter().map(|row| record(map, row, &[])).collect();
    Records {
        added: list(&changes.added),
        changed: changes.changed.iter().map(|row| record(map, row, &moved(row))).collect(),
        deleted: list(&changes.deleted),
    }
}

/// Whether the boxes of the form stand for columns of this table, each box under a name of its own.
pub fn boxes_fit(map: &FormMap, table: &Table) -> Result<(), Reason> {
    let mut names = BTreeSet::new();
    for b in &map.boxes {
        let Some(column) = table.columns.iter().find(|c| c.name == b.column) else {
            return Err(reason("map", &b.key, &format!("the table has no column {}", b.column)));
        };
        if !names.insert(&b.key) {
            return Err(reason("map", &b.key, "two boxes have the same name"));
        }
        if !values::storage_matches(b, column) {
            return Err(reason("rule", &b.key, "the column holds another kind of value than the box"));
        }
    }
    Ok(())
}

/// Every live row of the form's file, in the order of the file: the records that a shop starts with.
/// A map that does not fit the book is an error with a name, because an empty list would look like an empty shop. So is a book
/// with a broken index: the program itself would not find every record in it.
pub fn records(book: &BookSource, map: &FormMap, files: &[BookFile]) -> Result<Vec<FormRecord>, Reason> {
    if let Some(problem) = map.problems().first() {
        return Err(reason("map", &map.file, problem));
    }
    if !book.tables.iter().any(|t| t.file == map.file && t.key_column == map.key_column) {
        return Err(reason("map", &map.file, "the book has no such table with this key column"));
    }
    if book.storage_table != map.text.storage.table || !values::letters_known(&map.text) {
        return Err(reason("map", &map.file, "the book and the map name different letter tables"));
    }
    let folder = prove::look(&list::of(map, files)?, map, book)?.whole()?.folder;
    let table = rows::table(&folder, &map.file)?;
    boxes_fit(map, table)?;
    Ok(table
        .live()
        .map(|row| {
            let (values, unread) = shown(map, &row.values);
            FormRecord { form_id: map.form_id.clone(), key: row.key.clone(), values, unread }
        })
        .collect())
}
