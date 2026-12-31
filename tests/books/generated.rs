//! Write invented sample records without calling the readers' encoding code.
use super::{compare, read_book, sample::*};
use contract::{BookSource, Row, SideKind};

#[path = "mutations.rs"]
mod mutations;

struct Seed(u32);

impl Seed {
    fn next(&mut self) -> u32 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        self.0
    }

    fn sample(&mut self) -> (BookSource, Vec<Row>, Vec<Row>) {
        let mut book = mixed();
        let count = self.next() % 15;
        let mut dbf_rows = Vec::new();
        let mut fixed_rows = Vec::new();
        let dbf = book.files.get_mut(DBF).expect("sample");
        dbf.truncate(130);
        dbf[4..8].copy_from_slice(&count.to_le_bytes());
        let mut fixed = b"HD".to_vec();
        for number in 1..=count {
            let key = (self.next() % 1000) as i16;
            let name = format!("S{:05}", self.next() % 100000);
            let deleted = self.next() % 5 == 1;
            let id = format!("{key:>3}");
            dbf.push(if deleted { b'*' } else { b' ' });
            dbf.extend(id.bytes());
            dbf.extend(name.bytes());
            dbf.extend([b' '; 10]);
            fixed.extend(key.to_le_bytes());
            fixed.push(self.next() as u8);
            fixed.extend(name.bytes());
            fixed.push(self.next() as u8);
            let mut row = Row {
                number,
                key: key.to_string(),
                deleted: false,
                values: [("ID".into(), key.to_string()), ("NAME".into(), name.clone())].into(),
                bytes: [("ID".into(), hex(&key.to_le_bytes())), ("NAME".into(), hex(name.as_bytes()))].into(),
            };
            fixed_rows.push(row.clone());
            row.deleted = deleted;
            if deleted {
                row.bytes.insert("NOTE".into(), hex(&[b' '; 10]));
            } else {
                row.values.insert("NOTE".into(), String::new());
                row.bytes.insert("NOTE".into(), String::new());
            }
            row.bytes.insert("ID".into(), hex(id.as_bytes()));
            dbf_rows.push(row);
        }
        if self.next() & 1 == 0 {
            dbf.push(26);
        }
        book.files.insert(FIXED.into(), fixed);
        (book, dbf_rows, fixed_rows)
    }
}

fn hex(raw: &[u8]) -> String {
    raw.iter().map(|b| format!("{b:02x}")).collect()
}

#[test]
fn seeded_tables_round_trip() {
    let mut seed = Seed(1994);
    for _ in 0..128 {
        let (source, dbf, fixed) = seed.sample();
        let folder = read_book(&source).expect("generated sample");
        assert_eq!(folder.files, source.files);
        assert_eq!(folder.tables.len(), 2);
        assert_eq!(folder.tables[0].rows, dbf);
        assert_eq!(folder.tables[1].rows, fixed);
    }
}

#[test]
fn seeded_byte_changes_have_a_place() {
    let mut seed = Seed(2026);
    let rules = vec![allow(DBF, SideKind::Header), allow(FIXED, SideKind::Header)];
    let mut seen = 0;
    for _ in 0..64 {
        let (source, _, _) = seed.sample();
        let before = read_book(&source).expect("sample");
        for (file, start, width) in [(DBF, 130, 20), (FIXED, 2, 10)] {
            for _ in 0..16 {
                let mut changed = source.clone();
                let data = changed.files.get_mut(file).expect("table");
                let at = seed.next() as usize % data.len();
                data[at] ^= (seed.next() % 255 + 1) as u8;
                let Ok(after) = read_book(&changed) else { continue };
                seen += 1;
                let diff = compare(&before, &after, &rules);
                if diff.refused.iter().any(|r| r.file == file && !r.why.is_empty()) {
                    continue;
                }
                if at < start {
                    assert!(diff.side.iter().any(|s| s.file == file && (s.at..s.at + s.len).contains(&(at as u64))));
                } else {
                    let i = (at - start) / width;
                    // A memo that only moved has the same bytes. Its row must still be listed.
                    let moved = file == DBF && (at - start) % width >= 10;
                    let rows = diff.changed.iter().chain(&diff.added).chain(&diff.deleted);
                    assert!(
                        rows.into_iter()
                            .any(|r| r.file == file && r.row_number as usize == i + 1 && (moved || r.before_bytes != r.after_bytes)),
                        "unreported {file} byte {at}"
                    );
                }
            }
        }
    }
    assert!(seen > 1000, "only {seen} mutations reached compare");
}
