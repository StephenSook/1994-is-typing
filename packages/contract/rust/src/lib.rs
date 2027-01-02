//! The contract between the phone, the desk, the database, the machine and the apps.
//!
//! The TypeScript side is `../../src/index.ts`. Both sides read the example files in
//! `../../recorded`, so they cannot drift apart without a red test.

mod events;
mod forms;
mod gate;
mod jobs;
mod readers;

pub use events::*;
pub use forms::*;
pub use gate::*;
pub use jobs::*;
pub use readers::*;

use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use std::collections::BTreeMap;

/// Goes up with every change that an open page or an installed app cannot read. Nothing was released with 1 yet, so it is still 1.
pub const CONTRACT_VERSION: u32 = 1;

/// Values by field key. An empty box is "" and is never left out. Nothing here is trimmed or changed on the way.
pub type Vals = BTreeMap<String, String>;

pub(crate) fn vals_fit(v: &Vals) -> bool {
    named_fit(v) && v.keys().all(|k| is_field_key(k))
}

/// The same by the columns of a file, or by any other name.
pub(crate) fn named_fit(v: &Vals) -> bool {
    v.len() <= 64 && v.iter().all(|(k, x)| is_name(k) && x.chars().count() <= 2000)
}

/// The name of a column or of a file, as the key of a map. JavaScript loses a key that is called `__proto__`, so nobody may use it.
pub(crate) fn is_name(s: &str) -> bool {
    is_id(s) && s != "__proto__"
}

pub(crate) fn hexes_fit(v: &Vals) -> bool {
    v.iter().all(|(k, hex)| is_name(k) && is_hex(hex))
}

/// An address that begins with one of these, then a letter or a digit, then plain signs without a space.
pub(crate) fn is_address(s: &str, ways: &[&str]) -> bool {
    ways.iter()
        .filter_map(|way| s.strip_prefix(way))
        .any(|rest| rest.starts_with(|c: char| c.is_ascii_alphanumeric()) && rest.bytes().all(|b| b.is_ascii_graphic()))
}

/// Rules that the shape of a type cannot hold. An empty list means the value is good.
pub trait Checked {
    fn problems(&self) -> Vec<String> {
        Vec::new()
    }
}

/// Every side can hold this one. A number beyond it is refused, also as a counter, a version or a revision.
const MOST: u64 = 2_147_483_647;

/// The largest message, in bytes of UTF-8.
const MOST_BYTES: usize = 1_048_576;

fn countable(v: &Value) -> bool {
    match v {
        Value::Number(n) => n.as_i64().is_some_and(|n| n.unsigned_abs() <= MOST),
        Value::Array(all) => all.iter().all(countable),
        Value::Object(all) => all.values().all(countable),
        Value::Null | Value::Bool(_) | Value::String(_) => true,
    }
}

/// Read a value and check its rules. Use this at every edge, never plain `serde_json::from_str`.
/// Whatever does not come back out of the type is refused: a key that nobody knows, or a null where the key has to be left out.
pub fn read<T: DeserializeOwned + Serialize + Checked>(json: &str) -> Result<T, String> {
    if json.len() > MOST_BYTES {
        return Err("the message is too large".to_owned());
    }
    read_value(&serde_json::from_str(json).map_err(|e| e.to_string())?)
}

/// The same for JSON that was read already.
pub fn read_value<T: DeserializeOwned + Serialize + Checked>(given: &Value) -> Result<T, String> {
    let value = checked::<T>(given)?;
    if serde_json::to_value(&value).map_err(|e| e.to_string())? != *given {
        return Err(NOT_HERE.to_owned());
    }
    Ok(value)
}

/// The same for a type that refuses an unknown key by itself. The only key that may be `null` in one is the century of a date.
pub fn read_plain<T: DeserializeOwned + Checked>(given: &Value) -> Result<T, String> {
    if has_null(given) {
        return Err(NOT_HERE.to_owned());
    }
    checked(given)
}

const NOT_HERE: &str = "a key or a null that does not belong here";

fn has_null(v: &Value) -> bool {
    match v {
        Value::Array(all) => all.iter().any(has_null),
        Value::Object(all) => all.iter().any(|(key, v)| key != "century" && has_null(v)),
        _ => v.is_null(),
    }
}

fn checked<T: DeserializeOwned + Checked>(given: &Value) -> Result<T, String> {
    if !countable(given) {
        return Err("a number that is not whole or too large".to_owned());
    }
    let value = T::deserialize(given).map_err(|e| e.to_string())?;
    let problems = value.problems();
    if problems.is_empty() { Ok(value) } else { Err(problems.join("; ")) }
}

pub(crate) fn is_sha(s: &str) -> bool {
    s.len() == 64 && is_hex(s)
}

/// The name of a file or of a folder as DOS writes it, in capitals. One name only, never a path, and no device of DOS, also not with an ending.
pub(crate) fn is_dos_name(s: &str) -> bool {
    let part = |s: &str, most: usize| {
        (1..=most).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b"_$~!#%&@^{}()'-".contains(&b))
    };
    let (name, end) = s.split_once('.').map_or((s, None), |(name, end)| (name, Some(end)));
    let numbered = |n: &str| matches!(n.as_bytes(), [b'1'..=b'9']);
    let device = matches!(name, "CON" | "PRN" | "AUX" | "NUL" | "CLOCK$")
        || ["COM", "LPT"].iter().any(|d| name.strip_prefix(d).is_some_and(numbered));
    part(name, 8) && end.is_none_or(|e| part(e, 3)) && !device
}

pub(crate) fn is_hex(s: &str) -> bool {
    s.len().is_multiple_of(2) && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Lower case, with a version from 1 to 8 and the usual variant. The same pattern as on every other side.
pub(crate) fn is_uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, b)| match i {
            8 | 13 | 18 | 23 => b == b'-',
            14 => (b'1'..=b'8').contains(&b),
            19 => matches!(b, b'8' | b'9' | b'a' | b'b'),
            _ => b.is_ascii_digit() || (b'a'..=b'f').contains(&b),
        })
}

/// 1 to 80 letters. One letter is one Unicode code point.
pub(crate) fn is_id(s: &str) -> bool {
    (1..=80).contains(&s.chars().count())
}

/// The key of a field: `[a-z][A-Za-z0-9_]*`, at most 80 letters. Plain letters, so that every language finds the same two keys equal.
/// A column of a file is no such key.
pub(crate) fn is_field_key(s: &str) -> bool {
    s.len() <= 80 && s.starts_with(|c: char| c.is_ascii_lowercase()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

/// "2027-01-08T20:15:00Z", with at most 9 decimals of a second: a day and a time that exist, always in UTC.
pub(crate) fn is_moment(s: &str) -> bool {
    let Some((whole, part)) = s.strip_suffix('Z').and_then(|s| s.split_at_checked(19)) else { return false };
    let shaped = whole.bytes().enumerate().all(|(i, b)| match i {
        4 | 7 => b == b'-',
        10 => b == b'T',
        13 | 16 => b == b':',
        _ => b.is_ascii_digit(),
    });
    let decimals = part.strip_prefix('.').is_some_and(|d| (1..=9).contains(&d.len()) && d.bytes().all(|b| b.is_ascii_digit()));
    if !shaped || !(part.is_empty() || decimals) {
        return false;
    }
    let number = |from: usize, to: usize| whole[from..to].parse::<u32>().unwrap_or(99);
    let (year, month, day) = (number(0, 4), number(5, 7), number(8, 10));
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let last = match month {
        2 => 28 + u32::from(leap),
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => 0,
    };
    (1..=last).contains(&day) && number(11, 13) < 24 && number(14, 16) < 60 && number(17, 19) < 60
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
    pub(crate) fn id(&mut self, s: &str) -> &mut Self {
        self.need(is_id(s), "a name of 1 to 80 letters")
    }
    pub(crate) fn field_key(&mut self, s: &str) -> &mut Self {
        self.need(is_field_key(s), "a key of a field")
    }
    pub(crate) fn moment(&mut self, s: &str) -> &mut Self {
        self.need(is_moment(s), "expected a moment in UTC")
    }
    pub(crate) fn reason(&mut self, s: Option<&String>) -> &mut Self {
        self.need(s.is_none_or(|s| s.chars().count() <= 200), "a reason has 200 letters at most")
    }
    pub(crate) fn sha(&mut self, s: &str) -> &mut Self {
        self.need(is_sha(s), "expected a sha-256 in lower-case hex")
    }
    pub(crate) fn uuid(&mut self, s: &str) -> &mut Self {
        self.need(is_uuid(s), "expected a lower-case uuid")
    }
    pub(crate) fn done(&mut self) -> Vec<String> {
        std::mem::take(&mut self.0)
    }
}
