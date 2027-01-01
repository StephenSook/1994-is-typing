//! When may a form be published? Only this function says so.

use super::proof::Fate;
use super::saved::State;
use contract::Vals;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const RECORDS: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Part {
    /// A record made while the map could still change.
    Test,
    /// A record on purpose wrong.
    Bad,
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
    /// What became of the wrong value.
    pub fate: Option<Fate>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub published: bool,
    /// Why not. Empty when it is published.
    pub why: Vec<String>,
    pub test: (usize, usize),
    pub bad: (usize, usize),
    pub unseen: (usize, usize),
    /// What became of the wrong value. An unfinished row in the copy is no clean refusal, and the page says so.
    pub fate: Option<Fate>,
}

/// `earlier`: the values of every try before the last five, of any kind, by the boxes of the map.
pub fn publish(tries: &[Try], earlier: &[Vals]) -> Verdict {
    let part = |p: Part| tries.iter().filter(move |t| t.part == p);
    let good = |t: &&Try| t.state != State::NotSaved && t.opened_again && !t.values.is_empty();
    let count = |p: Part| {
        let different: BTreeSet<&Vals> = part(p).filter(good).map(|t| &t.values).collect();
        (different.len(), part(p).count())
    };
    let no = |t: &&Try| t.state == State::NotSaved && matches!(t.fate, Some(Fate::Refused | Fate::Unfinished));
    let (test, unseen) = (count(Part::Test), count(Part::Unseen));
    let bad = (part(Part::Bad).filter(no).count(), part(Part::Bad).count());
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
    need(bad.0 >= 1 && bad.0 == bad.1, format!("{} of {} bad records were kept out", bad.0, bad.1.max(1)));
    need(
        unseen.0 >= RECORDS && unseen.0 == unseen.1,
        format!("{} of {} new records it never saw were found and seen again", unseen.0, unseen.1.max(RECORDS)),
    );
    let same = |u: &Vals, e: &Vals| u.iter().all(|(k, v)| e.get(k).map_or("", String::as_str) == v);
    let tested = || part(Part::Test).chain(part(Part::Bad)).map(|t| &t.values);
    let repeated = part(Part::Unseen).any(|u| earlier.iter().chain(tested()).any(|e| same(&u.values, e)));
    need(!repeated, "a record of the last test was typed before".into());
    need(!earlier.is_empty(), "nobody said what was typed before the last test".into());
    let maps: BTreeSet<&str> = tries.iter().map(|t| t.map.as_str()).collect();
    need(maps.len() <= 1, "the map changed between the tests".into());
    Verdict { published: why.is_empty(), why, test, bad, unseen, fate: part(Part::Bad).next().and_then(|t| t.fate) }
}
