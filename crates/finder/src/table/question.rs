use super::{Choice, Question, Table};
use std::collections::BTreeSet;

// Fixed public words. Never use bytes copied from a record or a screen.
const PROBES: &[&[u8]] = &[
    b"n\x84o",                   // não, 860
    b"s\xd5ra",                  // sıra, 850
    b"\x8c\xae\xe1\xaa\xa2\xa0", // Москва, 866
    b"\x9d\xa2d\xab",            // Łódź, 852
    b"sm\x9br",                  // smør, 850
    b"\xeb\xc9\xa7\xd7",         // Київ, KOI8-U
    b"\x8a\xa8\xf9\xa2",         // Київ, 1125
];

impl Question {
    /// Pick the word with the most distinct pictures. Identical pictures
    /// leave a tie, so a person can still have more than one table left.
    pub(super) fn new(tables: Vec<Table>) -> Self {
        let pictures = |t: Table, bytes: &[u8]| bytes.iter().map(|&b| t.picture(b)).collect::<Vec<_>>();
        let mut bytes = PROBES[0];
        let mut best = 0;
        for probe in PROBES {
            let distinct = tables.iter().map(|&t| pictures(t, probe)).collect::<BTreeSet<_>>().len();
            if distinct > best {
                best = distinct;
                bytes = probe;
            }
        }
        let choices = tables.into_iter().map(|table| Choice { table, pictures: pictures(table, bytes) }).collect();
        Self { bytes, choices }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::table::{Answer, Evidence};

    #[test]
    fn both_can_store_a_letter_but_at_different_bytes() {
        let tables = ["cp850", "cp860"].map(|name| Table::by_name(name).expect("table"));
        let answer = Answer::Ask { question: Question::new(tables.to_vec()), evidence: Evidence::default() };
        assert_eq!(answer.allowed_byte('ç', "çã"), Some(0x87));
        assert_eq!(answer.allowed_byte('ã', "çã"), None);
    }

    #[test]
    fn a_question_separates_every_pair() {
        let tables: Vec<_> = Table::names().filter_map(Table::by_name).collect();
        assert!(tables.len() > 1);
        for (i, &left) in tables.iter().enumerate() {
            for &right in &tables[..i] {
                let q = Question::new(vec![left, right]);
                assert_ne!(q.choices[0].pictures, q.choices[1].pictures, "{} and {}", left.name(), right.name());
            }
        }
    }
}
