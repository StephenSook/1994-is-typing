//! The files whose content nobody reads as a whole. The list of files names the few bytes that the real saves changed in them.
//! Every other byte stays as it is, or nobody can say that the job is right.
use crate::{BookFile, Input, Reason, Role, View, list::Holds, list::Range, own, reason};
use contract::JobKind;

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
        let learned = !real && f.role != Role::Kept && f.ranges.is_empty() && now.len() >= was.len();
        // The old file with the new bytes in the ranges has to be the new file.
        let mut right = was.to_vec();
        for r in &f.ranges {
            let span = r.at..r.at.saturating_add(r.len);
            let (Some(old), Some(new)) = (right.get_mut(span.clone()), now.get(span)) else {
                return Err(reason("side", &f.file, UNSEEN));
            };
            if old != new && !may(i, r, old, new) {
                return Err(reason("side", &f.file, "a part of this file holds something that this program does not write there"));
            }
            old.copy_from_slice(new);
        }
        if right != now && !learned {
            return Err(reason("side", &f.file, UNSEEN));
        }
    }
    Ok(())
}

/// Whether this job can have changed the old bytes into the new ones.
fn may(i: &Input, r: &Range, old: &[u8], new: &[u8]) -> bool {
    match (r.holds, i.job.kind()) {
        (Holds::Any, _) => true,
        // The undo takes back the one step of its add. In a visit the program can start more than once.
        (Holds::Count, JobKind::Undo) => new[0].checked_add(1) == Some(old[0]),
        (Holds::Count, JobKind::Desk) => new[0] > old[0],
        (Holds::Count, _) => old[0].checked_add(1) == Some(new[0]),
        (Holds::Day, kind) => own::printed_day(i.machine_days.as_ref(), new, kind),
        (Holds::Words, _) => r
            .words
            .iter()
            .any(|w| w.len() == new.len() && w.bytes().zip(new).all(|(w, b)| if w == b'9' { b.is_ascii_digit() } else { w == *b })),
    }
}

pub fn one_byte_only(d: &[u8]) -> bool {
    d.windows(2).all(|pair| pair[0] == pair[1])
}
