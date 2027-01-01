//! Reads a compact FoxPro index (CDX): first a list of names, and for each name an index of its own in the same file.
//! An index is a header of 1,024 bytes and a tree of pages of 512 bytes. A page with keys keeps each of them without the
//! letters that it shares with the one before it and without the spaces at its end.
//!
//! Written from the public description of the format and compared with the three indexes of Alankar and Camera 3. All three
//! have one page of keys. Only tests have looked at a larger tree, no real one has. Everything else is None, never a guess.
use std::collections::BTreeSet;

const PAGE: usize = 512;
const HEAD: usize = 2 * PAGE;
const DEEPEST: usize = 16;
const NOTHING: u32 = u32::MAX;

/// One index in the file.
#[derive(Debug, PartialEq, Eq)]
pub struct Tag<'a> {
    pub name: Vec<u8>,
    /// What the keys are made of, in the words of the program: `ADDRESS->CLIENTID + ADDRESS->NAME`.
    pub expression: &'a str,
    /// The header without its first twelve bytes, in which two places move when the index grows.
    pub shape: &'a [u8],
    pub key_len: usize,
    /// It keeps one record for each key and leaves the others out.
    pub unique: bool,
    /// Only for some records, by a rule that we do not read.
    pub partial: bool,
    /// Record number, counted from 1, and key, in the order of the index.
    pub entries: Vec<(u32, Vec<u8>)>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Cdx<'a> {
    /// The header of the list of names, without its first twelve bytes.
    pub shape: &'a [u8],
    pub tags: Vec<Tag<'a>>,
}

/// The most that an index of this table can hold, so that a small hostile file cannot fill the memory.
#[derive(Debug, Clone, Copy)]
pub struct Most {
    /// Keys in one index: the rows of the table.
    pub entries: usize,
    /// Bytes of all keys in the file, when they are unpacked.
    pub bytes: usize,
}

/// What a key needs in memory beside its own bytes.
const BESIDE: usize = 48;

fn two(d: &[u8], at: usize) -> Option<usize> {
    Some(usize::from(u16::from_le_bytes(d.get(at..at + 2)?.try_into().ok()?)))
}

fn four(d: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(d.get(at..at + 4)?.try_into().ok()?))
}

/// The whole file is proven: every block of 512 bytes is used once. `is_number` says whether an expression makes numbers. Their keys end in zeros and not in spaces.
pub fn read<'a>(d: &'a [u8], most: Most, is_number: impl Fn(&str) -> bool) -> Option<Cdx<'a>> {
    if !d.len().is_multiple_of(PAGE) {
        return None;
    }
    let mut file = File { d, live: BTreeSet::new(), left: most.bytes };
    // Each index needs three blocks at least.
    let names = file.tag(0, Vec::new(), d.len() / (3 * PAGE), &is_number)?;
    // The list of names is an index too, without a rule. Its records are the places of the other headers.
    if !names.expression.is_empty() {
        return None;
    }
    let mut tags = Vec::new();
    for (at, name) in names.entries {
        tags.push(file.tag(at, name, most.entries, &is_number)?);
    }
    // Every block of the file is in use. None of the real ones has a free block.
    (!tags.is_empty() && file.live.len() * PAGE == d.len()).then_some(Cdx { shape: names.shape, tags })
}

struct File<'a> {
    d: &'a [u8],
    live: BTreeSet<u32>,
    /// How many bytes of keys may still come.
    left: usize,
}

impl<'a> File<'a> {
    /// A page that nothing else uses.
    fn page(&mut self, at: u32) -> Option<&'a [u8]> {
        let from = usize::try_from(at).ok().filter(|n| n.is_multiple_of(PAGE))?;
        let page = self.d.get(from..from.checked_add(PAGE)?)?;
        self.live.insert(at).then_some(page)
    }

    fn tag(&mut self, at: u32, name: Vec<u8>, most: usize, is_number: &impl Fn(&str) -> bool) -> Option<Tag<'a>> {
        self.page(at)?;
        self.page(at.checked_add(PAGE as u32)?)?;
        let head = self.d.get(at as usize..at as usize + HEAD)?;
        let (key_len, kind) = (two(head, 12)?, head[14]);
        // 32 compact, 64 one of many in a file, 128 the list of names. 1 and 8 are told to the caller. 502 is the direction.
        if kind & 0x60 != 0x60
            || kind & 0x16 != 0
            || (kind & 0x80 != 0) != (at == 0)
            || two(head, 502)? != 0
            || !(1..=240).contains(&key_len)
        {
            return None;
        }
        let words = head.get(PAGE..)?.get(two(head, 508)?..)?;
        let expression = std::str::from_utf8(words.split(|&b| b == 0).next()?).ok()?;
        if ![0, NOTHING].contains(&four(head, 4)?) {
            return None;
        }
        let mut tree = Tree { most, key_len, fill: if is_number(expression) { 0 } else { b' ' }, entries: Vec::new(), leaves: Vec::new() };
        tree.walk(self, four(head, 0)?, true, DEEPEST)?;
        // Each page of keys names the pages beside it, and a program that reads on goes along them.
        let beside = |i: Option<usize>| i.and_then(|i| tree.leaves.get(i)).map_or(NOTHING, |l| l.0);
        if !tree.leaves.iter().enumerate().all(|(i, l)| (l.1, l.2) == (beside(i.checked_sub(1)), beside(Some(i + 1)))) {
            return None;
        }
        Some(Tag { name, expression, shape: &head[12..], key_len, unique: kind & 1 != 0, partial: kind & 8 != 0, entries: tree.entries })
    }
}

struct Tree {
    most: usize,
    key_len: usize,
    fill: u8,
    entries: Vec<(u32, Vec<u8>)>,
    /// The place of each page of keys, and the two beside it.
    leaves: Vec<(u32, u32, u32)>,
}

impl Tree {
    fn walk(&mut self, file: &mut File, at: u32, top: bool, deeper: usize) -> Option<()> {
        let page = file.page(at)?;
        let (kind, count) = (two(page, 0)?, two(page, 2)?);
        if deeper == 0 || (kind & 1 != 0) != top || kind > 3 {
            return None;
        }
        if kind & 2 != 0 {
            self.leaves.push((at, four(page, 4)?, four(page, 8)?));
            // Asked before any key is unpacked.
            if count > self.most - self.entries.len() {
                return None;
            }
            file.left = file.left.checked_sub(count * (self.key_len + BESIDE))?;
            return self.keys(page, count);
        }
        // A page above the keys: the last key under each page, its record, and where the page is. Both numbers big end first.
        if count == 0 {
            return None;
        }
        for i in 0..count {
            let item = page.get(12 + i * (self.key_len + 8)..)?.get(..self.key_len + 8)?;
            let (last, numbers) = item.split_at(self.key_len);
            let number = |at: usize| numbers.get(at..at + 4).and_then(|b| Some(u32::from_be_bytes(b.try_into().ok()?)));
            self.walk(file, number(4)?, false, deeper - 1)?;
            let (record, key) = self.entries.last()?;
            if (*record, key.as_slice()) != (number(0)?, last) {
                return None;
            }
        }
        Some(())
    }

    fn keys(&mut self, page: &[u8], count: usize) -> Option<()> {
        let (free, record_mask) = (two(page, 12)?, four(page, 14)?);
        let [same_mask, fill_mask, record_bits, same_bits, fill_bits, size] = *page.get(18..24)?.first_chunk::<6>()?;
        let full = |bits: u8| 1u64.checked_shl(u32::from(bits)).map(|n| n - 1);
        if u32::from(record_bits) + u32::from(same_bits) + u32::from(fill_bits) != 8 * u32::from(size)
            || !(1..=8).contains(&size)
            || (full(record_bits), full(same_bits), full(fill_bits))
                != (Some(u64::from(record_mask)), Some(u64::from(same_mask)), Some(u64::from(fill_mask)))
        {
            return None;
        }
        let first = 24 + count * usize::from(size);
        let (mut end, mut before) = (PAGE, Vec::new());
        for item in page.get(24..first)?.chunks_exact(usize::from(size)) {
            let item = item.iter().rev().fold(0u64, |n, b| n << 8 | u64::from(*b));
            let record = (item & u64::from(record_mask)) as u32;
            let same = (item >> record_bits) as usize & usize::from(same_mask);
            let fill = (item >> (record_bits + same_bits)) as usize & usize::from(fill_mask);
            let own = self.key_len.checked_sub(same + fill)?;
            let from = end.checked_sub(own).filter(|from| *from >= first)?;
            let mut key: Vec<u8> = before.get(..same)?.to_vec();
            key.extend(page.get(from..end)?);
            key.resize(self.key_len, self.fill);
            self.entries.push((record, key.clone()));
            (end, before) = (from, key);
        }
        // The next new key goes into the free bytes, so the page must know how many there are.
        (end - first == free).then_some(())
    }
}
