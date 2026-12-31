use text::{Table, count_words, tables_for_box_lines, telling_box_bytes};

fn candidates() -> [Table; 2] {
    ["cp850", "cp860"].map(|name| Table::by_name(name).expect("table"))
}

#[test]
fn shared_box_lines_decide_nothing() {
    let tables = candidates();
    let shared: Vec<_> = (0xb0..=0xdf).filter(|&b| tables[0].picture(b) == tables[1].picture(b)).collect();
    assert_eq!(shared.len(), 28);
    assert!(shared.contains(&0xb3));
    assert_eq!(tables_for_box_lines(&shared, &tables), tables);
    assert_eq!(tables_for_box_lines(&[], &tables), tables);
}

#[test]
fn telling_box_bytes_remove_a_table() {
    let [a, b] = candidates();
    let telling = telling_box_bytes(a, b);
    assert_eq!(telling.len(), 20);
    assert_eq!(telling, telling_box_bytes(b, a));
    assert!(telling.contains(&0xc6));
    for byte in telling {
        assert_eq!(tables_for_box_lines(&[0xb3, byte], &[a, b]), [b], "{byte:02x}");
    }
    assert!(tables_for_box_lines(b"A", &[a, b]).is_empty());
}

#[test]
fn word_counts_keep_the_two_encodings_apart() {
    let tables = candidates();
    let bytes = b"\xffn\x84on\x84o\0n\xc6o\x00DESCRI\x80\x8eO";
    let counts = count_words(bytes, &["não", "DESCRIÇÃO", "Descrição", "ł", ""], &tables);
    assert_eq!(counts["cp860"]["não"], 2);
    assert_eq!(counts["cp850"]["não"], 1);
    assert_eq!(counts["cp860"]["DESCRIÇÃO"], 1);
    assert_eq!(counts["cp850"]["DESCRIÇÃO"], 0);
    assert_eq!(counts["cp860"]["Descrição"], 0);
    assert_eq!(counts["cp860"]["ł"], 0);
    assert_eq!(counts["cp860"][""], 0);
    assert_eq!(count_words(b"aaaaa", &["aa"], &tables)["cp850"]["aa"], 2);
}
