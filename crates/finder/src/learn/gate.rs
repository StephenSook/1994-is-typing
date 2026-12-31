//! When may a form be published? Only this function says so.

use serde::{Deserialize, Serialize};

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
    /// A hash of the values, so that five times the same record is one record.
    pub values: String,
    /// The hash of the map it ran with.
    pub map: String,
    /// The checker found one new living record with every value right.
    pub checked: bool,
    /// The old program showed it after a new start.
    pub reopened: bool,
    /// For a bad record: `refusal` found a real no.
    pub refused: bool,
}

/// What happened to the one wrong value of a bad record.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Bad {
    /// Letters that went to its own box, on a screen that the gate had proven.
    pub sent: usize,
    /// Letters that the box showed.
    pub took: usize,
    pub of: usize,
    /// The run ended before its last key.
    pub stopped: Option<Stopped>,
    /// New living rows in the file.
    pub rows: usize,
    /// Nobody could read the file, so `rows` says nothing.
    pub unread: bool,
    /// The one new row holds something else in the column of this box.
    pub wrong: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Stopped {
    /// It ended in the box with the wrong value.
    pub here: bool,
    /// Because of what the box showed, or because the program stayed in it. Not a lost emulator, a slow screen, a danger or a question.
    pub by_box: bool,
}

/// Who said no to the wrong value, and how. Err: nobody did, and why this run proves nothing.
/// A run in which the value never came to its box is no refusal, and a run that broke is none.
pub fn refusal(bad: &Bad) -> Result<String, String> {
    let no = |why: &str| Err(why.to_owned());
    if bad.sent == 0 || bad.of == 0 {
        return no("the wrong value was never typed into its box");
    }
    match &bad.stopped {
        Some(s) if !s.here => no("the run stopped somewhere else, so nobody said no to the wrong value"),
        Some(s) if !s.by_box => no("the run stopped in the box for another reason than the wrong value"),
        Some(_) if bad.took < bad.of => Ok(format!("its box did not take letter {} of {}", bad.took + 1, bad.of)),
        Some(_) => Ok("all of it was typed, and the box did not keep it or did not let us go on".into()),
        None if bad.took < bad.of => no("only a part of the wrong value was typed"),
        None if bad.unread => no("all of it was typed, and then nobody could read the file"),
        None if bad.rows == 0 => Ok("all of it was typed, and at the end the file had no new living record".into()),
        None if bad.rows == 1 && bad.wrong => Ok("all of it was typed, and our check found something else in the file".into()),
        None => no("the wrong value was typed, and nobody said no to it"),
    }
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
}

pub fn publish(tries: &[Try]) -> Verdict {
    let part = |p: Part| tries.iter().filter(move |t| t.part == p);
    let good = |t: &&Try| t.checked && t.reopened && !t.values.is_empty();
    let count = |p: Part| {
        let mut seen: Vec<&str> = part(p).filter(good).map(|t| t.values.as_str()).collect();
        seen.sort_unstable();
        seen.dedup();
        (seen.len(), part(p).count())
    };
    let (test, unseen) = (count(Part::Test), count(Part::Unseen));
    let bad = (part(Part::Bad).filter(|t| t.refused && !t.checked).count(), part(Part::Bad).count());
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
    need(bad.0 >= 1 && bad.0 == bad.1, format!("{} of {} bad records were refused or flagged", bad.0, bad.1.max(1)));
    need(
        unseen.0 >= RECORDS && unseen.0 == unseen.1,
        format!("{} of {} new records it never saw were found and seen again", unseen.0, unseen.1.max(RECORDS)),
    );
    let repeated = part(Part::Unseen).any(|u| part(Part::Test).chain(part(Part::Bad)).any(|t| t.values == u.values));
    need(!repeated, "a record of the last test was seen before".into());
    let maps: std::collections::BTreeSet<&str> = tries.iter().map(|t| t.map.as_str()).collect();
    need(maps.len() <= 1, "the map changed between the tests".into());
    Verdict { published: why.is_empty(), why, test, bad, unseen }
}
