use crate::Table;
use std::collections::BTreeMap;

/// Count exact, non-overlapping byte strings within one file. A hit is a hint.
/// Other bytes may be binary data, so never decode the whole file as text.
pub fn count_words<'a>(bytes: &[u8], words: &[&'a str], tables: &[Table]) -> BTreeMap<&'static str, BTreeMap<&'a str, usize>> {
    let mut counts = BTreeMap::new();
    for table in tables {
        let mut row = BTreeMap::new();
        for &word in words {
            let needle: Option<Vec<u8>> = word.chars().map(|c| table.byte(c)).collect();
            let hits = needle.filter(|s| !s.is_empty()).map_or(0, |s| occurrences(bytes, &s));
            row.insert(word, hits);
        }
        counts.insert(table.name(), row);
    }
    counts
}

fn occurrences(mut bytes: &[u8], needle: &[u8]) -> usize {
    let mut hits = 0;
    while let Some(at) = bytes.windows(needle.len()).position(|w| w == needle) {
        hits += 1;
        bytes = &bytes[at + needle.len()..];
    }
    hits
}

fn is_box(table: Table, byte: u8) -> bool {
    // Unicode Box Drawing and Block Elements, including the DOS shading cells.
    matches!(table.picture(byte), Some('\u{2500}'..='\u{259f}'))
}

/// Bytes for which the two tables draw different pictures and at least one draws a box.
pub fn telling_box_bytes(left: Table, right: Table) -> Vec<u8> {
    (0..=255).filter(|&b| left.picture(b) != right.picture(b) && (is_box(left, b) || is_box(right, b))).collect()
}

/// Give this only cells known to be part of a border. In a word, 0xc6 may be a letter.
/// If both pictures are box pieces, the border alone cannot rule either table out.
pub fn tables_for_box_lines(bytes: &[u8], tables: &[Table]) -> Vec<Table> {
    tables.iter().copied().filter(|&t| bytes.iter().all(|&b| is_box(t, b))).collect()
}
