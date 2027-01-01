//! The rule that makes a key out of a row, in the words of the program: `str(catnr)+UPPER(name)`.
use crate::values;
use contract::{Column, Row, Table};

enum Form {
    /// The column alone. In a Clipper index a number then has zeros in front.
    Plain,
    /// A number in FoxPro: eight bytes, made so that the order of the bytes is the order of the numbers.
    Double,
    /// `STR()`, with the width of the result.
    Str(usize),
    Upper,
    /// `EAC()`, a function of Camera 3 itself.
    Eac,
}

struct Part<'a> {
    column: &'a Column,
    form: Form,
}

pub struct Key<'a> {
    parts: Vec<Part<'a>>,
}

impl<'a> Key<'a> {
    /// None for a rule with anything in it that we do not know.
    pub fn parse(expression: &str, len: usize, foxpro: bool, table: &'a Table) -> Option<Self> {
        let parts = expression.split('+').map(|term| Part::parse(term, foxpro, table)).collect::<Option<Vec<_>>>()?;
        // Only texts can be joined. A number or a date can stand alone.
        let joins = parts.len() == 1 || parts.iter().all(|p| p.column.kind == "C" || matches!(p.form, Form::Str(_)));
        (joins && parts.iter().map(Part::width).sum::<usize>() == len).then_some(Self { parts })
    }

    /// Every column that the key is made of.
    pub fn columns(&self) -> impl Iterator<Item = &str> {
        self.parts.iter().map(|p| p.column.name.as_str())
    }

    /// The key of a row. None when nobody has seen what the program makes of one of its bytes.
    pub fn of(&self, row: &Row) -> Option<Vec<u8>> {
        Some(self.parts.iter().map(|p| p.of(row)).collect::<Option<Vec<_>>>()?.concat())
    }
}

impl<'a> Part<'a> {
    fn parse(term: &str, foxpro: bool, table: &'a Table) -> Option<Self> {
        let term = term.trim().to_ascii_uppercase();
        let call = term.strip_suffix(')').and_then(|t| t.split_once('(')).map(|(name, inside)| (name.trim(), inside));
        let Some((function, inside)) = call else {
            let column = find(&term, table)?;
            let form = match (column.kind.as_str(), foxpro) {
                ("C", _) | ("N" | "F" | "D", false) => Form::Plain,
                ("N" | "F", true) if column.places == 0 => Form::Double,
                _ => return None,
            };
            return Some(Self { column, form });
        };
        let mut words = inside.split(',').map(str::trim);
        let column = find(words.next()?, table)?;
        let numbers = words.map(|w| w.parse::<usize>().ok()).collect::<Option<Vec<_>>>()?;
        let form = match (function, column.kind.as_str()) {
            ("STR", "N" | "F") => {
                let (width, places) = match numbers[..] {
                    [] => (column.len as usize, usize::from(column.places)),
                    [width] => (width, 0),
                    [width, places] => (width, places),
                    _ => return None,
                };
                if places != usize::from(column.places) || width > 256 {
                    return None;
                }
                Form::Str(width)
            }
            ("UPPER", "C") if numbers.is_empty() => Form::Upper,
            ("EAC", "C") if numbers.is_empty() => Form::Eac,
            _ => return None,
        };
        Some(Self { column, form })
    }

    fn width(&self) -> usize {
        match self.form {
            Form::Str(width) => width,
            Form::Double => 8,
            _ => self.column.len as usize,
        }
    }

    fn of(&self, row: &Row) -> Option<Vec<u8>> {
        let hex = row.bytes.get(&self.column.name).map_or("", String::as_str);
        let stored = (0..hex.len() / 2).map(|i| u8::from_str_radix(hex.get(2 * i..2 * i + 2)?, 16).ok()).collect::<Option<Vec<u8>>>()?;
        let digits = stored.trim_ascii();
        let number = std::str::from_utf8(digits).ok().filter(|s| values::plain_number(s, self.column.places));
        let right = |width: usize, fill: u8| {
            let front = width.checked_sub(digits.len())?;
            Some(std::iter::repeat_n(fill, front).chain(digits.iter().copied()).collect())
        };
        match self.form {
            // A letter with an accent keeps it in some programs and loses it in others. No program of ours has shown us which.
            Form::Upper => stored.is_ascii().then(|| stored.to_ascii_uppercase()),
            Form::Eac => stored.into_iter().map(eac).collect(),
            Form::Plain if matches!(self.column.kind.as_str(), "C" | "D") => Some(stored),
            Form::Str(width) => number.and_then(|_| right(width, b' ')),
            // Clipper writes a number below zero in a way of its own.
            Form::Plain => number.filter(|s| !s.starts_with('-')).and_then(|_| right(stored.len(), b'0')),
            // The value counts here and not how it is written, and a book from outside can hold ` +122`.
            Form::Double => std::str::from_utf8(digits).ok().and_then(whole).map(double),
        }
    }
}

/// What `EAC()` of Camera 3 makes of a letter with an accent: its byte in the name, the byte in the key, and the real save in
/// crates/check/tests/saves that shows it at the first place of a name. Small letters stay small. docs/spikes/eac.md has more.
const EAC: [(u8, u8, &str); 28] = [
    (0xa0, b'a', "camera3-eac-01"),
    (0x85, b'a', "camera3-eac-02"),
    (0x83, b'a', "camera3-eac-03"),
    (0x84, b'a', "camera3-eac-04"),
    (0x82, b'e', "camera3-eac-05"),
    (0x88, b'e', "camera3-eac-06"),
    (0xa1, b'i', "camera3-eac-07"),
    (0xa2, b'o', "camera3-eac-08"),
    (0x93, b'o', "camera3-eac-09"),
    (0x94, b'o', "camera3-eac-10"),
    (0xa3, b'u', "camera3-eac-11"),
    (0x81, b'u', "camera3-eac-12"),
    (0x87, b'c', "camera3-eac-13"),
    (0x86, b'A', "camera3-eac-14"),
    (0x91, b'A', "camera3-eac-15"),
    (0x8f, b'A', "camera3-eac-16"),
    (0x8e, b'A', "camera3-eac-17"),
    (0x90, b'E', "camera3-eac-18"),
    (0x89, b'E', "camera3-eac-19"),
    (0x8b, b'I', "camera3-eac-20"),
    (0x9f, b'O', "camera3-eac-21"),
    (0x8c, b'O', "camera3-eac-22"),
    (0x99, b'O', "camera3-eac-23"),
    (0x96, b'U', "camera3-eac-24"),
    (0x9a, b'U', "camera3-eac-25"),
    (0x80, b'C', "camera3-eac-26"),
    (0xa4, b'n', "camera3-eac-others"),
    (0xa5, b'N', "camera3-eac-others"),
];

/// The bytes that `EAC()` leaves as they are, each with the save that shows it.
const SAME_IN_EAC: [(&[u8], &str); 7] = [
    (b" ,ABCDEFGHIJKLMNOPQRSTUVWXYZ", "camera3-eac-plain, and the comma in camera3-eac-pair-1"),
    (b"\"", "camera3-eac-dead-3"),
    (b"\x8a\x8d\x95\x97\x92\x98\xa9\x9d\x9b\x9c\xa6\xa7\xa8\xab\xac\xad\xae\xaf", "camera3-eac-others"),
    (b"0123456789", "camera3-eac-sign-3"),
    (b"&()-./[]{}", "camera3-eac-sign-1"),
    (b"!#$%*+:;<=>?@\\_|", "camera3-eac-sign-5"),
    (b"'", "camera3-eac-sign-13"),
];

/// None for a byte that no real save has shown in a key, like `^`.
fn eac(b: u8) -> Option<u8> {
    let same = SAME_IN_EAC.iter().any(|(bytes, _)| bytes.contains(&b)).then_some(b);
    same.or_else(|| EAC.iter().find(|(from, ..)| *from == b).map(|(_, to, _)| *to))
}

fn whole(s: &str) -> Option<f64> {
    let digits = s.strip_prefix(['-', '+']).unwrap_or(s);
    (!digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse().ok()).flatten()
}

/// The first bit is turned over, and below zero all the others too.
fn double(n: f64) -> Vec<u8> {
    let bits = (n + 0.0).to_bits();
    (if n < 0.0 { !bits } else { bits ^ 1 << 63 }).to_be_bytes().to_vec()
}

/// `BAN->NCONTA` or `NCONTA`: a column of this table, with or without a short name of the table.
fn find<'a>(name: &str, table: &'a Table) -> Option<&'a Column> {
    let name = name.split_once("->").map_or(name, |(_, name)| name);
    table.columns.iter().find(|c| c.name.eq_ignore_ascii_case(name.trim()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    /// The name and the key of each real save, as docs/spikes/eac.md took them out of the files.
    fn saves() -> BTreeMap<String, (Vec<u8>, Option<Vec<u8>>)> {
        let list: serde_json::Value = serde_json::from_str(include_str!("../tests/saves/camera3-eac.json")).expect("list");
        let bytes = |v: &serde_json::Value| -> Option<Vec<u8>> {
            let hex = v.as_str()?;
            (0..hex.len() / 2).map(|i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).ok()).collect()
        };
        let all = list["saves"].as_object().expect("saves");
        all.iter().map(|(id, save)| (id.clone(), (bytes(&save["name"]).expect("name"), bytes(&save["key"])))).collect()
    }

    /// No byte stands in the table without a real save, and each save that is named shows its byte.
    #[test]
    fn every_byte_of_the_table_comes_from_a_real_save() {
        let saves = saves();
        assert_eq!(saves.len(), 59);
        let shows = |id: &str, from: u8, to: u8| {
            let (name, key) = &saves[id];
            name.iter().zip(key.as_ref().expect("a key")).any(|pair| pair == (&from, &to))
        };
        for (from, to, id) in EAC {
            assert!(shows(id, from, to), "{from:02x} {id}");
        }
        for (bytes, ids) in SAME_IN_EAC {
            for b in bytes {
                // The comma stands in another save than the letters.
                let id = if *b == b',' { "camera3-eac-pair-1" } else { ids.split(',').next().expect("id") };
                assert!(shows(id, *b, *b), "{b:02x} {id}");
            }
        }
        for (id, (name, key)) in &saves {
            let Some(key) = key else { continue };
            let made: Vec<u8> = name.iter().map(|b| eac(*b).expect("seen")).collect();
            assert_eq!(made.trim_ascii_end(), key.trim_ascii_end(), "{id}");
        }
        assert_eq!((0..=255).filter(|b| eac(*b).is_some()).count(), 28 + 28 + 1 + 18 + 37);
    }
}
