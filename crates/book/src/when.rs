//! The calendar of the old files. Every question about "does this day exist" goes through here.

pub fn day_exists(year: u32, month: u32, day: u32) -> bool {
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let last = match month {
        2 => 28 + u32::from(leap),
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => 0,
    };
    year > 0 && (1..=last).contains(&day)
}

/// A day as a date column stores it: YYYYMMDD.
pub fn is_day(s: &str) -> bool {
    let part = |from: usize, to: usize| s.get(from..to).and_then(|s| s.parse().ok()).unwrap_or(0);
    s.len() == 8 && s.bytes().all(|b| b.is_ascii_digit()) && day_exists(part(0, 4), part(4, 6), part(6, 8))
}

/// The day of the last change in the head of a DBF file: the year since 1900 or in its century, the month and the day.
/// Three zeros mean that no program ever filled it in.
pub(crate) fn head_day_exists(head: [u8; 3]) -> bool {
    let [year, month, day] = head.map(u32::from);
    head == [0; 3] || day_exists(1900 + year, month, day) || year < 100 && day_exists(2000 + year, month, day)
}
