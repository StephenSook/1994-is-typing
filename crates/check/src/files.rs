//! The files whose content nobody reads. All that can be seen is which bytes of them changed.
use crate::{BookFile, Grew, Input, Reason, Role, View, reason};
use contract::JobKind;

fn unread(f: &BookFile) -> bool {
    matches!(f.role, Role::Counter | Role::Words | Role::Kept)
}

/// How much longer an add made each of these files.
pub fn grew(list: &[BookFile], before: &View, after: &View) -> Grew {
    let more = |f: &BookFile| after.data(&f.file).len().checked_sub(before.data(&f.file).len());
    let longer = list.iter().filter(|f| unread(f)).filter_map(|f| Some((f.file.clone(), u32::try_from(more(f)?).ok()?)));
    longer.filter(|(_, more)| *more > 0).collect()
}

/// The files that a visit at the desk changed and that nobody has read.
pub fn changed(list: &[BookFile], before: &View, after: &View) -> Vec<String> {
    let blind = list.iter().filter(|f| unread(f) || f.role == Role::Index && f.why.is_some());
    blind.filter(|f| before.data(&f.file) != after.data(&f.file)).map(|f| f.file.clone()).collect()
}

/// What a job from the phone may do to them. The map was asked before: it lists every file that may change at all.
/// `published` is the book as the undone add left it.
pub fn check(i: &Input, list: &[BookFile], before: &View, after: &View, published: Option<&View>) -> Result<(), Reason> {
    for f in list.iter().filter(|f| unread(f)) {
        let (was, now) = (before.data(&f.file), after.data(&f.file));
        let bad = |why| Err(reason("side", &f.file, why));
        // What an add put at the end of a file goes away with it. Totals of one length, and words, are written over each time.
        if i.job.kind() == JobKind::Undo && f.role == Role::Counter && f.size.is_none() {
            taken_back(i, &f.file, was, now, published)?;
        } else if was != now && f.role == Role::Kept {
            return bad("nothing that is typed from the phone may change this file");
        } else if now.len() < was.len() && i.job.kind() != JobKind::Undo {
            return bad("a file got shorter");
        }
    }
    Ok(())
}

pub const AT_THE_SHOP: &str = "a later job changed this file, so only the program at the shop can take the record out";

/// The file begins as the add left it, and now it has lost the bytes that the add brought, and no others. What later jobs put
/// behind them is still there. A file that the add did not make longer stays as it is.
fn taken_back(i: &Input, file: &str, was: &[u8], now: &[u8], published: Option<&View>) -> Result<(), Reason> {
    let brought = i.undoes.as_ref().and_then(|u| u.grew.get(file)).map_or(0, |more| *more as usize);
    let then = published.map_or(&[][..], |p| p.data(file));
    let right = match (then.len().checked_sub(brought), was.strip_prefix(then)) {
        _ if brought == 0 => was.to_vec(),
        (Some(left), Some(later)) => [&then[..left], later].concat(),
        _ => return Err(reason("undo", file, AT_THE_SHOP)),
    };
    if now != right {
        return Err(reason("side", file, "the undo takes out what the add put at the end of this file, and nothing else"));
    }
    Ok(())
}

pub fn one_byte_only(d: &[u8]) -> bool {
    d.windows(2).all(|pair| pair[0] == pair[1])
}
