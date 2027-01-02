//! When may a form be published? Only this function says so.

use super::saved::State;
use contract::Vals;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const RECORDS: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Part {
    /// A record made while the map could still change.
    Test,
    /// A record made after the map was frozen, never seen by the learner before.
    Unseen,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Try {
    pub part: Part,
    /// What was typed, so that five times the same record is one record.
    pub values: Vals,
    /// The hash of the map it ran with.
    pub map: String,
    pub state: State,
    /// The old program showed it after a new start.
    pub opened_again: bool,
    /// A value that names it was typed to find it.
    pub looked_up: bool,
    /// One more record was saved before it was looked up.
    pub older: bool,
    /// What only the program can have shown then, as `proof` says it.
    pub read_back: Vals,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub published: bool,
    /// Why not. Empty when it is published.
    pub why: Vec<String>,
    pub test: (usize, usize),
    pub unseen: (usize, usize),
}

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

/// `earlier`: the values of every try before the last five, of any kind, by the boxes of the map.
pub fn publish(tries: &[Try], earlier: &[Vals]) -> Verdict {
    let part = |p: Part| tries.iter().filter(move |t| t.part == p);
    let good = |t: &&Try| t.state != State::NotSaved && t.opened_again && t.looked_up && !t.read_back.is_empty() && !t.values.is_empty();
    let count = |p: Part| {
        let different: BTreeSet<&Vals> = part(p).filter(good).map(|t| &t.values).collect();
        (different.len(), part(p).count())
    };
    let (test, unseen) = (count(Part::Test), count(Part::Unseen));
    let mut why = Vec::new();
    let mut need = |ok: bool, text: String| {
        if !ok {
            why.push(text);
        }
    };
    need(
        test.0 >= RECORDS && test.0 == test.1,
        format!("{} of {} test records were found in the file and seen again on the screen", test.0, test.1.max(RECORDS)),
    );
    need(
        unseen.0 >= RECORDS && unseen.0 == unseen.1,
        format!("{} of {} new records it never saw were found and seen again", unseen.0, unseen.1.max(RECORDS)),
    );
    need(tries.iter().any(|t| good(&t) && t.older), "no record was found again after another one was saved behind it".into());
    // A program that shows the same words every time shows no record. The records before may differ: only these five count.
    let back: BTreeSet<(&String, &String)> = part(Part::Unseen).filter(good).flat_map(|t| &t.read_back).collect();
    let two = back.iter().zip(back.iter().skip(1)).any(|(a, b)| a.0 == b.0);
    need(two, "no value that the program showed again by itself was different in two of the new records".into());
    let same = |u: &Vals, e: &Vals| u.iter().all(|(k, v)| e.get(k).map_or("", String::as_str) == v);
    let tested = || part(Part::Test).map(|t| &t.values);
    let repeated = part(Part::Unseen).any(|u| earlier.iter().chain(tested()).any(|e| same(&u.values, e)));
    need(!repeated, "a record of the last test was typed before".into());
    need(!earlier.is_empty(), "nobody said what was typed before the last test".into());
    let maps: BTreeSet<&str> = tries.iter().map(|t| t.map.as_str()).collect();
    need(maps.len() <= 1, "the map changed between the tests".into());
    Verdict { published: why.is_empty(), why, test, unseen }
}
