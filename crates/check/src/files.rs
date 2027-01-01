//! The files that are no described table: indexes, counters, texts of memo fields, and tables that nobody described.
//! Most of them nobody can read. What can be seen is whether they are there, how long they are, and whether they were erased.
use crate::{Grew, Input, Reason, reason};
use book::{cdx, ntx};
use contract::{BookSource, JobKind, SideKind};

/// How much longer each of these files got.
pub fn grew(before: &BookSource, after: &BookSource) -> Grew {
    let others = before.files.iter().filter(|(name, _)| before.tables.iter().all(|t| t.file != **name));
    let longer = others.filter_map(|(name, was)| Some((name, after.files.get(name)?.len().checked_sub(was.len())?)));
    longer.filter(|(_, more)| *more > 0).filter_map(|(name, more)| Some((name.clone(), u32::try_from(more).ok()?))).collect()
}

/// An old program adds to these files when it saves. So one that is gone, shorter or erased was damaged, and the next search
/// would miss a customer.
pub fn check(i: &Input, before: &BookSource, after: &BookSource) -> Result<(), Reason> {
    let kind = i.job.kind();
    let typed = matches!(kind, JobKind::Add | JobKind::Edit);
    for (name, was) in &before.files {
        let bad = |why| Err(reason("side", name, why));
        let Some(now) = after.files.get(name) else {
            // At the desk or from outside an index or a file of no use to us may be gone. The program makes it again.
            let needed = i.map.side_changes.iter().any(|r| r.file == *name && r.kind != SideKind::Index);
            if typed || kind == JobKind::Undo || needed {
                return bad("a file is gone");
            }
            continue;
        };
        if one_byte_only(now) && !one_byte_only(was) {
            return bad("a file was erased");
        }
        let shorter = was.len().saturating_sub(now.len());
        if shorter > 0 && (typed || kind == JobKind::Undo && !takes_back(i, before, name, now, shorter)) {
            return bad("a file got shorter");
        }
    }
    Ok(())
}

/// An undo makes the book again without one record. Files that we can read were compared by what stands in them.
/// Any other one may lose as much as the add brought.
fn takes_back(i: &Input, before: &BookSource, name: &str, now: &[u8], shorter: usize) -> bool {
    let grew = i.undoes.as_ref().and_then(|u| u.grew.get(name)).is_some_and(|more| shorter <= *more as usize);
    let memo = i.map.side_changes.iter().any(|r| r.file == *name && r.kind == SideKind::Memo);
    let table = before.tables.iter().any(|t| t.file == *name) || name.ends_with(".DBF");
    grew || memo || table || ntx::read(now).is_some() || cdx::read(now, |_| false).is_some()
}

pub fn one_byte_only(d: &[u8]) -> bool {
    d.windows(2).all(|pair| pair[0] == pair[1])
}
