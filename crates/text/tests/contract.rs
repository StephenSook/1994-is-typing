//! The examples both of us build on must name the table as it really is.
#![allow(clippy::expect_used)]

#[test]
fn the_recorded_examples_carry_the_measured_hash() {
    let table = text::Table::by_name("cp860").expect("table");
    for example in [
        include_str!("../../../packages/contract/recorded/shapes/letter-map.json"),
        include_str!("../../../packages/contract/recorded/shapes/form-map.json"),
        include_str!("../../../packages/contract/recorded/shapes/text-rule.json"),
    ] {
        let hashes: Vec<&str> = example.split("\"tableSha\": \"").skip(1).map(|rest| &rest[..64]).collect();
        assert!(!hashes.is_empty());
        assert!(hashes.iter().all(|h| *h == table.sha_hex()), "{hashes:?}");
    }
}
