//! What the old program writes by itself: the day of its own computer, and counters.
use crate::{Input, Reason, View, reason, rows};
use contract::{Diff, JobKind, Row, RowChange, SideKind};
use serde::{Deserialize, Serialize};

/// The day that the old computer had when the typing began and when it ended, as YYYYMMDD, the way a date column stores it.
/// It is the clock of that computer and not today: somebody can set it to an old year on purpose.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MachineDays {
    pub start: String,
    pub end: String,
}

impl MachineDays {
    /// A typed entry can pass midnight, so it has two days. A visit at the desk can stay open for longer.
    fn has(&self, day: &str, visit: bool) -> bool {
        day == self.start || day == self.end || visit && (self.start.as_str()..=self.end.as_str()).contains(&day)
    }
}

/// The caller did not say the day. This is no judgement about the book.
pub const DAY_UNKNOWN: &str = "cannot say: the program writes the day of its computer, and the caller did not give machineDays";
/// A known limit: a program that adds a row and leaves the old day in the head is refused. None of ours does that.
pub const HEAD_KEPT: &str = "this program does not date its file: a row is new and the old day is still in the head";

/// The day that the program wrote into the head of a table.
pub struct Head {
    pub file: String,
    day: [u8; 3],
    /// It is the day from before.
    pub kept: bool,
}

/// Every table with another day in its head, and with `adds` also every one that has a new record. A new record stands where
/// none lived before: at the end, or in the place of a deleted one.
pub fn heads(before: &View, after: &View, adds: bool) -> Result<Vec<Head>, Reason> {
    let mut heads = Vec::new();
    for old in before.tables() {
        let Some(new) = after.table(&old.file) else { continue };
        let (a, b) = (rows::raw(old, before.data(&old.file))?, rows::raw(new, after.data(&old.file))?);
        let Some((was, now)) = a.head_day().zip(b.head_day()).filter(|_| a.dbf) else { continue };
        let is_new = |(at, (row, _)): (usize, &(&Row, &[u8]))| !row.deleted && a.places().get(at).is_none_or(|(old, _)| old.deleted);
        if was != now || adds && b.places().iter().enumerate().any(is_new) {
            heads.push(Head { file: old.file.clone(), day: now, kept: was == now });
        }
    }
    Ok(heads)
}

/// Every day that the program wrote is one of `machineDays`.
pub fn days(i: &Input, before: &View, after: &View, diff: &Diff, changed: &[RowChange]) -> Result<(), Reason> {
    let visit = i.job.kind() == JobKind::Desk;
    // Every captured add wrote the number of rows and the day beside it. An undo can bring back a file from before the add.
    let adds = matches!(i.job.kind(), JobKind::Add | JobKind::Desk);
    let days = i.machine_days.as_ref();
    if let Some(d) = days
        && !(book::is_day(&d.start) && book::is_day(&d.end) && d.start <= d.end)
    {
        return Err(reason("day", "machineDays", "expected two days that exist, as YYYYMMDD, the first one first"));
    }
    let known = || days.ok_or_else(|| reason("day", "machineDays", DAY_UNKNOWN));
    for Head { file, day, kept } in heads(before, after, adds)? {
        if !in_head(known()?, day, visit) {
            let why = if kept { HEAD_KEPT } else { "the day in the head of the file is not the day of the computer" };
            return Err(reason("day", &file, why));
        }
    }
    // At the desk a person types dates and numbers as well, and the file does not say who wrote them.
    if visit {
        return Ok(());
    }
    if i.map.side_changes.iter().any(|r| r.kind == SideKind::Date && r.column.is_some()) {
        known()?;
    }
    for w in written(i, SideKind::Date, diff, changed) {
        if !known()?.has(&w.now, false) {
            return Err(reason("day", w.column, "the date that the program fills in is not the day of the computer"));
        }
    }
    Ok(())
}

/// Every counter that the program moved went one step. A new row starts at zero, and `starts_clean` looks at that.
pub fn counters(i: &Input, diff: &Diff, changed: &[RowChange]) -> Result<(), Reason> {
    if i.job.kind() == JobKind::Desk {
        return Ok(());
    }
    for w in written(i, SideKind::Counter, diff, changed) {
        if !w.new_row && !one_step(&w.was, &w.now) {
            return Err(reason("counter", w.column, "a counter moved by more than one step"));
        }
    }
    Ok(())
}

/// A value that the program wrote into a column of its own.
struct Written<'a> {
    column: &'a str,
    was: String,
    now: String,
    new_row: bool,
}

fn written<'a>(i: &'a Input, kind: SideKind, diff: &Diff, changed: &[RowChange]) -> Vec<Written<'a>> {
    let value = |side: &Option<contract::Vals>, name: &str| side.as_ref().and_then(|v| v.get(name)).cloned();
    let mut all = Vec::new();
    for rule in i.map.side_changes.iter().filter(|r| r.kind == kind) {
        let Some(column) = rule.column.as_deref() else { continue };
        for row in diff.added.iter().chain(changed).filter(|r| r.file == rule.file) {
            if row.before.is_some() && value(&row.before_bytes, column) == value(&row.after_bytes, column) {
                continue;
            }
            let (was, now) = (value(&row.before, column).unwrap_or_default(), value(&row.after, column).unwrap_or_default());
            all.push(Written { column, was, now, new_row: row.before.is_none() });
        }
    }
    all
}

/// Bytes 1 to 3 of a DBF head: the year, the month and the day. Some programs write the year since 1900 and some the year
/// in its century, so 126 and 26 are both 2026.
fn in_head(days: &MachineDays, head: [u8; 3], visit: bool) -> bool {
    let [year, month, day] = head.map(u32::from);
    let same = |d: &str| {
        let part = |from: usize, to: usize| d.get(from..to).and_then(|s| s.parse::<u32>().ok());
        part(4, 6) == Some(month)
            && part(6, 8) == Some(day)
            && part(0, 4).is_some_and(|y| y % 100 == year || y.checked_sub(1900) == Some(year))
    };
    if same(&days.start) || same(&days.end) {
        return true;
    }
    // The head does not say the century. Take the one of the first or of the last day of the visit.
    let written = |d: &str| {
        let century = d.get(..4).and_then(|y| y.parse::<u32>().ok()).unwrap_or(0) / 100;
        let year = if year < 100 { century * 100 + year } else { 1900 + year };
        format!("{year:04}{month:02}{day:02}")
    };
    visit && [&days.start, &days.end].iter().map(|d| written(d)).any(|d| book::is_day(&d) && days.has(&d, true))
}

/// One more than before, or a mark that is set or taken away.
fn one_step(was: &str, now: &str) -> bool {
    let number = |s: &str| if s.is_empty() { Some(0) } else { s.parse::<i64>().ok() };
    match (number(was), number(now)) {
        (Some(a), Some(b)) => a.checked_add(1) == Some(b),
        _ => matches!((was, now), ("T" | "F" | "", "T" | "F")),
    }
}
