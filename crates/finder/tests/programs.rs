use contract::{BookSource, BookTable, ProgramManifest, Reader, TextRule};
use finder::table::{Answer, PORTUGUESE, Samples, find};
use std::fs;
use std::path::Path;
use text::Table;

/// The printer list of fluxo-caixa. Its third row was broken when we got it: it starts with 1A.
const BROKEN: &str = "IMPRESS.DBF";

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
        if file.ends_with(".DBF") && file != BROKEN && !source.tables.iter().any(|t| t.file == *file) {
            let key_column = data[32..43].split(|b| *b == 0).next().expect("column name"); // what stands after the zero is left over
            let key_column = std::str::from_utf8(key_column).expect("column name").trim_end().to_owned();
            source.tables.push(BookTable { file: file.clone(), reader: Reader::Dbf, key_column, layout: None });
        }
    }
    source
}

/// Every source file of a program, as it came.
fn source(program: &str) -> Vec<Vec<u8>> {
    let dir = Path::new("../../programs").join(program).join("source");
    fs::read_dir(dir).expect("source").map(|entry| fs::read(entry.expect("entry").path()).expect("source text")).collect()
}

#[test]
fn two_brazilian_programs_two_tables() {
    let sccv = source("sccv");
    let sccv: Vec<_> = sccv.iter().map(Vec::as_slice).collect();
    let camera3: &[&[u8]] = &[include_bytes!("../../../programs/camera3/files/CAM3.HLP")];
    for (program, text, count) in [("sccv", sccv.as_slice(), 12), ("camera3", camera3, 12)] {
        let samples = Samples { book: Some(book(program)), help: text, ..Samples::default() };
        let Answer::Proven { table, evidence } = find(samples, PORTUGUESE) else { panic!("expected words in {program}") };
        assert_eq!(table.name(), "cp860");
        assert_eq!((evidence.records, evidence.help, evidence.screens), (0, count, 0));
    }

    let mut printers = book("fluxo");
    printers.tables.push(BookTable { file: BROKEN.into(), reader: Reader::Dbf, key_column: "CODI_IMP".into(), layout: None });
    assert!(matches!(find(Samples { book: Some(printers), ..Samples::default() }, PORTUGUESE), Answer::Unknown));

    // The third one is from the same country and uses another table.
    let fluxo = source("fluxo");
    let fluxo: Vec<_> = fluxo.iter().map(Vec::as_slice).collect();
    let real = |words| find(Samples { book: Some(book("fluxo")), help: &fluxo, ..Samples::default() }, words);
    let left = |answer: &Answer| match answer {
        Answer::Ask { question, .. } => question.choices.iter().map(|c| c.table.name()).collect::<Vec<_>>(),
        _ => panic!("expected a question"),
    };
    // The sign in "N\u{ba}" rules out 857. Without that word 857 stays.
    assert_eq!(left(&real(&PORTUGUESE[..PORTUGUESE.len() - 1])), ["cp850", "cp857", "cp858"]);
    let answer = real(PORTUGUESE);
    assert_eq!(left(&answer), ["cp850", "cp858"]);
    let Answer::Ask { evidence, .. } = &answer else { unreachable!() };
    assert_eq!((evidence.records, evidence.help, evidence.screens), (0, 28, 0));

    // 850 and 858 differ in one byte, D5, and Portuguese never uses it. So every letter it needs has one byte.
    let [a, b] = ["cp850", "cp858"].map(|name| Table::by_name(name).expect("table"));
    let differ: Vec<u8> = (0..=255).filter(|&byte| a.picture(byte) != b.picture(byte)).collect();
    assert_eq!(differ, [0xd5]);
    let letters = "\u{c1}\u{c0}\u{c2}\u{c3}\u{c9}\u{ca}\u{cd}\u{d3}\u{d4}\u{d5}\u{da}\u{dc}\u{c7}\u{ba}";
    for letter in letters.chars() {
        assert!(answer.allowed_byte(letter, letters).is_some(), "{letter}");
    }
    assert_eq!(answer.allowed_byte('\u{20ac}', "\u{20ac}"), None);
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
