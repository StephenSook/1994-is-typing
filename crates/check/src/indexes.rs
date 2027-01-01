//! The old program finds a record through its own index. A save that leaves the record out of it is lost work:
//! the row is in the file, and nobody at the counter can open it.
//!
//! We read two kinds: Clipper (NTX) and FoxPro (CDX). Both say in their header what their keys are made of. When that is a
//! rule that we know, and the index led to every record before, it must do so after. A byte or an order that no rule settles
//! must be as the older keys show it. Of any other index we can only see whether it changed.
use crate::{
    Reason, files,
    index_key::{Byte, Key},
    keys, reason, rows,
};
use book::{cdx, ntx};
use contract::{Folder, FormMap, Row, SideKind, Table};
use std::collections::{BTreeMap, BTreeSet};

/// One index. A FoxPro file can hold more than one of them.
struct Index {
    name: Vec<u8>,
    expression: String,
    shape: Vec<u8>,
    key_len: usize,
    foxpro: bool,
    /// Of records with the same key only one is in here.
    unique: bool,
    partial: bool,
    room: bool,
    entries: Vec<(u32, Vec<u8>)>,
}

/// None for a file that is no index of these two kinds, or a damaged one.
fn open(data: &[u8], table: Option<&Table>) -> Option<Vec<Index>> {
    if let Some(i) = ntx::read(data) {
        let entries = i.entries.iter().map(|(n, k)| (*n, k.to_vec())).collect();
        let (expression, shape) = (i.expression.to_owned(), i.shape.to_vec());
        let plain = Index {
            name: vec![],
            expression,
            shape,
            key_len: i.key_len,
            foxpro: false,
            unique: false,
            partial: false,
            room: i.room,
            entries,
        };
        return Some(vec![plain]);
    }
    let number = |rule: &str| {
        let name = rule.rsplit("->").next().unwrap_or(rule).trim();
        table.is_some_and(|t| t.columns.iter().any(|c| c.name.eq_ignore_ascii_case(name) && c.kind != "C"))
    };
    let file = cdx::read(data, number)?;
    let tags = file.tags.into_iter().map(|t| Index {
        name: t.name,
        expression: t.expression.to_owned(),
        shape: [file.shape, t.shape].concat(),
        key_len: t.key_len,
        foxpro: true,
        unique: t.unique,
        partial: t.partial,
        room: true,
        entries: t.entries,
    });
    Some(tags.collect())
}

fn listed(map: &FormMap) -> BTreeSet<&str> {
    map.side_changes.iter().filter(|s| s.kind == SideKind::Index && s.column.is_none()).map(|s| s.file.as_str()).collect()
}

/// The indexes of our table, each with its rule, and which one it is in its file.
fn ours<'a>(files: &'a [(&str, Vec<Index>)], table: &'a Table, map: &FormMap) -> Vec<(&'a str, usize, &'a Index, Key<'a>)> {
    let mut read = Vec::new();
    for (file, tags) in files {
        for (at, index) in tags.iter().enumerate().filter(|(_, index)| !index.partial) {
            read.extend(Key::parse(&index.expression, index.key_len, index.foxpro, table).map(|key| (*file, at, index, key)));
        }
    }
    // `BAN->BANCO` belongs to our table when another index calls our key `BAN->NCONTA`.
    let aliases: BTreeSet<String> =
        read.iter().filter(|(.., key)| key.names(&map.key_column)).flat_map(|(.., key)| key.aliases().cloned()).collect();
    read.retain(|(file, _, _, key)| {
        key.names(&map.key_column) || is_named_after(file, &map.file) || key.aliases().any(|a| aliases.contains(a))
    });
    read
}

/// Of a file that we cannot open: an erased index or a damaged Clipper one. Of a FoxPro file that we cannot read we do not know if it is damaged or new to us.
fn is_damaged(data: &[u8]) -> bool {
    files::one_byte_only(data) || data.len() > 278 && data[..2] == [6, 0] && data[278] == 0
}

pub const WAS_BROKEN: &str = "the index was broken before this job, so nobody can say that the record is found";

/// `mends` is for a visit at the desk and a book from outside. Those may bring a good index where a broken one was, and then the
/// new one is judged alone. Any other job on top of a broken index is refused.
pub fn check(before: &Folder, after: &Folder, map: &FormMap, mends: bool) -> Result<(), Reason> {
    let (old, new) = (rows::table(before, &map.file)?, rows::table(after, &map.file)?);
    let bad = |file: &str, why| Err(reason("side", file, why));
    let broken = |file: &str| if mends { mended(file, before, after, map) } else { bad(file, WAS_BROKEN) };
    let listed = listed(map);
    let mut read = Vec::new();
    for (file, data) in &before.files {
        let now = after.files.get(file);
        let Some(tags) = open(data, Some(old)) else {
            // Shorter than any head of an index: an empty file that nobody has written yet.
            if listed.contains(file.as_str()) && data.len() >= 512 && is_damaged(data) {
                broken(file)?;
            }
            continue;
        };
        let Some(after) = now.and_then(|d| open(d, Some(new))) else {
            if now.is_some() || listed.contains(file.as_str()) {
                return bad(file, "the index is damaged or gone");
            }
            continue;
        };
        if listed.contains(file.as_str()) {
            let head = |tags: &[Index]| tags.iter().map(|t| (t.name.clone(), t.expression.clone(), t.shape.clone())).collect::<Vec<_>>();
            if head(&tags) != head(&after) {
                return bad(file, "the index is made in another way than before");
            }
            if tags.iter().zip(&after).any(|(was, now)| was.room && !now.room) {
                return bad(file, "a new record in the index would land on an old one");
            }
            read.push((file.as_str(), tags, after));
        }
    }
    let (was, is): (Vec<_>, Vec<_>) = read.into_iter().map(|(file, tags, after)| ((file, tags), after)).unzip();
    let mut led = BTreeSet::new();
    for (file, at, index, key) in ours(&was, old, map) {
        let now = was.iter().position(|(name, _)| *name == file).and_then(|n| is[n].get(at));
        let Some(shown) = Shown::by(&key, index, old, map) else {
            broken(file)?;
            led.insert(file);
            continue;
        };
        if !now.is_some_and(|now| shown.leads_to_all(&key, now, new, map)) {
            return bad(file, "the index does not lead to every record");
        }
        led.insert(file);
    }
    // All that we can see of the others. A list of different names may stay as it was, and that one leads to every record.
    for file in listed.into_iter().filter(|file| is_named_after(file, &map.file) && !led.contains(file)) {
        let (a, b) = (before.files.get(file), after.files.get(file));
        if a.is_some() && (b.is_none() || new.rows.len() != old.rows.len() && a == b) {
            return bad(file, "the index did not follow the change of the table");
        }
    }
    Ok(())
}

/// A good index in the place of a broken one. It has to be made by the same rule as before, and what stands in the head of the
/// broken one is all that we know of that rule. Nothing is left of it in an erased file, and then it must be a rule that we know.
fn mended(file: &str, before: &Folder, after: &Folder, map: &FormMap) -> Result<(), Reason> {
    let (was, now) = (&before.files[file], after.files.get(file));
    let table = rows::table(after, &map.file)?;
    let Some(tags) = now.and_then(|d| open(d, Some(table))) else {
        return Err(reason("side", file, "the index is damaged or gone"));
    };
    // In a Clipper file: the sizes, and then the words of the rule up to the first zero.
    let rule = |d: &[u8]| (d[12..22].to_vec(), d[22..278].split(|b| *b == 0).next().map(<[u8]>::to_vec));
    let erased = files::one_byte_only(was);
    if !erased && now.is_some_and(|now| was[..2] == [6, 0] && (now[..2] != [6, 0] || rule(was) != rule(now))) {
        return Err(reason("side", file, "the index is made in another way than before"));
    }
    if erased && ours(&[(file, tags)], table, map).is_empty() {
        return Err(reason("side", file, "nobody can say by which rule this index was made before"));
    }
    alone(after, map)
}

/// A book without an older one beside it. An index that we can read and that does not lead to every record is broken.
pub fn alone(folder: &Folder, map: &FormMap) -> Result<(), Reason> {
    let table = rows::table(folder, &map.file)?;
    let bad = |file: &str, why| Err(reason("side", file, why));
    let mut files = Vec::new();
    for file in listed(map) {
        let Some(data) = folder.files.get(file) else { continue };
        match open(data, Some(table)) {
            Some(tags) => files.push((file, tags)),
            None if is_damaged(data) => return bad(file, "the index is damaged"),
            None => {}
        }
    }
    for (file, _, index, key) in ours(&files, table, map) {
        if Shown::by(&key, index, table, map).is_none() {
            return bad(file, "the index does not lead to every record");
        }
    }
    Ok(())
}

/// `ADDRESS.CDX`, and `SOCIOS01.CDX` for `SOCIOS.DBF`.
fn is_named_after(index: &str, table: &str) -> bool {
    let stem = |s: &str| s.rsplit_once('.').map_or(s, |(stem, _)| stem).to_owned();
    stem(index).strip_prefix(&stem(table)).is_some_and(|rest| rest.bytes().all(|b| b.is_ascii_digit()))
}

/// What the keys of an index show about the program, beyond the words of the rule.
#[derive(Clone, Default)]
struct Shown {
    /// A letter, by the part of the key, and what the program made of it.
    letters: BTreeMap<(usize, u8), u8>,
    /// The same for a whole piece of a key.
    pieces: BTreeMap<(usize, Vec<u8>), Vec<u8>>,
    /// Parts made by a function that turns letters into other ones. A letter that no key has shown may become anything there,
    /// but the same thing in every key.
    codes: BTreeSet<usize>,
    /// The first of these two bytes comes before the second one.
    first: BTreeSet<(u8, u8)>,
    /// Rows that a list of different keys leaves out.
    left_out: BTreeSet<Vec<Vec<u8>>>,
}

impl Shown {
    /// None when the index does not lead to every record, each under a key that one rule makes letter by letter.
    fn by(key: &Key, index: &Index, table: &Table, map: &FormMap) -> Option<Self> {
        let mut shown = Self::default();
        let missing = shown.entries(key, index, table, &|_, _, _| true)?;
        let codes = shown.letters.iter().filter(|((part, from), to)| key.is_own(*part) && !may_become(*from, **to, map));
        shown.codes = codes.map(|((part, _), _)| *part).collect();
        for pair in index.entries.windows(2) {
            if let Some((x, y)) = differ(&pair[0].1, &pair[1].1) {
                if x > y && known(x, y) {
                    return None;
                }
                shown.first.insert((x, y));
            }
        }
        // Everything that follows from what was seen: a before b and b before c.
        loop {
            let more: Vec<_> = shown
                .first
                .iter()
                .flat_map(|(a, b)| shown.first.range((*b, 0)..=(*b, u8::MAX)).map(|(_, c)| (*a, *c)))
                .filter(|pair| !shown.first.contains(pair))
                .collect();
            if more.is_empty() {
                break;
            }
            shown.first.extend(more);
        }
        for row in missing {
            if !shown.has_twin(key, index, row, map) {
                return None;
            }
            shown.left_out.insert(key.of(row).into_iter().map(|(stored, _)| stored).collect());
        }
        Some(shown)
    }

    /// Every record once, each under its own key, and in an order in which a search finds it.
    fn leads_to_all(&self, key: &Key, index: &Index, table: &Table, map: &FormMap) -> bool {
        let mut shown = self.clone();
        let Some(missing) = shown.entries(key, index, table, &|part, from, to| self.may(part, from, to, map)) else { return false };
        index.entries.windows(2).all(|pair| self.in_order(&pair[0].1, &pair[1].1))
            && missing.into_iter().all(|row| {
                let words: Vec<_> = key.of(row).into_iter().map(|(stored, _)| stored).collect();
                self.left_out.contains(&words) || shown.has_twin(key, index, row, map)
            })
    }

    fn may(&self, part: usize, from: u8, to: u8, map: &FormMap) -> bool {
        self.codes.contains(&part) || may_become(from, to, map)
    }

    /// Compares every entry with its record and learns from it. The answer is the rows without an entry, which only a list
    /// of different keys has. `may` says what a letter may become that no key has shown so far.
    fn entries<'t>(&mut self, key: &Key, index: &Index, table: &'t Table, may: &dyn Fn(usize, u8, u8) -> bool) -> Option<Vec<&'t Row>> {
        let mut left: BTreeSet<u32> = table.rows.iter().map(|r| r.number).collect();
        for (number, have) in &index.entries {
            let row = table.rows.get((*number as usize).checked_sub(1)?)?;
            if !left.remove(number) || !self.is_key(key, row, have, may) {
                return None;
            }
        }
        (left.is_empty() || index.unique).then(|| table.rows.iter().filter(|r| left.contains(&r.number)).collect())
    }

    fn is_key(&mut self, key: &Key, row: &Row, have: &[u8], may: &dyn Fn(usize, u8, u8) -> bool) -> bool {
        key.of(row).into_iter().zip(key.pieces(have)).enumerate().all(|(part, ((stored, want), have))| {
            let Some(want) = want else {
                // No rule says how this looks. In the older book that is a lesson, and in the new one a guess.
                let seen = self.pieces.get(&(part, stored.clone())).map(|p| p == have);
                if seen.is_none() && may(part, 0, 1) {
                    self.pieces.insert((part, stored), have.to_vec());
                }
                return seen.unwrap_or(may(part, 0, 1));
            };
            want.len() == have.len()
                && want.iter().zip(have).all(|(want, have)| match *want {
                    Byte::Is(b) => b == *have,
                    Byte::From(b) => match self.letters.get(&(part, b)) {
                        Some(shown) => shown == have,
                        None => may(part, b, *have) && self.letters.insert((part, b), *have).is_none(),
                    },
                })
        })
    }

    /// Another record with the same key is in the index.
    fn has_twin(&self, key: &Key, index: &Index, row: &Row, map: &FormMap) -> bool {
        index.unique
            && index.entries.iter().any(|(_, have)| self.clone().is_key(key, row, have, &|part, from, to| self.may(part, from, to, map)))
    }

    /// The order of bytes, unless the older keys show another one. Some programs sort by the rules of a language.
    fn in_order(&self, a: &[u8], b: &[u8]) -> bool {
        differ(a, b).is_none_or(|(x, y)| match (self.first.contains(&(x, y)), self.first.contains(&(y, x))) {
            (true, back) => !back,
            (false, true) => false,
            (false, false) => x < y,
        })
    }
}

fn differ(a: &[u8], b: &[u8]) -> Option<(u8, u8)> {
    a.iter().copied().zip(b.iter().copied()).find(|(x, y)| x != y)
}

/// Digits and capitals stand in their own order in every language.
fn known(x: u8, y: u8) -> bool {
    [x, y].iter().all(|c| matches!(c, b' ' | b'0'..=b'9')) || [x, y].iter().all(u8::is_ascii_uppercase)
}

/// What a program can make of a letter: nothing, its capital, or the one without an accent.
fn may_become(from: u8, to: u8, map: &FormMap) -> bool {
    if from == to {
        return true;
    }
    let table = text::Table::by_name(&map.text.storage.table);
    let Some((a, b)) = table.and_then(|t| t.letter(from).zip(t.letter(to))) else { return false };
    let plain = keys::without_accent(a);
    a.is_alphabetic() && [keys::capital(a), plain, keys::capital(plain)].contains(&b)
}
