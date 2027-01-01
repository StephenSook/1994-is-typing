//! The files whose content nobody reads as a whole. The list of files names the few bytes that the real saves changed in them.
//! Every other byte stays as it is, or nobody can say that the job is right.
use crate::{BookFile, Input, Reason, Role, View, list::Holds, list::Range, list::Rounds, own, reason};
use contract::JobKind;
use sha2::{Digest, Sha256};

pub const UNSEEN: &str = "cannot say: a part of this file changed that no real save has changed";

fn unread(f: &BookFile) -> bool {
    matches!(f.role, Role::Counter | Role::Words | Role::Kept)
}

/// The files that changed and that nobody has read as a whole.
pub fn changed(list: &[BookFile], before: &View, after: &View) -> Vec<String> {
    let blind = list.iter().filter(|f| unread(f) || f.role == Role::Index && f.why.is_some());
    blind.filter(|f| before.data(&f.file) != after.data(&f.file)).map(|f| f.file.clone()).collect()
}

/// What a job may do to them. `real` is false for the learner, which tries a program out that nobody described: it may hear
/// that a file changed for which the list has no ranges, and it has to name that file.
pub fn check(i: &Input, list: &[BookFile], before: &View, after: &View, real: bool) -> Result<(), Reason> {
    for f in list.iter().filter(|f| unread(f)) {
        let (was, now) = (before.data(&f.file), after.data(&f.file));
        // A file without a byte is there, and a missing one is not.
        if f.later && before.folder.files.get(&f.file) != after.folder.files.get(&f.file) {
            return Err(reason("side", &f.file, A_SALE));
        }
        if f.frame.is_none() || was == now {
            parts(i, f, before, after, real)?;
        } else if let Err(why) = page(i, f, before, after) {
            // The totals can be of a kind that we have never seen, like sales by card. Then they have to stay as they were.
            parts(i, f, before, after, real).map_err(|_| why)?;
        }
    }
    Ok(())
}

/// The old file with the new bytes in the ranges has to be the new file.
fn parts(i: &Input, f: &BookFile, before: &View, after: &View, real: bool) -> Result<(), Reason> {
    let (was, now) = (before.data(&f.file), after.data(&f.file));
    let learned = !real && f.role != Role::Kept && f.ranges.is_empty() && now.len() >= was.len();
    let mut right = was.to_vec();
    for r in &f.ranges {
        let span = r.at..r.at.saturating_add(r.len);
        let (Some(old), Some(new)) = (right.get_mut(span.clone()), now.get(span)) else {
            return Err(reason("side", &f.file, UNSEEN));
        };
        if let Some(more) = &r.rounds {
            runs(i, f, (r, more), was, now)?;
        } else if (old != new || r.holds == Holds::Count) && r.holds != Holds::WithCount && !may(i, &words(i, r, before, old)?, r, old, new)
        {
            return Err(reason("side", &f.file, WRONG));
        }
        old.copy_from_slice(new);
    }
    if right != now && !learned { Err(reason("side", &f.file, UNSEEN)) } else { Ok(()) }
}

/// The program wrote the page anew as a whole. Everything but the ranges is as it always is, and the totals are the ones that
/// the program keeps.
fn page(i: &Input, f: &BookFile, before: &View, after: &View) -> Result<(), Reason> {
    let (was, now) = (before.data(&f.file), after.data(&f.file));
    if blank(f, now) != f.frame {
        return Err(reason("side", &f.file, UNSEEN));
    }
    let same = blank(f, was) == f.frame;
    for r in &f.ranges {
        let (old, new) = (if same { &was[r.at..r.at + r.len] } else { &[] }, &now[r.at..r.at + r.len]);
        let right = match r.holds {
            Holds::Sum | Holds::Number => prints(f, r, after, new)?,
            _ => same && old == new && r.holds != Holds::Count || may(i, &words(i, r, before, old)?, r, old, new),
        };
        if !right {
            return Err(reason("side", &f.file, WRONG));
        }
    }
    Ok(())
}

const A_SALE: &str = "cannot say: the program writes this file with a sale at the desk, and nobody can read all of it";
const TWO_COUNTS: &str = "cannot say: this file counts the runs at more than one place, and they did not say the same before this job";
const WRONG: &str = "a part of this file holds something that this program does not write there";
const TWO_SUMS: &str = "cannot say: no real save has shown what the program prints for these totals";

/// The hash of the file with a space in each place of a range. None when it is too short.
fn blank(f: &BookFile, data: &[u8]) -> Option<String> {
    let mut data = data.to_vec();
    for r in &f.ranges {
        data.get_mut(r.at..r.at.checked_add(r.len)?)?.fill(b' ');
    }
    Some(text::raw_hex(&Sha256::digest(&data)))
}

/// The low byte comes first. The list allows four bytes at most.
fn number(d: &[u8]) -> u64 {
    d.iter().rev().fold(0, |n, b| n << 8 | u64::from(*b))
}

/// How often the register started or sold something, from the three places that say it.
fn starts(r: &Range, more: &Rounds, d: &[u8]) -> Result<u64, &'static str> {
    let at = |at: usize| d.get(at..at + r.len).map(number).ok_or(UNSEEN);
    let (small, whole, round) = (at(r.at)?, at(more.whole)?, *d.get(more.at).ok_or(UNSEEN)?);
    let all = small + u64::from(round) * (u64::from(more.last) + 1);
    if small > u64::from(more.last) || all % (u64::from(more.whole_last) + 1) != whole { Err(TWO_COUNTS) } else { Ok(all) }
}

/// An add and an edit make one step, and the undo takes it back. A number that stood still says that the program never ran on
/// this book. In a visit the program can start more than once, each sale counts too, and a visit can end without a start.
fn runs(i: &Input, f: &BookFile, (r, more): (&Range, &Rounds), was: &[u8], now: &[u8]) -> Result<(), Reason> {
    let bad = |why| reason("side", &f.file, why);
    let old = starts(r, more, was).map_err(bad)?;
    let new = starts(r, more, now).map_err(|why| bad(if why == TWO_COUNTS { WRONG } else { why }))?;
    let right = match i.job.kind() {
        JobKind::Undo => new + 1 == old,
        JobKind::Desk => new >= old,
        _ => old + 1 == new,
    };
    if right { Ok(()) } else { Err(bad(WRONG)) }
}

/// Whether the program prints these bytes for what it keeps in its totals.
fn prints(f: &BookFile, r: &Range, after: &View, new: &[u8]) -> Result<bool, Reason> {
    let mut all = r.of.iter().map(|p| after.data(&p.file).get(p.at..p.at.saturating_add(p.len)).map(number));
    let Some(first) = all.next() else { return Ok(false) };
    let Some(n) = first.filter(|_| all.all(|n| n == first)) else { return Err(reason("side", &f.file, TWO_SUMS)) };
    let text = if r.holds == Holds::Sum { format!("{}.{:02}", n / 100, n % 100) } else { n.to_string() };
    Ok(format!("{text:>width$}", width = r.len).as_bytes() == new)
}

/// Whether this job can have changed the old bytes into the new ones.
fn may(i: &Input, words: &[Line], r: &Range, old: &[u8], new: &[u8]) -> bool {
    match (r.holds, i.job.kind()) {
        (Holds::Any, _) => true,
        // The undo takes back the one step of its add. In a visit the program can start more than once, or not at all.
        (Holds::Count, JobKind::Undo) => number(new) + 1 == number(old),
        (Holds::Count, JobKind::Desk) => number(new) >= number(old),
        (Holds::Count, _) => number(old) + 1 == number(new),
        (Holds::Day, kind) => own::printed_day(i.machine_days.as_ref(), new, kind),
        (Holds::Words, _) => words.iter().any(|w| w.like(new)),
        // The caller asks `runs` and `prints`.
        (Holds::WithCount | Holds::Sum | Holds::Number, _) => false,
    }
}

/// What the program can write at one place.
struct Line {
    text: Vec<u8>,
    /// Where the name of the shop stands in it.
    name: std::ops::Range<usize>,
}

impl Line {
    /// A 9 of the list stands for any digit. A 9 in the name of the shop is a 9.
    fn like(&self, d: &[u8]) -> bool {
        let same = |(at, (w, b)): (usize, (&u8, &u8))| {
            if *w == b'9' && !self.name.contains(&at) { b.is_ascii_digit() } else { w == b }
        };
        self.text.len() == d.len() && self.text.iter().zip(d).enumerate().all(same)
    }
}

const NO_NAME: &str = "cannot say: the name of the shop is empty or begins with a space, and the program keeps no such name";
const TWO_NAMES: &str = "cannot say: the book had two names of the shop before this job";

/// All that the program can write here. The name of the shop comes from the book before the job, where no job may change it, and
/// it has to be the one that stood here, if one stood here. Of a name that is longer than its place the program writes the end
/// (docs/spikes/eac.md).
fn words(i: &Input, r: &Range, before: &View, old: &[u8]) -> Result<Vec<Line>, Reason> {
    let as_they_are = || r.words.iter().map(|w| Line { text: w.as_bytes().to_vec(), name: 0..0 }).collect();
    let Some(n) = &r.name else { return Ok(as_they_are()) };
    let no = |why| Err(reason("side", &n.file, why));
    let name = before.data(&n.file).get(n.at..n.at.saturating_add(n.len)).unwrap_or_default().trim_ascii_end();
    if name.is_empty() || name[0] == b' ' || name.iter().any(|b| *b < b' ') {
        return no(NO_NAME);
    }
    let mut all = Vec::new();
    for w in &r.words {
        let mut w = w.as_bytes().to_vec();
        let Some(from) = w.iter().position(|b| *b == b'~') else {
            all.push(Line { text: w, name: 0..0 });
            continue;
        };
        let to = from + w[from..].iter().take_while(|b| **b == b'~').count();
        let name = &name[name.len().saturating_sub(to - from)..];
        let space = to - from - name.len();
        let other = old.len() == w.len() && old[..from] == w[..from] && old[to..] == w[to..];
        w[from..from + space].fill(b' ');
        w[from + space..to].copy_from_slice(name);
        // An undo puts back what stood here before the add, and the shop may have got another name after it.
        if other && old != w && i.job.kind() != JobKind::Undo {
            return no(TWO_NAMES);
        }
        all.push(Line { text: w, name: from..to });
    }
    Ok(all)
}

pub fn one_byte_only(d: &[u8]) -> bool {
    d.windows(2).all(|pair| pair[0] == pair[1])
}
