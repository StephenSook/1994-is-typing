use serde_json::{Value, json};
use watch::Rules;

fn ask(rules: &Rules, question: Value) -> Result<Value, String> {
    rules.ask(&question.to_string()).map(|a| serde_json::from_str(&a).expect("JSON"))
}

/// A table with one text column and one row.
fn table() -> Vec<u8> {
    let mut b = vec![0; 65];
    (b[0], b[1], b[2], b[3], b[4], b[8], b[10]) = (3, 126, 12, 31, 1, 65, 9);
    (b[32], b[43], b[48], b[64]) = (b'K', b'C', 8, 13);
    b.extend(b" SAMPLE  \x1a");
    b
}

#[test]
fn only_a_table_that_the_reader_opens_has_columns() {
    let (good, cut) = (table(), &table()[..70]);
    let mut rules = Rules::default();
    let list = json!(["cp437", [["a.dbf", good.len()], ["B.DBF", cut.len()]]]).to_string();
    rules.keep("t", &list, &[&good, cut].concat()).expect("kept");
    let columns = |file| ask(&rules, json!({ "op": "columns", "folder": "t", "file": file }));
    assert_eq!(columns("A.DBF").expect("a table")["columns"][0]["name"], "K");
    assert_eq!(columns("B.DBF"), Err("the table cannot be read".into()));
    assert!(rules.keep("t", &list, &good).is_err(), "fewer bytes than the list names");
    assert!(rules.keep("t", r#"["cp437", [["A", 1], ["a", 1]]]"#, b"12").is_err(), "two files with one name");
    rules.forget("t");
    assert!(ask(&rules, json!({ "op": "columns", "folder": "t", "file": "A.DBF" })).is_err());
}

#[test]
fn a_text_has_bytes_only_when_every_letter_has_one() {
    let encode = |text| ask(&Rules::default(), json!({ "op": "encode", "table": "cp860", "text": text })).expect("an answer");
    assert_eq!(encode("nã"), json!([0x6e, 0x84]));
    assert_eq!(encode("nЖ"), Value::Null);
    assert!(ask(&Rules::default(), json!({ "op": "encode", "table": "cp1", "text": "n" })).is_err());
}

/// The page carries a built copy of these rules. When a rule changes and the copy does not, the page would decide by the old one.
#[test]
fn the_page_has_the_rules_of_this_source() {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let out =
        std::process::Command::new("python3").args(["-B", "crates/watch/pack.py", "check"]).current_dir(root).output().expect("python3");
    assert!(out.status.success(), "run python3 crates/watch/pack.py: {}", String::from_utf8_lossy(&out.stderr));
}
