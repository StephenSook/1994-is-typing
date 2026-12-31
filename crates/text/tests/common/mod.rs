use contract::{LetterMap, LetterOrder, LetterProof};
use text::Table;

pub fn map(name: &str) -> LetterMap {
    LetterMap {
        table: name.into(),
        table_sha: Table::by_name(name).expect("registered table").sha_hex(),
        proof: LetterProof::Words,
        evidence_id: None,
        order: LetterOrder::Logical,
        shaped: false,
    }
}
