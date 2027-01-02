//! Did a copy that only looks change a file?

use std::collections::BTreeMap;

/// The files of a copy that only looks, when they are not as they were. They may change only into exactly the bytes that an empty visit to
/// the form on the same files showed, and all into those of one moment. `visits`: all files at each of these moments. A file that is gone is
/// always a change.
/// The files stand here by the hash of their bytes.
pub fn strayed(first: &Hashes, now: &Hashes, visits: &[Hashes]) -> Vec<String> {
    let changed = |to: &Hashes| -> Vec<String> {
        let other = now.iter().filter(|(name, sha)| ![first.get(*name), to.get(*name)].contains(&Some(sha))).map(|(name, _)| name);
        first.keys().filter(|name| !now.contains_key(*name)).chain(other).cloned().collect()
    };
    visits.iter().map(changed).min_by_key(Vec::len).unwrap_or_else(|| changed(first))
}

pub type Hashes = BTreeMap<String, String>;
