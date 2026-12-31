use std::collections::{BTreeMap, BTreeSet};
use text::Table;

/// Index the public vocabulary once. The same bytes may spell different
/// known words in two tables. Keep both interpretations in that case.
pub(super) struct Words(BTreeMap<Vec<u8>, BTreeSet<&'static str>>);

impl Words {
    pub fn new(words: &[&str], tables: &[Table]) -> Self {
        let mut index = BTreeMap::<_, BTreeSet<_>>::new();
        for table in tables {
            for word in words {
                let bytes: Option<Vec<_>> = word.chars().map(|c| table.byte(c)).collect();
                if let Some(bytes) = bytes.filter(|b| !b.is_empty() && !b.is_ascii()) {
                    index.entry(bytes).or_default().insert(table.name());
                }
            }
        }
        Self(index)
    }

    /// Never take a majority vote. All observed spellings must fit one table.
    pub fn narrow(&self, bytes: &[u8], tables: &mut Vec<Table>) -> usize {
        let mut matches = 0;
        for token in bytes.split(|b| b.is_ascii() && !b.is_ascii_alphanumeric() && *b != b'_') {
            if let Some(names) = self.0.get(token) {
                tables.retain(|t| names.contains(t.name()));
                matches += 1;
            }
        }
        matches
    }
}
