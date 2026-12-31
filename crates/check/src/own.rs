//! What the old program writes by itself: the day of its own computer, and counters.
use crate::{Input, Reason, reason, rows, values};
use contract::{Diff, Folder, JobKind, RowChange, SideKind};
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

/// Every day that the program wrote is one of `machineDays`, and every counter that it moved went one step.
pub fn check(i: &Input, before: &Folder, after: &Folder, diff: &Diff, changed: &[RowChange]) -> Result<(), Reason> {
    let kind = i.job.kind();
    let days = i.machine_days.as_ref();
    if let Some(d) = days
        && !(values::is_day(&d.start) && values::is_day(&d.end) && d.start <= d.end)
    {
        return Err(reason("day", "machineDays", "expected two days that exist, as YYYYMMDD, the first one first"));
    }
    let known = || days.ok_or_else(|| reason("day", "machineDays", "the program writes the day of its computer, and nobody said which"));
    for old in &before.tables {
        let head = |folder: &Folder| {
            let table = rows::raw(folder, &old.file)?;
            Ok::<_, Reason>(table.dbf.then(|| table.head_day()).flatten())
        };
        let (was, now) = (head(before)?, head(after)?);
        if let Some(day) = now.filter(|_| was != now)
            && !in_head(known()?, day, kind == JobKind::Desk)
        {
            return Err(reason("day", &old.file, "the day in the head of the file is not the day of the computer"));
        }
    }
    // At the desk a person types dates and numbers as well, and the file does not say who wrote them.
    if kind == JobKind::Desk {
        return Ok(());
    }
    for rule in &i.map.side_changes {
        let Some(name) = &rule.column else { continue };
        if rule.kind == SideKind::Date {
            known()?;
        }
        for row in diff.added.iter().chain(changed).filter(|r| r.file == rule.file) {
            let bytes = |side: &Option<contract::Vals>| side.as_ref().and_then(|v| v.get(name)).cloned();
            if row.before.is_some() && bytes(&row.before_bytes) == bytes(&row.after_bytes) {
                continue;
            }
            let (was, now) = (bytes(&row.before).unwrap_or_default(), bytes(&row.after).unwrap_or_default());
            match rule.kind {
                SideKind::Date if !known()?.has(&now, false) => {
                    return Err(reason("day", name, "the date that the program fills in is not the day of the computer"));
                }
                // A new row starts at zero, and `starts_clean` looks at that.
                SideKind::Counter if row.before.is_some() && !one_step(&was, &now) => {
                    return Err(reason("counter", name, "a counter moved by more than one step"));
                }
                _ => {}
            }
        }
    }
    Ok(())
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
    visit && [&days.start, &days.end].iter().any(|d| days.has(&written(d), true))
}

/// One more than before, or a mark that is set or taken away.
fn one_step(was: &str, now: &str) -> bool {
    let number = |s: &str| if s.is_empty() { Some(0) } else { s.parse::<i64>().ok() };
    match (number(was), number(now)) {
        (Some(a), Some(b)) => a.checked_add(1) == Some(b),
        _ => matches!((was, now), ("T" | "F" | "", "T" | "F")),
    }
}
