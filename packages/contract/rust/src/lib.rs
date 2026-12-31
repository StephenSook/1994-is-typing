//! The contract between the phone, the desk, the database, the machine and the apps.
//!
//! The TypeScript side is `../../src/index.ts`. Both sides read the example files in
//! `../../recorded`, so they cannot drift apart without a red test.

mod events;
mod forms;
mod jobs;
mod readers;

pub use events::*;
pub use forms::*;
pub use jobs::*;
pub use readers::*;

use serde::de::DeserializeOwned;
use std::collections::BTreeMap;

/// Goes up with every change that an open page or an installed app cannot read.
pub const CONTRACT_VERSION: u32 = 1;

/// Values by field key. An empty box is "" and is never left out. Nothing here is trimmed or changed on the way.
pub type Vals = BTreeMap<String, String>;

pub(crate) fn vals_fit(v: &Vals) -> bool {
    v.len() <= 64 && v.iter().all(|(k, x)| !k.is_empty() && k.chars().count() <= 80 && x.chars().count() <= 2000)
}

/// Rules that the shape of a type cannot hold. An empty list means the value is good.
pub trait Checked {
    fn problems(&self) -> Vec<String> {
        Vec::new()
    }
}

/// Read a value and check its rules. Use this at every edge, never plain `serde_json::from_str`.
pub fn read<T: DeserializeOwned + Checked>(json: &str) -> Result<T, String> {
    let value: T = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let problems = value.problems();
    if problems.is_empty() { Ok(value) } else { Err(problems.join("; ")) }
}

pub(crate) fn is_sha(s: &str) -> bool {
    s.len() == 64 && is_hex(s)
}

pub(crate) fn is_hex(s: &str) -> bool {
    s.len().is_multiple_of(2) && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

pub(crate) fn is_uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            _ => b.is_ascii_hexdigit(),
        })
}

pub(crate) struct Rules(Vec<String>);

impl Rules {
    pub(crate) fn new() -> Self {
        Self(Vec::new())
    }
    pub(crate) fn need(&mut self, ok: bool, why: &str) -> &mut Self {
        if !ok {
            self.0.push(why.to_owned());
        }
        self
    }
    pub(crate) fn also(&mut self, more: Vec<String>) -> &mut Self {
        self.0.extend(more);
        self
    }
    pub(crate) fn sha(&mut self, s: &str) -> &mut Self {
        self.need(is_sha(s), "expected a sha-256 in lower-case hex")
    }
    pub(crate) fn uuid(&mut self, s: &str) -> &mut Self {
        self.need(is_uuid(s), "expected a job, shop or device number")
    }
    pub(crate) fn done(&mut self) -> Vec<String> {
        std::mem::take(&mut self.0)
    }
}
