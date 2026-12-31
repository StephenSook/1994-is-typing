use super::{DBF, FIXED, Seed, SideKind, allow, compare, hex, read_book};
use contract::{BookSource, Diff};
use std::collections::BTreeSet;

// Use the writer's layout, independent of the reader and its record offsets.
fn covered(diff: &Diff, file: &str, at: usize, old: &BookSource, new: &BookSource) -> bool {
    if diff.refused.iter().any(|r| r.file == file && !r.why.is_empty()) {
        return true;
    }
    let (start, width) = match file {
        DBF if at >= 130 => (130, 20),
        FIXED if at >= 2 => (2, 10),
        _ => return diff.side.iter().any(|s| s.file == file && (s.at..s.at + s.len).contains(&(at as u64))),
    };
    let index = (at - start) / width;
    let base = start + index * width;
    let mut rows = diff.changed.iter().chain(&diff.added).chain(&diff.deleted);
    let Some(row) = rows.find(|r| r.file == file && r.row_number as usize == index + 1) else {
        return false;
    };
    let (field, offset, len) = match (file, at - base) {
        (DBF, 0) => return row.before_bytes.is_none() != row.after_bytes.is_none(),
        (DBF, 1..=3) => ("ID", 1, 3),
        (DBF, 4..=9) => ("NAME", 4, 6),
        (DBF, 10..=19) => return true, // A moved memo can have the same contents.
        (FIXED, 0..=1) => ("ID", 0, 2),
        (FIXED, 3..=8) => ("NAME", 3, 6),
        _ => return false, // Changing padding requires a refusal.
    };
    let from = base + offset;
    for (source, bytes) in [(old, &row.before_bytes), (new, &row.after_bytes)] {
        if file == DBF && source.files[file][base] == b'*' {
            if bytes.is_some() {
                return false;
            }
        } else if bytes.as_ref().and_then(|vals| vals.get(field)) != Some(&hex(&source.files[file][from..from + len])) {
            return false;
        }
    }
    true
}

#[test]
fn every_byte_in_a_batch_of_changes_is_reported() {
    let mut seed = Seed(0x1994_1231);
    let rules = vec![
        allow(DBF, SideKind::Header),
        allow(FIXED, SideKind::Header),
        allow("SAMPLE.DBT", SideKind::Memo),
        allow("SAMPLE.IDX", SideKind::Index),
        allow("COUNT.DAT", SideKind::Counter),
    ];
    let mut compared = 0;
    let mut reported = 0;
    let mut seen = BTreeSet::new();
    for _ in 0..128 {
        let (mut source, rows, _) = seed.sample();
        if let Some(i) = rows.iter().position(|row| !row.deleted) {
            source.files.get_mut(DBF).expect("table")[130 + i * 20 + 19] = b'1';
        }
        let before = read_book(&source).expect("generated book");
        let mut places: Vec<_> = source.files.iter().flat_map(|(file, data)| (0..data.len()).map(move |at| (file.as_str(), at))).collect();
        for _ in 0..96 {
            let mut changed = source.clone();
            let count = 1 + (seed.next() >> 30) as usize;
            // Draw without replacement so two writes cannot cancel each other.
            for i in 0..count {
                let pick = i + seed.next() as usize % (places.len() - i);
                places.swap(i, pick);
                let (file, at) = places[i];
                changed.files.get_mut(file).expect("file")[at] ^= (seed.next() % 255 + 1) as u8;
            }
            let Ok(after) = read_book(&changed) else { continue };
            compared += 1;
            let diff = compare(&before, &after, &rules);
            for &(file, at) in &places[..count] {
                assert!(covered(&diff, file, at, &source, &changed), "missing {file} byte {at} in {:?}: {diff:?}", &places[..count]);
                if diff.refused.is_empty() {
                    reported += 1;
                    seen.insert((file.to_owned(), count));
                }
            }
        }
    }
    eprintln!("{compared} batches reached compare, {reported} bytes reported in batches without refusals");
    assert!(compared >= 5000 && reported >= 5000);
    assert_eq!(seen.len(), 5 * 4, "each file with each batch size: {seen:?}");
}
