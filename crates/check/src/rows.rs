use crate::{Reason, keys, reason};
use contract::{BookSource, Column, Diff, Folder, FormMap, Job, Proof, Row, RowChange, Table};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

pub fn read(source: &BookSource) -> Result<Folder, Reason> {
    if let Some(file) = book::twin_key(source) {
        return Err(reason("key", file, "a live key is missing, unreadable or repeated"));
    }
    let folder = book::read_book(source).map_err(|e| reason("file", &e.file, &e.detail))?;
    let mut count = 0u32;
    for (table, spec) in folder.tables.iter().zip(&source.tables) {
        let key = keys::column(table, &spec.key_column)?;
        let mut seen = BTreeSet::new();
        for row in table.live() {
            if row.key.trim().is_empty()
                || !row.values.contains_key(&spec.key_column)
                || !seen.insert(keys::identity(&table.file, key, &row.key))
            {
                return Err(reason("key", &table.file, "a live key is missing, unreadable or repeated"));
            }
            count = count.checked_add(1).ok_or_else(|| reason("file", &table.file, "too many rows"))?;
        }
    }
    Ok(folder)
}

#[derive(Debug, Default, Serialize)]
pub struct Changes {
    pub added: Vec<RowChange>,
    pub changed: Vec<RowChange>,
    pub deleted: Vec<RowChange>,
}

impl Changes {
    pub fn proof(&self, job: &Job) -> Result<Proof, Reason> {
        let changed_row_keys = self.added.iter().chain(&self.changed).chain(&self.deleted).map(|r| r.key.clone()).collect();
        match job {
            Job::Desk { .. } => Ok(Proof::Desk { changed_row_keys }),
            Job::Restore { target_rev, .. } => Ok(Proof::Restore { same_as_rev: *target_rev }),
            Job::Import { place_version, .. } => Ok(Proof::Import { changed_row_keys, new_place_version: place_version.saturating_add(1) }),
            Job::Undo { .. } => {
                let [gone] = &self.deleted[..] else { return Err(reason("rows", "", "expected one record that is gone")) };
                Ok(Proof::Undo { gone_row_key: gone.key.clone(), later_jobs_same: true })
            }
            _ => Err(reason("request", "kind", "expected desk, undo, restore or import")),
        }
    }
}

// Keep hidden columns and side-only row updates for copy_records. A desk
// deletion may shift every later row. Match on file and key, not position.
type Index<'a> = BTreeMap<(&'a str, &'a str), (&'a Row, &'a [u8])>;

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

pub fn raw<'a>(folder: &'a Folder, file: &str) -> Result<Raw<'a>, Reason> {
    let t = table(folder, file)?;
    let bad = || reason("file", &t.file, "cannot locate the raw rows");
    let data = folder.files.get(&t.file).ok_or_else(bad)?;
    let dbf = t.columns.first().is_some_and(|c| matches!(c.kind.as_str(), "C" | "N" | "F" | "D" | "L" | "M"));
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

fn index(folder: &Folder) -> Result<Index<'_>, Reason> {
    let mut index = Index::new();
    for t in &folder.tables {
        index.extend(raw(folder, &t.file)?.live().map(|(r, bytes)| ((t.file.as_str(), r.key.as_str()), (r, bytes))));
    }
    Ok(index)
}

pub fn changes(before: &Folder, after: &Folder, map: &FormMap, bulk: bool) -> Result<(Diff, Changes), Reason> {
    let old = index(before)?;
    let new = index(after)?;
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
    let keys: BTreeSet<_> = old.keys().chain(new.keys()).collect();
    let mut rows = Changes::default();
    for &(file, key) in keys {
        let left = old.get(&(file, key)).map(|x| x.0);
        let right = new.get(&(file, key)).map(|x| x.0);
        let (list, row) = match (left, right) {
            (None, Some(r)) => (&mut rows.added, r),
            (Some(r), None) => (&mut rows.deleted, r),
            (Some(_), Some(b)) if old.get(&(file, key)) != new.get(&(file, key)) => (&mut rows.changed, b),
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
    if bulk {
        diff.added.clone_from(&rows.added);
        diff.changed.clone_from(&rows.changed);
        diff.deleted.clone_from(&rows.deleted);
    }
    Ok((diff, rows))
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
