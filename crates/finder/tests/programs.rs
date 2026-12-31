use contract::{BookSource, BookTable, ProgramManifest, Reader, TextRule};
use finder::table::{Answer, PORTUGUESE, Samples, find};
use std::fs;
use std::path::Path;
use text::Table;

fn book(program: &str) -> BookSource {
    let dir = Path::new("../../programs").join(program);
    let manifest: ProgramManifest = contract::read(&fs::read_to_string(dir.join("manifest.json")).expect("manifest")).expect("program");
    let files = manifest.book_files.into_iter().map(|name| {
        let data = fs::read(dir.join("book").join(&name)).expect("book file");
        (name, data)
    });
    let mut source = BookSource { files: files.collect(), tables: manifest.tables, storage_table: String::new() };
    // The manifest only maps the form's table. Open the other DBFs too,
    // using the first field as the key as in the DBF compatibility test.
    for (file, data) in &source.files {
        if file.ends_with(".DBF") && !source.tables.iter().any(|t| t.file == *file) {
            let key_column = std::str::from_utf8(&data[32..43]).expect("column name").trim_end_matches(['\0', ' ']).to_owned();
            source.tables.push(BookTable { file: file.clone(), reader: Reader::Dbf, key_column, layout: None });
        }
    }
    source
}

#[test]
fn two_brazilian_programs_two_tables() {
    let source: Vec<_> = fs::read_dir("../../programs/sccv/source")
        .expect("source")
        .map(|entry| fs::read(entry.expect("entry").path()).expect("source text"))
        .collect();
    let files: Vec<_> = source.iter().map(Vec::as_slice).collect();
    let help: &[&[u8]] = &[include_bytes!("../../../programs/camera3/files/CAM3.HLP")];
    for (program, text, count) in [("sccv", files.as_slice(), 6), ("camera3", help, 9)] {
        let samples = Samples { book: Some(book(program)), help: text, ..Samples::default() };
        let Answer::Proven { table, evidence } = find(samples, PORTUGUESE) else { panic!("expected words in {program}") };
        assert_eq!(table.name(), "cp860");
        assert_eq!((evidence.records, evidence.help, evidence.screens), (0, count, 0));
    }

    // Only W1's report is checked in for fluxo-caixa. It compared two tables.
    // These counts are not inputs to the finder and cannot prove a unique page.
    let report: serde_json::Value = serde_json::from_str(include_str!("../../text/gen/counts.json")).expect("W1 counts");
    let fluxo = &report["fluxo-caixa"];
    for word in ["não", "Descrição"] {
        assert!(fluxo["cp850"][word].as_u64().expect("count") > 0);
        assert_eq!(fluxo["cp860"][word], 0);
    }
    // Controlled spelling from W1. No original fluxo-caixa bytes are present.
    let Answer::Ask { question, .. } = find(Samples { help: &[b"n\xc6o Descri\x87\xc6o"], ..Samples::default() }, PORTUGUESE) else {
        panic!("the Portuguese words alone cannot pick 850")
    };
    let names: Vec<_> = question.choices.iter().map(|c| c.table.name()).collect();
    assert_eq!(names, ["cp850", "cp857", "cp858"]);
}

#[test]
fn mark_zero_means_ask() {
    let mut total = 0;
    for program in ["sccv", "camera3"] {
        let source = book(program);
        for (name, bytes) in &source.files {
            if name.ends_with(".DBF") {
                total += 1;
                assert_eq!(bytes[29], 0);
            }
        }
        let Answer::Ask { question, evidence } = find(Samples { book: Some(source), ..Samples::default() }, PORTUGUESE) else {
            panic!("book alone is undecided")
        };
        assert!(evidence.marks.is_empty());
        assert_eq!(question.choices.len(), Table::names().count());
    }
    assert_eq!(total, 30);
}

#[test]
fn tables_that_agree_need_no_question() {
    let example: serde_json::Value =
        serde_json::from_str(include_str!("../../../packages/contract/recorded/shapes/text-rule.json")).expect("recorded rule");
    let rule: TextRule = contract::read(&example["value"].to_string()).expect("rule");
    let answer = find(Samples { help: &[b"n\xc6o"], ..Samples::default() }, PORTUGUESE);
    assert_eq!(answer.allowed_byte('A', &rule.proven_letters), Some(b'A'));
    assert_eq!(answer.allowed_byte('ã', &rule.proven_letters), None);
    assert_eq!(answer.allowed_byte('ã', "ã"), Some(0xc6));
    assert_eq!(answer.allowed_byte('ı', "ı"), None);
    assert_eq!(answer.allowed_byte('€', "€"), None);
    let answer = find(Samples { help: &[b"plain"], ..Samples::default() }, PORTUGUESE);
    assert_eq!(answer.allowed_byte('ã', "ã"), None);
    assert_eq!(answer.allowed_byte('A', "A"), Some(b'A'));
}
