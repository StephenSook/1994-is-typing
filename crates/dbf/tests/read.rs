use book::Book;
use contract::{BookSource, BookTable, FileProblem, Reader};
use dbf::Dbf;

const FILE: &str = "SAMPLE.DBF";

fn sample(fields: &[(&str, u8, u16)], records: &[&[u8]], extra: bool) -> BookSource {
    let mut bytes = vec![0; 32];
    bytes[0] = if fields.iter().any(|f| f.1 == b'M') { 0x83 } else { 3 };
    bytes[4..8].copy_from_slice(&(records.len() as u32).to_le_bytes());
    let width = 1 + fields.iter().map(|f| f.2).sum::<u16>();
    bytes[10..12].copy_from_slice(&width.to_le_bytes());
    for (name, kind, len) in fields {
        let mut field = [0; 32];
        field[..name.len()].copy_from_slice(name.as_bytes());
        field[11] = *kind;
        field[16..18].copy_from_slice(&len.to_le_bytes());
        bytes.extend(field);
    }
    bytes.push(13);
    if extra {
        bytes.push(0);
    }
    let start = bytes.len() as u16;
    bytes[8..10].copy_from_slice(&start.to_le_bytes());
    for record in records {
        assert_eq!(record.len(), width as usize);
        bytes.extend_from_slice(record);
    }
    BookSource {
        files: [(FILE.into(), bytes)].into(),
        tables: vec![BookTable { file: FILE.into(), reader: Reader::Dbf, key_column: fields[0].0.into(), layout: None }],
        storage_table: "cp860".into(),
    }
}

#[test]
fn deleted_row_is_not_a_row() {
    for extra in [false, true] {
        let mut source = sample(&[("ID", b'N', 2), ("NAME", b'C', 6)], &[b"* 1sample", b"  2n\x84o   "], extra);
        for _ in 0..2 {
            let folder = Dbf::read(&source).expect("sample");
            let table = &folder.tables[0];
            assert_eq!(table.rows.len(), 2);
            assert!(table.rows[0].deleted);
            assert_eq!(table.live().count(), 1);
            let row = table.live().next().expect("one live");
            assert_eq!((row.number, row.key.as_str()), (2, "2"));
            assert_eq!(row.values["NAME"], "n\u{e3}o");
            assert_eq!(row.bytes["NAME"], "6e846f202020");
            assert_eq!(folder.files, source.files);
            source.files.get_mut(FILE).expect("table").push(26);
        }
    }
}

#[test]
fn reads_dates_flags_floats_and_multi_block_memos() {
    let mut source =
        sample(&[("DAY", b'D', 8), ("OK", b'L', 1), ("PRICE", b'F', 6), ("NOTE", b'M', 10)], &[b" 19941231T  1.25         2"], false);
    assert_eq!(Dbf::read(&source).expect_err("missing memo").code, FileProblem::Missing);
    let mut memo = vec![0; 1024];
    memo.extend([b'x'; 513]);
    source.files.insert("SAMPLE.DBT".into(), memo);
    let error = Dbf::read(&source).expect_err("unterminated");
    assert_eq!((error.code, error.at), (FileProblem::CutShort, Some(1537)));
    source.files.get_mut("SAMPLE.DBT").expect("memo").push(26);
    let folder = Dbf::read(&source).expect("sample");
    let row = &folder.tables[0].rows[0];
    assert_eq!(row.key, "19941231");
    assert_eq!(row.values["OK"], "T");
    assert_eq!(row.values["PRICE"], "1.25");
    assert_eq!(row.values["NOTE"], "x".repeat(513));
    assert_eq!(row.bytes["NOTE"], "78".repeat(513));
}

#[test]
fn cut_short_file_is_an_error() {
    let sample = sample(&[("NAME", b'C', 6)], &[b" sample"], false);
    for len in 0..sample.files[FILE].len() {
        let mut source = sample.clone();
        source.files.get_mut(FILE).expect("table").truncate(len);
        let error = Dbf::read(&source).expect_err("truncated");
        assert_eq!((error.code, error.at), (FileProblem::CutShort, Some(len as u64)));
    }
}

#[test]
fn header_count_that_lies_is_an_error() {
    for count in [0u32, 2, u32::MAX] {
        let mut source = sample(&[("NAME", b'C', 6)], &[b" sample"], false);
        source.files.get_mut(FILE).expect("table")[4..8].copy_from_slice(&count.to_le_bytes());
        let error = Dbf::read(&source).expect_err("wrong count");
        assert_eq!(error.code, if count == 0 { FileProblem::BadHeader } else { FileProblem::CutShort });
        assert!(error.at.is_some());
    }
}

#[test]
fn unknown_letter_is_an_error() {
    let source = sample(&[("N\x01ME", b'C', 6)], &[b" sample"], false);
    let error = Dbf::read(&source).expect_err("control byte in a field name");
    assert_eq!(error.code, FileProblem::UnknownLetter);
}

#[test]
fn a_dirty_old_record_is_left_out_and_never_closes_the_book() {
    let source = sample(&[("NAME", b'C', 6), ("CITY", b'C', 4)], &[b" sam\x01leRome", b" sampleOslo"], false);
    let folder = Dbf::read(&source).expect("the book opens");
    let rows = &folder.tables[0].rows;
    assert_eq!(rows[0].values.get("NAME"), None, "not guessed");
    assert_eq!(rows[0].values["CITY"], "Rome");
    assert_eq!(rows[0].bytes["NAME"], "73616d016c65", "the bytes are kept");
    assert_eq!(rows[0].key, "hex:73616d016c65");
    assert_eq!(rows[1].key, "sample");
}

#[test]
fn refuses_unknown_fields_even_without_records() {
    let source = sample(&[("NAME", b'?', 6)], &[], false);
    let error = Dbf::read(&source).expect_err("unknown type");
    assert_eq!((error.code, error.at), (FileProblem::UnknownType, Some(43)));
}

#[test]
fn clipper_wide_character_field() {
    let mut row = [b'x'; 301];
    row[0] = b' ';
    let source = sample(&[("NAME", b'C', 300)], &[&row], true);
    assert_eq!(Dbf::read(&source).expect("wide").tables[0].rows[0].key.len(), 300);
}

#[test]
fn reads_a_foxpro_memo_and_refuses_a_cut_one() {
    let mut source = sample(&[("NAME", b'C', 2), ("NOTE", b'M', 10)], &[b" ab         8"], false);
    source.files.get_mut(FILE).expect("table")[0] = 0xf5;
    let mut memo = vec![0; 64 * 8];
    memo[6..8].copy_from_slice(&64u16.to_be_bytes());
    memo.extend(1u32.to_be_bytes());
    memo.extend(6u32.to_be_bytes());
    memo.extend(b"two\x84\x84a");
    let name = FILE.replace(".DBF", ".FPT");
    source.files.insert(name.clone(), memo);
    assert_eq!(Dbf::read(&source).expect("reads").tables[0].rows[0].values["NOTE"], "twoãa".replace('ã', "ãã"));
    source.files.get_mut(&name).expect("memo").pop();
    assert_eq!(Dbf::read(&source).expect_err("cut").code, FileProblem::CutShort);
}

#[test]
fn reads_a_dbase_memo_under_a_foxpro_name() {
    let mut source = sample(&[("NAME", b'C', 2), ("NOTE", b'M', 10)], &[b" ab         1"], false);
    source.files.get_mut(FILE).expect("table")[0] = 0xf5;
    let mut memo = vec![0; 512];
    memo[0] = 2;
    memo.extend(b"a short note\x1a");
    source.files.insert(FILE.replace(".DBF", ".FPT"), memo);
    assert_eq!(Dbf::read(&source).expect("reads").tables[0].rows[0].values["NOTE"], "a short note");
}

#[test]
fn memo_line_breaks_are_read_and_a_dirty_memo_keeps_its_bytes() {
    let mut source = sample(&[("NAME", b'C', 2), ("NOTE", b'M', 10)], &[b" ab         1", b" cd         2"], false);
    source.files.get_mut(FILE).expect("table")[0] = 0x83;
    let mut memo = vec![0; 512];
    memo.extend(b"one\r\ntwo\x8d\nthree\x1a");
    memo.resize(1024, 0);
    memo.extend(b"bad\x07\x1a");
    source.files.insert(FILE.replace(".DBF", ".DBT"), memo);
    let folder = Dbf::read(&source).expect("reads");
    let rows = &folder.tables[0].rows;
    assert_eq!(rows[0].values["NOTE"], "one\ntwo three");
    assert_eq!(rows[1].values.get("NOTE"), None);
    assert_eq!(rows[1].bytes["NOTE"], "62616407");
}

#[test]
fn dbase_two_is_an_unknown_version() {
    let mut source = sample(&[("ID", b'C', 1)], &[b" A"], false);
    source.files.get_mut(FILE).expect("table")[0] = 2;
    let err = Dbf::read(&source).expect_err("wrong version even if the layout fits");
    assert_eq!((err.code, err.at, err.detail.as_str()), (FileProblem::BadHeader, Some(0), "this file version is unknown"));
}

fn with_memo(pointer: &[u8; 10]) -> BookSource {
    let record = [&b" A"[..], pointer].concat();
    let mut source = sample(&[("ID", b'C', 1), ("NOTE", b'M', 10)], &[&record], false);
    let mut memo = vec![0; 512];
    memo.extend(b"note\x1a");
    source.files.insert("SAMPLE.DBT".into(), memo);
    source
}

#[test]
fn memo_names_ignore_case_and_dots_in_folders() {
    for (table, memo, version) in [
        ("sales.dbf", "SaLeS.dbt", 0x83),
        ("sales.dbf", "sales.fpt", 0xf5),
        ("dir.v1/SALES", "dir.v1/SALES.DBT", 0x83),
        (r"dir.v1\SALES", r"dir.v1\SALES.DBT", 0x83),
    ] {
        let mut source = with_memo(b"         1");
        let mut data = source.files.remove(FILE).expect("table");
        data[0] = version;
        source.tables[0].file = table.into();
        source.files.insert(table.into(), data);
        let body = source.files.remove("SAMPLE.DBT").expect("memo");
        source.files.insert(memo.into(), body);
        assert_eq!(Dbf::read(&source).expect("read memo").tables[0].rows[0].values["NOTE"], "note");
    }
}

/// The heads of a FoxPro and of a dBASE IV text hold a 00, which is no letter. So each letter of each table may stand at
/// the start of a typed text, also where the head of dBASE IV has its two ff: that is a hard blank in cp437.
#[test]
fn a_typed_memo_is_read_whatever_it_begins_with() {
    for name in ["cp437", "cp850", "cp860"] {
        let letters = text::Table::by_name(name).expect("letters");
        for byte in 0x20..=0xff {
            let Some(letter) = letters.letter(byte) else { continue };
            for start in [vec![byte; 4], vec![0xff, 0xff, byte, byte], vec![b'1', byte], vec![byte]] {
                let mut source = with_memo(b"         1");
                source.storage_table = name.into();
                let memo = source.files.get_mut("SAMPLE.DBT").expect("memo");
                memo.truncate(512);
                memo.extend([&start[..], b"\x1a"].concat());
                let folder = Dbf::read(&source).unwrap_or_else(|e| panic!("{name} {letter:?} {start:x?}: {e}"));
                assert_eq!(folder.tables[0].rows[0].bytes["NOTE"], text::raw_hex(&start));
            }
        }
    }
    let mut source = with_memo(b"         1");
    source.files.get_mut("SAMPLE.DBT").expect("memo")[512] = 26;
    assert_eq!(Dbf::read(&source).expect("empty").tables[0].rows[0].values["NOTE"], "");
}

#[test]
fn zero_block_size_alone_selects_dbase() {
    let mut source = with_memo(b"         1");
    source.files.get_mut(FILE).expect("table")[0] = 0xf5;
    let mut memo = source.files.remove("SAMPLE.DBT").expect("memo");
    memo[4..6].copy_from_slice(&[1, 2]);
    source.files.insert("SAMPLE.FPT".into(), memo);
    assert_eq!(Dbf::read(&source).expect("dBase").tables[0].rows[0].values["NOTE"], "note");
}

#[test]
fn deleted_memos_keep_only_the_pointer() {
    let source = sample(&[("ID", b'C', 1), ("NOTE", b'M', 10)], &[b"*A         9", b"*B   invalid"], false);
    let rows = &Dbf::read(&source).expect("no memo file needed").tables[0].rows;
    assert_eq!(rows[0].bytes["NOTE"], "20202020202020202039");
    assert_eq!(rows[1].bytes["NOTE"], "202020696e76616c6964");
    assert!(rows.iter().all(|row| !row.values.contains_key("NOTE")));
}

#[test]
fn only_digits_and_outer_spaces_in_memo_pointers() {
    assert_eq!(Dbf::read(&with_memo(b"  001     ")).expect("padded").tables[0].rows[0].values["NOTE"], "note");
    for pointer in [b"        +1", b"       0 1", b"        \t1", b"        \x001", b"        \xff1"] {
        let err = Dbf::read(&with_memo(pointer)).expect_err("invalid pointer");
        assert_eq!((err.code, err.at), (FileProblem::BadHeader, Some(99)));
    }
}

#[test]
fn empty_memo_pointers_need_no_file() {
    for pointer in [b"          ", b"0000000000", &[0; 10]] {
        let mut source = with_memo(pointer);
        source.files.remove("SAMPLE.DBT");
        let row = &Dbf::read(&source).expect("empty memo").tables[0].rows[0];
        assert_eq!(row.values["NOTE"], "");
        assert_eq!(row.bytes["NOTE"], "");
    }
}

// One long memo that a thousand rows point at would grow from a small file into gigabytes.
#[test]
fn one_memo_shared_by_many_rows_does_not_grow_without_end() {
    let shared = |rows: usize| {
        let mut source = sample(&[("ID", b'C', 1), ("NOTE", b'M', 10)], &vec![&b" A         1"[..]; rows], false);
        let mut memo = vec![0; 512];
        memo.extend(vec![b'x'; 100_000]);
        memo.push(26);
        source.files.insert("SAMPLE.DBT".into(), memo);
        Dbf::read(&source)
    };
    assert_eq!(shared(100).expect("some rows may share one").tables[0].rows.len(), 100);
    assert_eq!(shared(1000).expect_err("too much text").code, FileProblem::BadHeader);
}

/// The first 512 bytes of a FoxPro memo file are its header. A pointer into it is damage, whatever stands there.
#[test]
fn a_foxpro_pointer_into_the_header_is_an_error() {
    let mut source = sample(&[("NAME", b'C', 2), ("NOTE", b'M', 10)], &[b" ab         8"], false);
    source.files.get_mut(FILE).expect("table")[0] = 0xf5;
    let mut memo = vec![0; 512];
    memo[6..8].copy_from_slice(&64u16.to_be_bytes());
    let block = [&1u32.to_be_bytes()[..], &3u32.to_be_bytes(), b"ABC"].concat();
    memo.extend(&block);
    for at in (64..512).step_by(64) {
        memo[at..at + block.len()].copy_from_slice(&block);
    }
    source.files.insert(FILE.replace(".DBF", ".FPT"), memo);
    assert_eq!(Dbf::read(&source).expect("block 8 is the first one").tables[0].rows[0].values["NOTE"], "ABC");
    for pointer in b'1'..=b'7' {
        *source.files.get_mut(FILE).expect("table").last_mut().expect("pointer") = pointer;
        let error = Dbf::read(&source).expect_err("inside the header");
        assert_eq!((error.file.as_str(), error.code), (FILE, FileProblem::BadHeader), "{}", char::from(pointer));
    }
}
