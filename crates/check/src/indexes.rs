//! The old program finds a record through its own index. A save that leaves the record out of it is lost work:
//! the row is in the file, and nobody at the counter can open it.
//!
//! We claim only what we can read. A Clipper index (NTX) says in its header what its keys are made of. When that names the
//! key of our table, and the index led to every record before, it must do so after. Of any other index we can only see
//! whether it changed.
use crate::{Reason, reason, rows, values};
use book::ntx::{self, Ntx};
use contract::{Column, Folder, FormMap, Row, SideKind, Table};
use std::collections::BTreeSet;

pub fn check(before: &Folder, after: &Folder, map: &FormMap) -> Result<(), Reason> {
    let (old, new) = (rows::table(before, &map.file)?, rows::table(after, &map.file)?);
    let listed: BTreeSet<&str> =
        map.side_changes.iter().filter(|s| s.kind == SideKind::Index && s.column.is_none()).map(|s| s.file.as_str()).collect();
    let read: Vec<_> = listed
        .iter()
        .filter_map(|file| before.files.get(*file).and_then(|d| ntx::read(d)).map(|index| (*file, index)))
        .filter_map(|(file, index)| Key::parse(index.expression, old).map(|key| (file, index, key)))
        .collect();
    // `BAN->BANCO` belongs to our table when another index calls our key `BAN->NCONTA`.
    let names_key = |key: &Key| key.parts.iter().any(|p| p.column.name == map.key_column);
    let aliases: BTreeSet<_> =
        read.iter().filter(|(_, _, key)| names_key(key)).flat_map(|(_, _, key)| &key.parts).filter_map(|p| p.alias.as_ref()).collect();
    for (file, index, key) in &read {
        let ours = names_key(key) || key.parts.iter().any(|p| p.alias.as_ref().is_some_and(|a| aliases.contains(a)));
        if !ours || !key.leads_to_all(index, old) {
            continue;
        }
        let good = after.files.get(*file).and_then(|d| ntx::read(d)).is_some_and(|now| {
            (now.expression, now.shape) == (index.expression, index.shape) && key.leads_to_all(&now, new) && (now.room || !index.room)
        });
        if !good {
            return Err(reason("side", file, "the index does not lead to every record, or a new one would land on an old one"));
        }
    }
    for file in listed.into_iter().filter(|file| is_named_after(file, &map.file)) {
        let (a, b) = (before.files.get(file), after.files.get(file));
        if a.is_some() && (b.is_none() || new.rows.len() != old.rows.len() && a == b) {
            return Err(reason("side", file, "the index did not follow the change of the table"));
        }
    }
    Ok(())
}

/// `ADDRESS.CDX`, and `SOCIOS01.CDX` for `SOCIOS.DBF`. The name is all we have for an index that we cannot read.
fn is_named_after(index: &str, table: &str) -> bool {
    let stem = |s: &str| s.rsplit_once('.').map_or(s, |(stem, _)| stem).to_owned();
    stem(index).strip_prefix(&stem(table)).is_some_and(|rest| rest.bytes().all(|b| b.is_ascii_digit()))
}

enum Form {
    /// The column alone. A number then has zeros in front.
    Plain,
    /// `STR()`, with the width of the result.
    Str(usize),
    Upper,
}

struct Part<'a> {
    alias: Option<String>,
    column: &'a Column,
    form: Form,
}

/// The rule that makes a key out of a row.
struct Key<'a> {
    parts: Vec<Part<'a>>,
}

impl<'a> Key<'a> {
    /// None for a rule with anything in it that we do not know.
    fn parse(expression: &str, table: &'a Table) -> Option<Self> {
        let parts = expression.split('+').map(|term| Part::parse(term, table)).collect::<Option<Vec<_>>>()?;
        // Clipper joins only texts. A number or a date can stand alone.
        let joins = parts.len() == 1 || parts.iter().all(|p| p.column.kind == "C" || matches!(p.form, Form::Str(_)));
        joins.then_some(Self { parts })
    }

    /// Every record once, each under its own key, and in an order in which a search finds it.
    fn leads_to_all(&self, index: &Ntx, table: &Table) -> bool {
        let mut left: BTreeSet<u32> = table.rows.iter().map(|r| r.number).collect();
        index.entries.len() == table.rows.len()
            && index
                .entries
                .iter()
                .all(|(number, key)| left.remove(number) && table.rows.get(*number as usize - 1).is_some_and(|row| self.is_of(row, key)))
            && index.entries.windows(2).all(|pair| in_order(pair[0].1, pair[1].1))
    }

    fn is_of(&self, row: &Row, key: &[u8]) -> bool {
        let want: Vec<Option<u8>> = self.parts.iter().flat_map(|p| p.letters(row)).collect();
        want.len() == key.len() && want.iter().zip(key).all(|(want, have)| want.is_none_or(|w| w == *have))
    }
}

/// Some programs sort their letters by the rules of a language. Only digits and capitals stand the same way in all of them.
fn in_order(a: &[u8], b: &[u8]) -> bool {
    let known = |x: u8, y: u8| [x, y].iter().all(|c| matches!(c, b' ' | b'0'..=b'9')) || [x, y].iter().all(u8::is_ascii_uppercase);
    a.iter().zip(b).find(|(x, y)| x != y).is_none_or(|(x, y)| x < y || !known(*x, *y))
}

impl<'a> Part<'a> {
    fn parse(term: &str, table: &'a Table) -> Option<Self> {
        let term = term.trim().to_ascii_uppercase();
        let inside = |name: &str| term.strip_prefix(name)?.trim_start().strip_prefix('(')?.strip_suffix(')').map(str::to_owned);
        let (name, form) = if let Some(inside) = inside("STR") {
            let mut words = inside.split(',').map(str::trim);
            let name = words.next()?.to_owned();
            let numbers = words.map(|w| w.parse::<usize>().ok()).collect::<Option<Vec<_>>>()?;
            let (_, column) = find(&name, table)?;
            let (width, places) = match numbers[..] {
                [] => (column.len as usize, usize::from(column.places)),
                [width] => (width, 0),
                [width, places] => (width, places),
                _ => return None,
            };
            if !matches!(column.kind.as_str(), "N" | "F") || places != usize::from(column.places) || width > 256 {
                return None;
            }
            (name, Form::Str(width))
        } else if let Some(name) = inside("UPPER") {
            find(&name, table).filter(|(_, c)| c.kind == "C")?;
            (name, Form::Upper)
        } else {
            find(&term, table).filter(|(_, c)| matches!(c.kind.as_str(), "C" | "N" | "F" | "D"))?;
            (term.clone(), Form::Plain)
        };
        let (alias, column) = find(&name, table)?;
        Some(Self { alias, column, form })
    }

    /// The letters of this part of the key. None for a letter that we cannot be sure of.
    fn letters(&self, row: &Row) -> Vec<Option<u8>> {
        let stored = row.bytes.get(&self.column.name).map_or("", String::as_str);
        let stored: Vec<u8> = (0..stored.len() / 2).filter_map(|i| u8::from_str_radix(stored.get(2 * i..2 * i + 2)?, 16).ok()).collect();
        let number = matches!(self.column.kind.as_str(), "N" | "F");
        let (width, fill) = match self.form {
            Form::Plain if !number => return stored.into_iter().map(Some).collect(),
            // Some programs make capitals of letters with accents and some do not.
            Form::Upper => return stored.into_iter().map(|b| b.is_ascii().then(|| b.to_ascii_uppercase())).collect(),
            Form::Plain => (stored.len(), b'0'),
            Form::Str(width) => (width, b' '),
        };
        // Clipper writes a number below zero, and one that did not fit, in ways of its own.
        let digits = stored.trim_ascii();
        let sure = std::str::from_utf8(digits).is_ok_and(|s| !s.starts_with('-') && values::plain_number(s, self.column.places));
        if !sure || digits.len() > width {
            return vec![None; width];
        }
        std::iter::repeat_n(fill, width - digits.len()).chain(digits.iter().copied()).map(Some).collect()
    }
}

/// `BAN->NCONTA` or `NCONTA`: the short name of a table, if there is one, and a column of ours.
fn find<'a>(name: &str, table: &'a Table) -> Option<(Option<String>, &'a Column)> {
    let (alias, name) = name.split_once("->").map_or((None, name), |(alias, name)| (Some(alias.trim().to_owned()), name));
    let column = table.columns.iter().find(|c| c.name.eq_ignore_ascii_case(name.trim()))?;
    Some((alias, column))
}
