use crate::{Reason, View, reason, tables, tables::is_dbf};
use contract::{Column, Diff, Folder, FormMap, Job, Proof, Row, RowChange, Table};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Default, Serialize)]
pub struct Changes {
    pub added: Vec<RowChange>,
    pub changed: Vec<RowChange>,
    pub deleted: Vec<RowChange>,
}

impl Changes {
    pub fn extend(&mut self, more: Self) {
        self.added.extend(more.added);
        self.changed.extend(more.changed);
        self.deleted.extend(more.deleted);
    }

    pub fn proof(&self, job: &Job) -> Result<Proof, Reason> {
        let changed_row_keys = self.added.iter().chain(&self.changed).chain(&self.deleted).map(|r| r.key.clone()).collect();
        match job {
            Job::Desk { .. } => Ok(Proof::Desk { changed_row_keys }),
            Job::Restore { target_rev, .. } => Ok(Proof::Restore { same_as_rev: *target_rev }),
            Job::Import { place_version, .. } => Ok(Proof::Import { changed_row_keys, new_place_version: place_version.saturating_add(1) }),
            Job::Undo { .. } => {
                // The record of the form comes first. A line of it in another table can come after it.
                let Some(gone) = self.deleted.first() else { return Err(reason("rows", "", "expected a record that is gone")) };
                Ok(Proof::Undo { gone_row_key: gone.key.clone(), later_jobs_same: true })
            }
            _ => Err(reason("request", "kind", "expected desk, undo, restore or import")),
        }
    }
}

// Keep hidden columns and side-only row updates for copy_records. A desk
// deletion may shift every later row. Match on file and key, not position.
// The number is 0, but for records that share one key.
type Index<'a> = BTreeMap<(&'a str, &'a str, usize), (&'a Row, &'a [u8])>;

/// One table with the bytes of each row as they stand in the file.
pub struct Raw<'a> {
    pub columns: &'a [Column],
    pub dbf: bool,
    header: &'a [u8],
    end: &'a [u8],
    records: Vec<(&'a Row, &'a [u8])>,
}

impl<'a> Raw<'a> {
    pub fn live(&self) -> impl Iterator<Item = (&'a Row, &'a [u8])> {
        self.records.iter().copied().filter(|(r, _)| !r.deleted)
    }

    /// Every place in the order of the file, with a record in it or without.
    pub fn places(&self) -> &[(&'a Row, &'a [u8])] {
        &self.records
    }

    pub fn len(&self) -> usize {
        self.records.len()
    }

    /// The day of the last change, in the head of a DBF file.
    pub fn head_day(&self) -> Option<[u8; 3]> {
        self.header.get(1..4)?.try_into().ok()
    }

    /// Everything around the rows, but for the day and the number of rows in a DBF header.
    pub fn same_frame(&self, other: &Self) -> bool {
        let header = |d: &'a [u8]| if self.dbf { (d.get(..1), d.get(8..)) } else { (Some(d), None) };
        (self.end, header(self.header)) == (other.end, header(other.header))
    }
}

pub fn raw_in<'a>(folder: &'a Folder, file: &str) -> Result<Raw<'a>, Reason> {
    raw(table(folder, file)?, folder.files.get(file).map_or(&[], Vec::as_slice))
}

pub fn raw<'a>(t: &'a Table, data: &'a [u8]) -> Result<Raw<'a>, Reason> {
    let bad = || reason("file", &t.file, "cannot locate the raw rows");
    let dbf = is_dbf(t);
    let width = t.columns.iter().try_fold(usize::from(dbf), |n, c| n.checked_add(c.len as usize)).filter(|n| *n > 0).ok_or_else(bad)?;
    let size = width.checked_mul(t.rows.len()).ok_or_else(bad)?;
    let header = if dbf {
        u16::from_le_bytes(data.get(8..10).and_then(|b| b.try_into().ok()).ok_or_else(bad)?) as usize
    } else {
        data.len().checked_sub(size).ok_or_else(bad)?
    };
    let (header, rest) = data.split_at_checked(header).ok_or_else(bad)?;
    let (records, end) = rest.split_at_checked(size).ok_or_else(bad)?;
    Ok(Raw { columns: &t.columns, dbf, header, end, records: t.rows.iter().zip(records.chunks_exact(width)).collect() })
}

fn index<'a>(folder: &'a Folder, tables: &'a [Table]) -> Result<Index<'a>, Reason> {
    let mut index = Index::new();
    let mut next = BTreeMap::new();
    for t in tables {
        for (r, bytes) in raw(t, folder.files.get(&t.file).map_or(&[], Vec::as_slice))?.live() {
            let key = (t.file.as_str(), r.key.as_str());
            let n = next.entry(key).or_insert(0);
            index.insert((key.0, key.1, *n), (r, bytes));
            *n += 1;
        }
    }
    Ok(index)
}

/// Two people with one name are told apart by their bytes: the same bytes are the same one. What is left is taken in the order of
/// the file, and is changed, new or gone. So no record of such a pair moves without a word about it.
fn pair_up<'a>(old: &Index<'a>, new: Index<'a>) -> Index<'a> {
    let twins: BTreeSet<_> = old.keys().chain(new.keys()).filter(|k| k.2 > 0).map(|k| (k.0, k.1)).collect();
    let (mut same, mut rest): (Index, Index) = new.into_iter().partition(|(k, _)| !twins.contains(&(k.0, k.1)));
    let mut left: BTreeMap<_, BTreeMap<u32, usize>> = BTreeMap::new();
    for (k, (row, bytes)) in old.iter().filter(|(k, _)| twins.contains(&(k.0, k.1))) {
        left.entry((k.0, k.1, *bytes)).or_default().insert(row.number, k.2);
    }
    // First the ones that did not move, then the same bytes at another place.
    for moved in [false, true] {
        rest.retain(|k, row| {
            let places = left.get_mut(&(k.0, k.1, row.1));
            let found = places.and_then(|p| if moved { p.pop_first().map(|(_, n)| n) } else { p.remove(&row.0.number) });
            found.map(|n| same.insert((k.0, k.1, n), *row)).is_none()
        });
    }
    let mut free: BTreeSet<_> = left.into_iter().flat_map(|(k, all)| all.into_values().map(move |n| (k.0, k.1, n))).collect();
    for (k, row) in rest {
        let next = free.range((k.0, k.1, 0)..=(k.0, k.1, usize::MAX)).next().copied();
        // Behind all the old ones of this name when none of them is left.
        let place = next.unwrap_or((k.0, k.1, old.len() + k.2));
        free.remove(&place);
        same.insert(place, row);
    }
    same
}

pub fn changes(before: &Folder, after: &Folder, map: &FormMap, bulk: bool) -> Result<(Diff, Changes), Reason> {
    let (old, new) = (index(before, &before.tables)?, index(after, &after.tables)?);
    let mut diff = if bulk {
        // Whole copies allow key changes and row moves. Check each raw record
        // against its own key, including fixed padding and memo pointers.
        if before.tables.iter().zip(&after.tables).any(|(a, b)| a.columns != b.columns) {
            return Err(reason("file", &map.file, "the table layout changed"));
        }
        Diff { rows_before: old.len() as u32, rows_after: new.len() as u32, ..Diff::default() }
    } else {
        book::compare(before, after, &map.side_changes)
    };
    if let Some(r) = diff.refused.first() {
        return Err(reason("side", &r.file, &r.why));
    }
    let rows = between(&old, new)?;
    if bulk {
        diff.added.clone_from(&rows.added);
        diff.changed.clone_from(&rows.changed);
        diff.deleted.clone_from(&rows.deleted);
    }
    Ok((diff, rows))
}

/// The same list for the tables that the map does not describe. The key of a row is its place there. When the program made the
/// table smaller, a place can hold another row now, and the list says so with the old and the new values.
pub fn others(before: &View, after: &View) -> Result<Changes, Reason> {
    between(&index(&before.folder, &before.others)?, index(&after.folder, &after.others)?)
}

/// Every cell that this job wrote holds something that its column can hold.
pub fn fit(changes: &Changes, after: &View) -> Result<(), Reason> {
    for change in changes.added.iter().chain(&changes.changed) {
        let cell = |side: &Option<contract::Vals>, name: &str| side.as_ref().and_then(|v| v.get(name)).cloned().unwrap_or_default();
        let columns = after.table(&change.file).map_or(&[][..], |t| &t.columns);
        let wrong = |c: &&Column| {
            let now = cell(&change.after_bytes, &c.name);
            now != cell(&change.before_bytes, &c.name) && !tables::can_hold(c, &now)
        };
        if let Some(c) = columns.iter().find(wrong) {
            return Err(reason("field", &change.file, &format!("row {}: {} cannot hold this value", change.row_number, c.name)));
        }
    }
    Ok(())
}

fn between(old: &Index, new: Index) -> Result<Changes, Reason> {
    let new = &pair_up(old, new);
    let keys: BTreeSet<_> = old.keys().chain(new.keys()).collect();
    let mut rows = Changes::default();
    // The places of the records that are gone, in the order of the file.
    let twins: BTreeSet<_> = keys.iter().filter(|k| k.2 > 0).map(|k| (k.0, k.1)).collect();
    let mut gone: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    for (place, (row, _)) in old.iter().filter(|(place, _)| !new.contains_key(*place)) {
        gone.entry(place.0).or_default().push(row.number);
    }
    gone.values_mut().for_each(|all| all.sort_unstable());
    for place @ &(file, key, _) in keys {
        let left = old.get(place).map(|x| x.0);
        let right = new.get(place).map(|x| x.0);
        let (list, row) = match (left, right) {
            (None, Some(r)) => (&mut rows.added, r),
            (Some(r), None) => (&mut rows.deleted, r),
            // A program can close the gap of a record that it takes out. Each one behind it moves up, and that is no change of it.
            // Two records with one key are told apart by their place, so for them it is one.
            (Some(a), Some(b))
                if old.get(place) != new.get(place)
                    && (twins.contains(&(file, key))
                        || old.get(place).map(|x| x.1) != new.get(place).map(|x| x.1)
                        || !moved_up(a, b, gone.get(file))) =>
            {
                (&mut rows.changed, b)
            }
            _ => continue,
        };
        if left
            .into_iter()
            .chain(right)
            .any(|r| r.values.len() != r.bytes.len() || r.values.len() > 64 || r.values.values().any(|v| v.chars().count() > 2000))
        {
            return Err(reason("file", file, "a changed row has unreadable or oversized fields"));
        }
        list.push(RowChange {
            file: file.into(),
            row_number: row.number,
            key: key.into(),
            before: left.map(|r| r.values.clone()),
            after: right.map(|r| r.values.clone()),
            before_bytes: left.map(|r| r.bytes.clone()),
            after_bytes: right.map(|r| r.bytes.clone()),
        });
    }
    Ok(rows)
}

/// The same record, as many places further up as records before it are gone.
fn moved_up(was: &Row, now: &Row, gone: Option<&Vec<u32>>) -> bool {
    let before = gone.map_or(0, |all| all.partition_point(|n| *n < was.number));
    (&was.values, &was.bytes) == (&now.values, &now.bytes) && now.number as usize + before == was.number as usize
}

pub fn table<'a>(folder: &'a Folder, file: &str) -> Result<&'a Table, Reason> {
    folder.tables.iter().find(|t| t.file == file).ok_or_else(|| reason("file", file, "missing table"))
}

// A DBF memo field in Row.bytes holds the text. Check the pointer too,
// since a new block can contain exactly the same text.
pub fn memo_pointer<'a>(folder: &'a Folder, t: &Table, r: &Row, column: &str) -> Option<&'a [u8]> {
    let data = folder.files.get(&t.file)?;
    let header = u16::from_le_bytes(data.get(8..10)?.try_into().ok()?) as usize;
    let width = u16::from_le_bytes(data.get(10..12)?.try_into().ok()?) as usize;
    let offset = t.columns.iter().take_while(|c| c.name != column).map(|c| c.len as usize).sum::<usize>();
    let start = header + width * (r.number as usize - 1) + 1 + offset;
    data.get(start..start + 10)
}
