use book::{Book, read_book};
use contract::{BookSource, BookTable, FileProblem, FixedColumn, FixedLayout, Reader};
use fixed::Fixed;

fn sample(kind: &str, places: Option<u8>, raw: &[u8]) -> BookSource {
    let len = raw.len() as u32;
    let layout = FixedLayout {
        record_bytes: len + 6,
        header_bytes: 1,
        columns: vec![
            FixedColumn { name: "NAME".into(), kind: "text".into(), at: 0, len: 6, places: None },
            FixedColumn { name: "PRICE".into(), kind: kind.into(), at: 6, len, places },
        ],
    };
    BookSource {
        files: [("ITEM.DAT".into(), [&b"Hsample"[..], raw].concat())].into(),
        tables: vec![BookTable { file: "ITEM.DAT".into(), reader: Reader::Fixed, key_column: "NAME".into(), layout: Some(layout) }],
        storage_table: "cp860".into(),
    }
}

fn amount(kind: &str, places: u8, bytes: &[u8]) -> String {
    let source = sample(kind, Some(places), bytes);
    let folder = Fixed::read(&source).expect("sample");
    assert_eq!(read_book(&source).expect("dispatcher"), folder);
    let row = &folder.tables[0].rows[0];
    assert_eq!(row.key, "sample");
    assert_eq!(row.bytes["PRICE"], bytes.iter().map(|b| format!("{b:02x}")).collect::<String>());
    row.values["PRICE"].clone()
}

#[test]
fn unknown_number_type_is_refused() {
    for n in [-40000i64, 1250, 1234500] {
        assert_eq!(amount("currency-i64-le", 4, &n.to_le_bytes()), format!("{:.4}", n as f64 / 10000.));
    }
    let mut source = sample("money", Some(4), &[0; 8]);
    source.files.get_mut("ITEM.DAT").expect("data").truncate(1);
    assert_eq!(Fixed::read(&source).expect_err("unsupported").code, FileProblem::UnknownType);
}

#[test]
fn fixed_numbers_use_plain_decimal() {
    assert_eq!(amount("i16-le", 0, &i16::MIN.to_le_bytes()), "-32768");
    assert_eq!(amount("i32-le", 2, &i32::MAX.to_le_bytes()), "2147483647.00");
    assert_eq!(amount("f32-le", 2, &(-0.5f32).to_le_bytes()), "-0.50");
    assert_eq!(amount("f64-le", 3, &12345.125f64.to_le_bytes()), "12345.125");
    assert_eq!(amount("bcd", 2, &[0x01, 0x23]), "1.23");
    assert_eq!(amount("bcd", 2, &[0x12, 0x3d]), "-1.23");
    assert_eq!(amount("currency-i64-le", 4, &i64::MIN.to_le_bytes()), "-922337203685477.5808");
    assert_eq!(amount("currency-i64-le", 2, &12300i64.to_le_bytes()), "1.23");
    assert_eq!(amount("mbf32", 2, &[0, 0, 0xa0, 129]), "-1.25");
    assert_eq!(amount("mbf64", 3, &[0, 0, 0, 0, 0, 0, 0x40, 130]), "3.000");
    assert_eq!(amount("mbf64", 0, &[1, 0, 0, 0, 0, 0, 0, 184]), "36028797018963969");
    assert_eq!(amount("mbf32", 2, &[0; 4]), "0.00");
}

#[test]
fn refuses_even_one_lost_bit() {
    for source in [
        sample("currency-i64-le", Some(2), &1i64.to_le_bytes()),
        sample("f32-le", Some(2), &0.1f32.to_le_bytes()),
        sample("f64-le", Some(2), &0.1f64.to_le_bytes()),
        sample("f64-le", Some(5), &f64::INFINITY.to_le_bytes()),
        sample("mbf64", Some(2), &[1, 0, 0, 0, 0, 0, 0, 129]),
        sample("bcd", Some(1), &[0xfa]),
    ] {
        let e = read_book(&source).expect_err("not exact");
        assert_eq!(e.at, Some(7));
        assert!(!e.detail.is_empty());
    }
}

#[test]
fn nul_stops_text_but_keeps_bytes() {
    assert_eq!(amount("text-nul", 0, b"n\x84o \x00x"), "n\u{e3}o");
    let source = sample("text", None, b"n\x84o \x00x");
    let row = &read_book(&source).expect("the book opens").tables[0].rows[0];
    let (name, bytes) = row.bytes.iter().find(|(_, b)| b.contains("00")).expect("the text column");
    assert_eq!(row.values.get(name), None, "a control byte is not guessed");
    assert_eq!(bytes, "6e846f200078");
}

#[test]
fn text_with_its_length_in_front() {
    assert_eq!(amount("text-len", 0, b"\x04n\x84o xy"), "n\u{e3}o ");
    assert_eq!(amount("text-len", 0, b"\x06n\x84o xy"), "n\u{e3}o xy");
    assert_eq!(amount("text-len", 0, &[0; 4]), "");
    // One letter more than the column has. The bytes stay, the value is not guessed.
    let source = sample("text-len", None, b"\x07n\x84o xy");
    let row = &read_book(&source).expect("the book opens").tables[0].rows[0];
    assert_eq!(row.values.get("PRICE"), None);
    assert_eq!(row.bytes["PRICE"], "076e846f207879");
}

#[test]
fn bounds_are_checked_before_slicing() {
    for at in [0, 7, u32::MAX] {
        let mut source = sample("i16-le", None, &[0, 1]);
        source.tables[0].layout.as_mut().expect("layout").columns[1].at = at;
        assert_eq!(read_book(&source).expect_err("bad layout").code, FileProblem::NoLayout);
    }
    let mut source = sample("i16-le", None, &[1, 2]);
    source.files.get_mut("ITEM.DAT").expect("table").pop();
    let e = read_book(&source).expect_err("truncated");
    assert_eq!((e.code, e.at), (FileProblem::CutShort, Some(8)));
}

#[test]
fn digits_are_right_aligned_and_have_an_implied_point() {
    assert_eq!(amount("digits", 2, b"    450"), "4.50");
    assert_eq!(amount("digits", 2, b"      0"), "0.00");
    assert_eq!(amount("digits", 3, b" 7"), "0.007");
    assert_eq!(amount("digits", 0, b"1234567890123456789012345"), "1234567890123456789012345");
}

/// Nobody wrote a number there. It is not the number 0.
#[test]
fn digits_of_only_spaces_are_empty() {
    assert_eq!(amount("digits", 2, b"       "), "");
}

#[test]
fn digits_refuse_bad_fill_and_signs() {
    for raw in [b"  1 ".as_slice(), b" 1 2", b"1.23", b"  -1", b"  +1", b"  01", b"   \t", b"\t123", b"\x00123", b"\xff123"] {
        let e = read_book(&sample("digits", Some(2), raw)).expect_err("bad price");
        assert_eq!(e.at, Some(7), "{raw:?}");
    }
}

#[test]
fn u8_is_one_unsigned_byte() {
    for n in [0, 127, 128, 255] {
        assert_eq!(amount("u8", 0, &[n]), n.to_string());
    }
    for source in [sample("u8", None, &[1, 2]), sample("u8", Some(1), &[1])] {
        assert_eq!(read_book(&source).expect_err("bad byte layout").code, FileProblem::NoLayout);
    }
}

/// One letter and one byte in each record: a small file with more rows than a computer should build.
#[test]
fn a_million_tiny_records_are_refused() {
    let mut source = sample("u8", None, &[1]);
    let layout = source.tables[0].layout.as_mut().expect("layout");
    (layout.record_bytes, layout.columns[0].len, layout.columns[1].at) = (2, 1, 1);
    for (rows, good) in [(400_000, true), (1_000_000, false)] {
        source.files.insert("ITEM.DAT".into(), [&b"H"[..], &b"A1".repeat(rows)].concat());
        match Fixed::read(&source) {
            Ok(folder) => assert!(good && folder.tables[0].rows.len() == rows),
            Err(why) => assert!(!good && why.code == FileProblem::BadHeader && why.detail.contains("too many rows"), "{why:?}"),
        }
    }
}

/// A whole number without decimal places says so by itself, and money of this kind always has four.
#[test]
fn decimal_places_that_nobody_named() {
    let read = |kind: &str, raw: &[u8]| Fixed::read(&sample(kind, None, raw)).expect("sample").tables[0].rows[0].values["PRICE"].clone();
    assert_eq!(read("digits", b" 1250"), "1250");
    assert_eq!(read("currency-i64-le", &12_500i64.to_le_bytes()), "1.2500");
    assert_eq!(read("i32-le", &1250i32.to_le_bytes()), "1250");
}

/// 1.005 stands in the file as a little less than that. Every shorter number would be another one, so nobody picks one.
#[test]
fn a_number_is_never_rounded() {
    let read = |n: f64, places: u8| Fixed::read(&sample("f64-le", Some(places), &n.to_le_bytes())).map_err(|e| e.code);
    for (n, places) in [(1.005, 2), (1.005, 3), (1.25, 1)] {
        assert_eq!(read(n, places), Err(FileProblem::UnknownType), "{n} with {places} places");
    }
    assert_eq!(amount("f64-le", 2, &1.25f64.to_le_bytes()), "1.25");
}

/// Another program may call a column STOCK too. Its words are words, and the rules of the cash register are not for it.
#[test]
fn a_column_named_stock_is_not_the_cash_register() {
    let mut source = sample("text", None, b"abc");
    source.tables[0].key_column = "STOCK".into();
    source.tables[0].layout.as_mut().expect("layout").columns[0].name = "STOCK".into();
    let row = &Fixed::read(&source).expect("another program").tables[0].rows[0];
    assert_eq!((row.key.as_str(), row.values["PRICE"].as_str()), ("sample", "abc"));
}
