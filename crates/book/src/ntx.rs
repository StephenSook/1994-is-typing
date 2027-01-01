//! Reads a Clipper index (NTX): a header of 1,024 bytes, then a tree of pages of 1,024 bytes.
//! Only the plain kind. Everything else, and everything damaged, is None and never a guess.
use std::collections::BTreeSet;

const PAGE: usize = 1024;
/// A page of a tree this deep would lead to more records than a DBF file can hold.
const DEEPEST: usize = 32;

#[derive(Debug, PartialEq, Eq)]
pub struct Ntx<'a> {
    /// What the keys are made of, in the words of the program: `str(BAN->NCONTA,10,0)`.
    pub expression: &'a str,
    /// Sizes that never change while the program works with this index.
    pub shape: &'a [u8],
    pub key_len: usize,
    /// Record number, counted from 1, and key, in the order of the index.
    pub entries: Vec<(u32, &'a [u8])>,
    /// Each page also lists its free places, and the next new key goes into one of them. True when no two of all the places
    /// overlap, so that a new key cannot land on an old one.
    pub room: bool,
    /// The start of every page of the tree.
    pub live: BTreeSet<u32>,
}

fn two(d: &[u8], at: usize) -> Option<usize> {
    Some(usize::from(u16::from_le_bytes(d.get(at..at + 2)?.try_into().ok()?)))
}

fn four(d: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(d.get(at..at + 4)?.try_into().ok()?))
}

/// The page that starts at this byte of the file.
fn page(d: &[u8], at: u32) -> Option<&[u8]> {
    let at = usize::try_from(at).ok().filter(|at| *at >= PAGE && at.is_multiple_of(PAGE))?;
    d.get(at..at.checked_add(PAGE)?)
}

pub fn read(d: &[u8]) -> Option<Ntx<'_>> {
    let header = d.get(..PAGE)?;
    let (item, key_len, most) = (two(header, 12)?, two(header, 14)?, two(header, 18)?);
    let expression = header[22..278].split(|&b| b == 0).next().and_then(|e| std::str::from_utf8(e).ok())?;
    let spare = four(header, 8)?;
    // 6 is the plain kind. An index that leaves out equal keys does not lead to every record.
    let plain = two(header, 0)? == 6 && header[278] == 0;
    // A page is a count, one place more than it has keys, and the items themselves.
    let fits = key_len > 0 && item == key_len + 8 && most > 0 && 2 + (most + 1) * (2 + item) <= PAGE;
    if !plain || !fits || (spare != 0 && page(d, spare).is_none()) {
        return None;
    }
    let mut tree = Tree { file: d, key_len, most, seen: BTreeSet::new(), entries: Vec::new(), room: true };
    tree.walk(four(header, 4)?, DEEPEST)?;
    // The next page that the program needs is written there, over the keys if the tree used it.
    // What a free page says about the next free one is not checked, because no real book here has a free page.
    if tree.seen.contains(&spare) {
        return None;
    }
    Some(Ntx { expression, shape: &header[12..22], key_len, entries: tree.entries, room: tree.room, live: tree.seen })
}

struct Tree<'a> {
    file: &'a [u8],
    key_len: usize,
    most: usize,
    seen: BTreeSet<u32>,
    entries: Vec<(u32, &'a [u8])>,
    room: bool,
}

impl Tree<'_> {
    /// Each item has the page of the smaller keys before it. One more item holds only the page of the largest keys.
    fn walk(&mut self, at: u32, deeper: usize) -> Option<()> {
        let page = page(self.file, at)?;
        let count = two(page, 0)?;
        if deeper == 0 || count > self.most || !self.seen.insert(at) {
            return None;
        }
        let first = 2 + 2 * (self.most + 1);
        let places: BTreeSet<_> = (0..=self.most).filter_map(|i| two(page, 2 + 2 * i)).collect();
        self.room &= places.into_iter().eq((0..=self.most).map(|i| first + i * (self.key_len + 8)));
        for i in 0..=count {
            let item = two(page, 2 + 2 * i)?;
            if item < first {
                return None;
            }
            let smaller = four(page, item)?;
            if smaller != 0 {
                self.walk(smaller, deeper - 1)?;
            }
            if i < count {
                self.entries.push((four(page, item + 4)?, page.get(item + 8..item + 8 + self.key_len)?));
            }
        }
        Some(())
    }
}
