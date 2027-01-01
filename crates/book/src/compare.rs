use crate::{field, fixed::register, regions::Regions};
use contract::{Diff, Folder, Refused, Row, RowChange, SideChange, SideChanges, SideKind, SideSeen, Table};
use std::collections::BTreeSet;

/// Count live rows across all tables. A physical place is one-based within its file.
pub fn compare(before: &Folder, after: &Folder, allowed: &SideChanges) -> Diff {
    let mut diff = Diff::default();
    let files: BTreeSet<_> =
        before.files.keys().chain(after.files.keys()).chain(before.tables.iter().chain(&after.tables).map(|t| &t.file)).collect();
    for file in files {
        let old = before.tables.iter().find(|t| &t.file == file);
        let new = after.tables.iter().find(|t| &t.file == file);
        diff.rows_before += old.map_or(0, |t| t.live().count() as u32);
        diff.rows_after += new.map_or(0, |t| t.live().count() as u32);
        let a = before.files.get(file);
        let b = after.files.get(file);
        let mut check = Check { file, allowed, diff: &mut diff };
        match (old, new, a, b) {
            (None, None, _, _) if a != b => check.whole_file(a.map(Vec::len), b.map(Vec::len)),
            (None, None, _, _) => {}
            (Some(old), Some(new), Some(a), Some(b)) => check.table(old, new, a, b),
            _ => check.refuse("a table or its data file appeared or disappeared"),
        }
    }
    register::check_changes(before, after, allowed, &mut diff);
    diff
}

/// What must hold in a copy of the whole book, whatever changed in it. `before` is there when the program itself went on
/// with that book: then a new day in a table's header is its work. A book from outside may carry the day of another tool.
pub fn whole_book(before: Option<&Folder>, after: &Folder) -> Vec<Refused> {
    let mut refused = Vec::new();
    if register::is_stock_list(after) {
        refused.extend(register::wrong_index(after));
    }
    for table in &after.tables {
        let dbf = table.columns.first().is_some_and(|c| matches!(c.kind.as_str(), "C" | "N" | "F" | "D" | "L" | "M"));
        if dbf
            && let Some(a) = before.and_then(|folder| folder.files.get(&table.file))
            && after.files.get(&table.file).is_none_or(|b| !day_is_kept_or_real(a, b))
        {
            refused.push(Refused { file: table.file.clone(), why: NO_DAY.into() });
        }
    }
    refused
}

const NO_DAY: &str = "the header has a day of the last change that does not exist";

/// Bytes 1 to 3 of a DBF header: the year since 1900 or in its century, the month and the day.
/// An old day that is wrong, or was never filled in, may stay. The one that a save writes is a day.
fn day_is_kept_or_real(a: &[u8], b: &[u8]) -> bool {
    let (Some(old), Some(&[year, month, day])) = (a.get(1..4), b.get(1..4)) else { return false };
    let last = match month {
        // 0 can be 2000 and 200 is 2100, which has no such day.
        2 => 28 + u8::from(year % 4 == 0 && year != 200),
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => 0,
    };
    old == [year, month, day] || (1..=last).contains(&day)
}

struct Check<'a> {
    file: &'a str,
    allowed: &'a [SideChange],
    diff: &'a mut Diff,
}

impl Check<'_> {
    fn refuse(&mut self, why: &str) {
        self.diff.refused.push(Refused { file: self.file.into(), why: why.into() });
    }

    fn allows(&self, kind: SideKind, column: Option<&str>) -> bool {
        self.allowed.iter().any(|r| r.file == self.file && r.kind == kind && r.column.as_deref() == column)
    }

    fn side(&mut self, kind: SideKind, column: Option<&str>, at: usize, len: usize) {
        if self.allows(kind, column) {
            self.diff.side.push(SideSeen {
                file: self.file.into(),
                kind,
                column: column.map(str::to_owned),
                at: at as u64,
                len: len as u64,
            });
        } else {
            self.refuse(&format!("the map does not allow this {kind:?} change at byte {at}"));
        }
    }

    fn whole_file(&mut self, old: Option<usize>, new: Option<usize>) {
        let (_, ext) = crate::split_extension(self.file);
        let kind = match ext.to_ascii_uppercase().as_str() {
            "NTX" | "NDX" | "CDX" | "IDX" => SideKind::Index,
            "DBT" | "FPT" => SideKind::Memo,
            _ => SideKind::Counter,
        };
        if kind != SideKind::Index && (old.is_none() || new.is_none()) {
            return self.refuse("a file appeared or disappeared");
        }
        self.side(kind, None, 0, old.max(new).unwrap_or_default());
    }

    fn headers(&mut self, a: &Regions, b: &Regions) {
        if a.eof != b.eof {
            self.refuse("the end of file mark changed");
        }
        if a.header == b.header {
            return;
        }
        if !a.dbf {
            self.side(SideKind::Header, None, 0, a.header.len());
            return;
        }
        if a.header[0] != b.header[0] || a.header[8..] != b.header[8..] {
            self.refuse("the DBF structure or reserved bytes changed");
        }
        if !day_is_kept_or_real(a.header, b.header) {
            self.refuse(NO_DAY);
        }
        // The contract's header rule covers only date and count together.
        if a.header[1..8] != b.header[1..8] && self.allows(SideKind::Header, None) {
            self.side(SideKind::Header, None, 1, 7);
        } else {
            if a.header[1..4] != b.header[1..4] {
                self.side(SideKind::Date, None, 1, 3);
            }
            if a.header[4..8] != b.header[4..8] {
                self.side(SideKind::Header, None, 4, 4);
            }
        }
    }

    fn table(&mut self, old: &Table, new: &Table, first: &[u8], second: &[u8]) {
        let (Some(a), Some(b)) = (Regions::split(old, first), Regions::split(new, second)) else {
            return self.refuse("the file does not fit the decoded rows");
        };
        if old.columns != new.columns || a.header.len() != b.header.len() {
            return self.refuse("the table layout changed");
        }
        self.headers(&a, &b);
        for i in 0..old.rows.len().max(new.rows.len()) {
            let left = old.rows.get(i);
            let right = new.rows.get(i);
            if a.dbf
                && [(left, &a), (right, &b)]
                    .into_iter()
                    .any(|(row, data)| row.is_some_and(|r| data.record(i)[0] != if r.deleted { b'*' } else { b' ' }))
            {
                self.refuse("the deletion mark disagrees with the row");
                continue;
            }
            if left.into_iter().chain(right).any(|r| r.number as usize != i + 1) {
                self.refuse("the row numbers do not match their places");
                continue;
            }
            let mut changed = left != right;
            if let (Some(x), Some(y)) = (left, right) {
                let offset = a.header.len() + i * a.width;
                if x.key != y.key && !x.deleted && !y.deleted {
                    self.refuse(&format!("the key in live row {} changed", i + 1));
                }
                if a.record(i) != b.record(i) {
                    changed = self.fields(old, (x, y), (a.record(i), b.record(i)), offset, usize::from(a.dbf));
                }
            }
            if !changed {
                continue;
            }
            if left.is_none() && !known_gaps(new, b.record(i), i.checked_sub(1).map(|n| b.record(n))) {
                self.refuse(&format!("unused bytes are filled in new row {}", i + 1));
            }
            let was = left.filter(|r| !r.deleted);
            let now = right.filter(|r| !r.deleted);
            let (list, row) = match (was, now) {
                (None, Some(row)) => (&mut self.diff.added, row),
                (Some(row), None) => (&mut self.diff.deleted, row),
                (Some(_), Some(row)) => (&mut self.diff.changed, row),
                (None, None) => {
                    self.refuse(&format!("deleted place {} changed", i + 1));
                    continue;
                }
            };
            list.push(RowChange {
                file: self.file.into(),
                row_number: row.number,
                key: row.key.clone(),
                before: was.map(|r| r.values.clone()),
                after: now.map(|r| r.values.clone()),
                before_bytes: was.map(|r| r.bytes.clone()),
                after_bytes: now.map(|r| r.bytes.clone()),
            });
        }
    }

    // A listed counter or date column can change without a business edit.
    // Check the actual slices too, including gaps and bytes after a text NUL.
    fn fields(&mut self, table: &Table, (x, y): (&Row, &Row), (a, b): (&[u8], &[u8]), base: usize, mut at: usize) -> bool {
        let mut changed = x.deleted != y.deleted || x.key != y.key;
        for col in &table.columns {
            let name = &col.name;
            let end = at + col.len as usize;
            let old = &a[at..end];
            let new = &b[at..end];
            if old != new {
                if col.kind == "padding" {
                    self.refuse(&format!("unused bytes changed at byte {}", base + at));
                } else if col.kind == "M" {
                    changed = true;
                    // The row shows the text of a memo. If only its pointer moved, the row would look the same.
                    if x.bytes.get(name) == y.bytes.get(name) {
                        self.side(SideKind::Memo, Some(name), base + at, old.len());
                    }
                } else if x.bytes.get(name) != Some(&field::hex(old)) || y.bytes.get(name) != Some(&field::hex(new)) {
                    self.refuse("the stored bytes do not match the decoded fields");
                } else if !x.deleted
                    && !y.deleted
                    && x.key == y.key
                    && y.values.contains_key(name)
                    && let Some(kind) = [SideKind::Counter, SideKind::Date].into_iter().find(|&k| self.allows(k, Some(name)))
                {
                    self.side(kind, Some(name), base + at, old.len());
                } else {
                    changed = true;
                }
            } else if x.values.get(name) != y.values.get(name) || x.bytes.get(name) != y.bytes.get(name) {
                // A memo can change in place even when its pointer is unchanged, and even when it cannot be read.
                changed = true;
            }
            at = end;
        }
        changed
    }
}

/// Bytes that no column names. In a new row nothing else would tell us that they hold something, so they must be
/// empty or the same as in the row before it.
fn known_gaps(table: &Table, record: &[u8], last: Option<&[u8]>) -> bool {
    let mut at = 0;
    table.columns.iter().all(|col| {
        let from = at;
        at += col.len as usize;
        let gap = &record[from..at];
        col.kind != "padding" || gap.iter().all(|&b| b == 0) || gap.iter().all(|&b| b == b' ') || last.is_some_and(|l| l[from..at] == *gap)
    })
}
