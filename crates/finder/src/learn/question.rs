//! When the learner is stuck it asks a person ONE question: the one whose answer settles the most.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Open {
    /// What it is about: a box, the save key, the way to open a record, the letter table.
    pub about: String,
    pub question: String,
    /// Possible answers. Empty means: free text.
    pub answers: Vec<String>,
    /// The open points that go away with the answer: boxes, records, letters.
    pub settles: Vec<String>,
}

/// The question that settles the most. The first one wins a tie, so the same run asks the same thing.
/// A question with one possible answer is no question, and one that settles nothing is noise.
pub fn best(open: &[Open]) -> Option<&Open> {
    let mut best: Option<&Open> = None;
    for one in open.iter().filter(|o| !o.settles.is_empty() && o.answers.len() != 1) {
        if best.is_none_or(|b| one.settles.len() > b.settles.len()) {
            best = Some(one);
        }
    }
    best
}
