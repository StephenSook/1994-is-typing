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

/// The whole file is proven: every page is in the tree, and no two places of a page overlap.
pub fn read(d: &[u8]) -> Option<Ntx<'_>> {
    let header = d.get(..PAGE)?;
    let (item, key_len, most) = (two(header, 12)?, two(header, 14)?, two(header, 18)?);
    let expression = header[22..278].split(|&b| b == 0).next().and_then(|e| std::str::from_utf8(e).ok())?;
    // 6 is the plain kind. Behind the rule stands nothing: no mark for an index that leaves out equal keys, and no second rule.
    let plain = two(header, 0)? == 6 && header[22 + expression.len()..].iter().all(|b| *b == 0);
    // A page is a count, one place more than it has keys, and the items themselves.
    let fits = key_len > 0 && item == key_len + 8 && most > 0 && 2 + (most + 1) * (2 + item) <= PAGE;
    // A free page would stand at byte 8. No real book here has one, so we have not seen what stands in it.
    if !plain || !fits || four(header, 8)? != 0 {
        return None;
    }
    let mut tree = Tree { file: d, key_len, most, seen: BTreeSet::new(), entries: Vec::new() };
    tree.walk(four(header, 4)?, DEEPEST)?;
    (d.len() == (1 + tree.seen.len()) * PAGE).then_some(Ntx { expression, shape: &header[12..22], key_len, entries: tree.entries })
}

struct Tree<'a> {
    file: &'a [u8],
    key_len: usize,
    most: usize,
    seen: BTreeSet<u32>,
    entries: Vec<(u32, &'a [u8])>,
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
        // A page also lists its free places, and the next new key goes into one of them. It must not land on an old one.
        if !places.into_iter().eq((0..=self.most).map(|i| first + i * (self.key_len + 8))) {
            return None;
        }
        for i in 0..=count {
            let item = two(page, 2 + 2 * i)?;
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
