//! Writes the one page of keys in the indexes of Alankar and Camera 3 again, after a test changed rows by hand.
use contract::BookSource;

/// Table, index, whether it keeps equal keys apart, and the columns of the key: place in the row, length, and if it is a number.
type Rule = (&'static str, &'static str, bool, &'static [(usize, usize, bool)]);
const RULES: [Rule; 3] = [
    ("ADDRESS.TRP", "ADDRESS.CDX", false, &[(1, 10, false), (36, 40, false)]),
    ("SOCIOS.DBF", "SOCIOS01.CDX", true, &[(6, 33, false)]),
    ("SOCIOS.DBF", "SOCIOS02.CDX", true, &[(1, 5, true)]),
];
const PAGE: usize = 2560;

fn number(d: &[u8]) -> usize {
    d.iter().rev().fold(0, |n, &b| n * 256 + usize::from(b))
}

fn key(row: &[u8], parts: &[(usize, usize, bool)]) -> Vec<u8> {
    let piece = |&(at, len, is_number): &(usize, usize, bool)| {
        let cell = &row[at..at + len];
        if !is_number {
            return cell.to_vec();
        }
        // What the program makes of stars is not known. A test only needs the same in both books.
        let n: f64 = String::from_utf8_lossy(cell).trim().parse().unwrap_or(0.0);
        let mut bytes = n.to_be_bytes();
        if n < 0.0 {
            bytes.iter_mut().for_each(|b| *b = !*b)
        } else {
            bytes[0] ^= 0x80
        }
        bytes.to_vec()
    };
    parts.iter().flat_map(piece).collect()
}

pub fn index_again(book: &mut BookSource) {
    index_sorted(book, |key| key.to_vec());
}

/// The same for a program that does not sort by the bytes. `place` makes the bytes that it goes by.
pub fn index_sorted(book: &mut BookSource, place: impl Fn(&[u8]) -> Vec<u8>) {
    index_picked(book, place, |keys| keys.dedup_by(|a, b| a.0 == b.0));
}

/// `pick` says which keys go into an index that keeps equal ones apart. Each has the number of its record beside it.
pub fn index_picked(book: &mut BookSource, place: impl Fn(&[u8]) -> Vec<u8>, pick: impl Fn(&mut Vec<(Vec<u8>, u64)>)) {
    for (table, index, apart, parts) in RULES {
        let Some(d) = book.files.get(table) else { continue };
        let (rows, start, width) = (number(&d[4..8]), number(&d[8..10]), number(&d[10..12]));
        let mut keys: Vec<(Vec<u8>, u64)> = (0..rows).map(|n| (key(&d[start + n * width..], parts), n as u64 + 1)).collect();
        keys.sort_by_cached_key(|(key, record)| (place(key), *record));
        if apart {
            pick(&mut keys);
        }
        let fill = if parts[0].2 { 0 } else { b' ' };
        let page = &mut book.files.get_mut(index).expect("index")[PAGE..PAGE + 512];
        let (record_bits, same_bits, size) = (page[20], page[21], usize::from(page[23]));
        page[24..].fill(0);
        let (mut end, mut before) = (512, Vec::new());
        for (i, (key, record)) in keys.iter().enumerate() {
            let full = key.len() - key.iter().rev().take_while(|b| **b == fill).count();
            let same = key[..full].iter().zip(&before).take_while(|(a, b)| a == b).count();
            let item = record | (same as u64) << record_bits | ((key.len() - full) as u64) << (record_bits + same_bits);
            page[24 + i * size..24 + (i + 1) * size].copy_from_slice(&item.to_le_bytes()[..size]);
            end -= full - same;
            page[end..end + full - same].copy_from_slice(&key[same..full]);
            before.clone_from(key);
        }
        page[2] = keys.len() as u8;
        page[12..14].copy_from_slice(&((end - 24 - keys.len() * size) as u16).to_le_bytes());
    }
}

/// The program wrote these bytes itself, so the writer above is right about them.
#[test]
fn writes_what_the_old_programs_wrote() {
    for id in ["alankar", "camera3"] {
        let (_, parent, after) = super::replay(id);
        for book in [parent, after] {
            let mut again = book.clone();
            index_again(&mut again);
            assert!(again.files == book.files, "{id}");
        }
    }
}
