use contract::{BookSource, BookTable, Reader};
use finder::table::{Answer, PORTUGUESE, Samples, find};
use text::Table;

// One text field and two rows. The second row is deleted.
fn sample(version: u8, mark: u8, live: &[u8; 8]) -> BookSource {
    let mut bytes = vec![0; 65];
    bytes[0] = version;
    bytes[4] = 2;
    bytes[8] = 65;
    bytes[10] = 9;
    bytes[29] = mark;
    bytes[32] = b'K';
    bytes[43] = b'C';
    bytes[48] = 8;
    bytes[64] = 13;
    bytes.push(b' ');
    bytes.extend(live);
    bytes.extend(b"*n\xc6o     ");
    BookSource {
        files: [("TEST.DBF".into(), bytes)].into(),
        tables: vec![BookTable { file: "TEST.DBF".into(), reader: Reader::Dbf, key_column: "K".into(), layout: None }],
        storage_table: "cp850".into(),
    }
}

#[test]
fn only_a_hint_in_a_header_that_uses_it() {
    for (version, mark, expected) in [(0xf5, 0, vec![]), (0xf5, 2, vec![2]), (0x83, 2, vec![])] {
        let book = Some(sample(version, mark, b"        "));
        let Answer::Ask { question, evidence } = find(Samples { book, ..Samples::default() }, PORTUGUESE) else {
            panic!("a mark cannot prove a table")
        };
        assert_eq!(evidence.marks, expected);
        assert_eq!(question.choices.len(), Table::names().count());
        assert_eq!(evidence.records, 0);
    }
}

#[test]
fn only_live_fields_and_whole_words_count() {
    let book = Some(sample(0xf5, 2, b"n\x84o     "));
    let samples = Samples { book, help: &[b"xn\xc6o n\xc6os", b"n\xc6", b"o"], screens: &[b"n\x84o!"], ..Samples::default() };
    let Answer::Proven { table, evidence } = find(samples, PORTUGUESE) else { panic!("expected agreement") };
    assert_eq!(table.name(), "cp860");
    assert_eq!(evidence.marks, [2]);
    assert_eq!((evidence.records, evidence.help, evidence.screens), (1, 0, 1));
}

#[test]
fn rows_do_not_join_into_words() {
    let mut frame = [b' '; 160];
    frame[78..81].copy_from_slice(b"n\x84o");
    let Answer::Ask { question, .. } = find(Samples { screens: &[&frame], ..Samples::default() }, PORTUGUESE) else {
        panic!("word crosses two rows")
    };
    assert_eq!(question.choices.len(), Table::names().count());
}

#[test]
fn same_public_word_for_every_candidate() {
    let book = Some(sample(3, 0, b"n\xc6o     "));
    let Answer::Ask { question, evidence } = find(Samples { book, ..Samples::default() }, PORTUGUESE) else { panic!("shared spelling") };
    assert_eq!(evidence.records, 1);
    assert_eq!(question.choices.len(), 3);
    assert_eq!(question.bytes, b"s\xd5ra");
    for choice in &question.choices {
        let expected: Vec<_> = question.bytes.iter().map(|&b| choice.table.picture(b)).collect();
        assert_eq!(choice.pictures, expected);
    }
    assert_ne!(question.choices[0].pictures, question.choices[2].pictures);
}

#[test]
fn borders_then_loaded_font_or_page() {
    let Answer::Ask { question, .. } = find(Samples { borders: &[0xb3, 0xc6], ..Samples::default() }, PORTUGUESE) else {
        panic!("several tables draw this border")
    };
    assert!(question.choices.iter().any(|c| c.table.name() == "cp860"));
    assert!(!question.choices.iter().any(|c| c.table.name() == "cp850"));
    let partial = Samples { help: &[b"n\xc6o"], borders: &[0xb3], font: &[(0xd5, 'ı')], ..Samples::default() };
    let Answer::Proven { table, evidence } = find(partial, PORTUGUESE) else { panic!("font distinguishes 850") };
    assert_eq!(table.name(), "cp850");
    assert_eq!((evidence.help, evidence.borders, evidence.glyphs), (1, 1, 1));
    let loaded = Table::by_name("cp858");
    let Answer::Proven { table, evidence } = find(Samples { loaded, ..Samples::default() }, PORTUGUESE) else {
        panic!("observed page load")
    };
    assert_eq!(table.name(), "cp858");
    assert_eq!(evidence.loaded, loaded);
}

#[test]
fn words_can_distinguish_850_and_other_languages() {
    // Controlled input. The dotless i is at a different byte in 857 and absent in 858.
    let samples = Samples { screens: &[b"s\xd5ra"], ..Samples::default() };
    let Answer::Proven { table, .. } = find(samples, &["sıra"]) else { panic!("distinct spelling") };
    assert_eq!(table.name(), "cp850");
    let samples = Samples { help: &[b"\x8c\xae\xe1\xaa\xa2\xa0"], ..Samples::default() };
    let Answer::Ask { question, .. } = find(samples, &["Москва"]) else { panic!("shared Cyrillic spelling") };
    assert!(question.choices.iter().any(|c| c.table.name() == "cp866"));
    assert!(!question.choices.iter().any(|c| c.table.name() == "cp860"));
}

#[test]
fn no_evidence_or_conflict_blocks_typing() {
    let mut broken = sample(3, 0, b"        ");
    broken.files.get_mut("TEST.DBF").expect("file").truncate(40);
    for samples in [
        Samples::default(),
        Samples { book: Some(broken), help: &[b"n\x84o"], ..Samples::default() },
        Samples { help: &[b"n\x84o n\x84o"], screens: &[b"n\xc6o"], ..Samples::default() },
        Samples { help: &[b"n\xc6o"], borders: &[0xc6], ..Samples::default() },
        Samples { help: &[b"n\x84o"], loaded: Table::by_name("cp850"), ..Samples::default() },
    ] {
        let answer = find(samples, PORTUGUESE);
        assert!(matches!(answer, Answer::Unknown));
        assert_eq!(answer.allowed_byte('A', "A"), None);
    }
}

#[test]
fn fixed_text_ends_at_its_terminator() {
    ends_after_the_first_word("text-nul", b"n\x84o\0n\xc6o\0");
}

#[test]
fn text_with_a_length_ends_where_it_says() {
    ends_after_the_first_word("text-len", b"\x03n\x84o\0n\xc6o");
    ends_after_the_first_word("text-len", b"\x03n\x84o n\xc6o");
}

fn ends_after_the_first_word(kind: &str, raw: &[u8; 8]) {
    let layout = contract::FixedLayout {
        record_bytes: 8,
        header_bytes: 0,
        columns: vec![contract::FixedColumn { name: "K".into(), at: 0, len: 8, kind: kind.into(), places: None }],
    };
    let book = BookSource {
        files: [("TEST.DAT".into(), raw.to_vec())].into(),
        tables: vec![BookTable { file: "TEST.DAT".into(), reader: Reader::Fixed, key_column: "K".into(), layout: Some(layout) }],
        storage_table: String::new(),
    };
    let answer = find(Samples { book: Some(book), ..Samples::default() }, PORTUGUESE);
    assert_eq!(answer.allowed_byte('ã', ""), None);
    assert_eq!(answer.allowed_byte('ã', "ã"), Some(0x84));
    let Answer::Proven { table, evidence } = answer else { panic!("one live spelling") };
    assert_eq!(table.name(), "cp860");
    assert_eq!(evidence.records, 1);
}
