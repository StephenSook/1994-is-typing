//! A table says with its first byte how the texts in its memo file are kept. 0x03 says that it has none. These tests give such a
//! table a column for texts, put it beside a real save of S.C.C.V. and send the whole add through the check.
mod saves;

use check::{Input, Reason};
use contract::{BookSource, SideChange, SideKind};
use saves::{ask, replay};

const TABLE: &str = "NOTES.DBF";
const TEXTS: &str = "NOTES.DBT";
const FOXTEXTS: &str = "NOTES.FPT";

/// One row with a name and a text in block 1.
fn notes(version: u8) -> Vec<u8> {
    let mut d = vec![0; 32];
    (d[0], d[1], d[2], d[3], d[4], d[8], d[10]) = (version, 126, 12, 31, 1, 97, 19);
    for (name, kind, len) in [("NAME", b'C', 8), ("TEXT", b'M', 10)] {
        let mut column = [0; 32];
        column[..4].copy_from_slice(name.as_bytes());
        (column[11], column[16]) = (kind, len);
        d.extend(column);
    }
    d.push(13);
    d.extend(format!(" {:<8}{:>10}", "ANNA", 1).bytes());
    d.push(26);
    d
}

/// A memo file with this in block 1.
fn texts(block: &[u8]) -> Vec<u8> {
    let mut d = vec![0; 1024];
    d[0] = 2;
    d[512..512 + block.len()].copy_from_slice(block);
    d
}

/// The real save of S.C.C.V. in a book that has this table too, as a program of its own that may change the memo file.
fn save(version: u8, block: &[u8]) -> (Input, BookSource, BookSource) {
    let (mut i, mut before, mut after) = replay("sccv");
    for book in [&mut before, &mut after] {
        book.files.insert(TABLE.into(), notes(version));
        book.files.insert(TEXTS.into(), texts(block));
    }
    i.map.side_changes.push(SideChange { file: TEXTS.into(), kind: SideKind::Memo, column: None, note: "texts".into() });
    // The list names the table and its texts, as if somebody had read them. It is made from a good one with 0x83.
    let listed = |book: &BookSource| {
        let mut book = book.clone();
        book.files.insert(TABLE.into(), notes(0x83));
        book.files.insert(TEXTS.into(), texts(b"WORD\x1a\x1a"));
        book
    };
    saves::as_another(&mut i, &[&listed(&before), &listed(&after)]);
    (i, before, after)
}

/// The same with a FoxPro table. The blocks of its memo file have this size, and the text stands behind the head.
fn fox(size: u16, block: &[u8]) -> (Input, BookSource, BookSource) {
    let (mut i, mut before, mut after) = replay("sccv");
    let book_with = |size: u16, block: &[u8], book: &BookSource| {
        let (mut book, mut table, mut file) = (book.clone(), notes(0xf5), texts(block));
        let each = if size == 0 { 512 } else { usize::from(size) };
        let (row, next) = (table.len() - 2, (file.len() / each) as u32);
        table[row - 1..=row].copy_from_slice(format!("{:>2}", 512 / each).as_bytes());
        file[..4].copy_from_slice(&if size == 0 { next.to_le_bytes() } else { next.to_be_bytes() });
        file[6..8].copy_from_slice(&size.to_be_bytes());
        book.files.extend([(TABLE.into(), table), (FOXTEXTS.into(), file)]);
        book
    };
    i.map.side_changes.push(SideChange { file: FOXTEXTS.into(), kind: SideKind::Memo, column: None, note: "texts".into() });
    let plain: &[u8] = if size == 0 { b"WORD\x1a\x1a" } else { FOXPRO };
    saves::as_another(&mut i, &[&book_with(size, plain, &before), &book_with(size, plain, &after)]);
    (before, after) = (book_with(size, block, &before), book_with(size, block, &after));
    (i, before, after)
}

fn harmed(book: &BookSource, file: &str, at: usize) -> BookSource {
    let mut book = book.clone();
    book.files.get_mut(file).expect("file")[at] ^= 1;
    book
}

fn said(i: &Input, before: &BookSource, after: &BookSource) -> Result<(), String> {
    let why = |e: Vec<Reason>| format!("{} {}: {}", e[0].code, e[0].about, e[0].why);
    ask(i, before, after, None).map(drop).map_err(why)
}

/// What FoxPro and dBASE IV write before a text of 26 and of 18 letters. The length holds a 1a, the end mark of dBASE III.
const FOXPRO: &[u8] = b"\0\0\0\x01\0\0\0\x1aTWENTY SIX LETTERS IN HERE\x1a";
const DBASE4: &[u8] = b"\xff\xff\x08\0\x1a\0\0\0EIGHTEEN  LETTERS.\x1a";

/// The table says that it has no texts, so we do not guess their form. That holds for a plain text with its end mark too.
#[test]
fn a_table_that_says_it_has_no_texts_is_not_judged() {
    for (block, at) in [(&b"WORD\x1a\x1a"[..], 512), (FOXPRO, 530), (DBASE4, 530)] {
        let (i, before, after) = save(0x03, block);
        let refused = Err(format!("file {TABLE}: cannot say: the table says that it has no long texts, and it has a column for them"));
        assert_eq!(said(&i, &before, &after), refused, "with its texts");
        assert_eq!(said(&i, &before, &harmed(&after, TEXTS, at)), refused, "a text changed");
        let (mut never, mut lost) = (before.clone(), after.clone());
        never.files.remove(TEXTS);
        lost.files.remove(TEXTS);
        // These two were refused before as well.
        assert!(said(&i, &before, &lost).is_err(), "the job lost the file");
        assert!(said(&i, &never, &lost).is_err(), "the file was never there");
    }
}

/// A list that was made from the table as it is: nobody can read it, so not one byte of it and of its texts may change.
#[test]
fn a_learned_program_can_have_such_a_table_when_it_stays_as_it_is() {
    let (mut i, before, after) = save(0x03, FOXPRO);
    i.map.side_changes.retain(|s| s.file != TEXTS);
    i.files = check::files_of(&[&before, &after], &i.map).expect("list");
    assert_eq!(said(&i, &before, &after), Ok(()));
    for (name, at) in [(TABLE, 98), (TEXTS, 512), (TEXTS, 530)] {
        assert!(said(&i, &before, &harmed(&after, name, at)).is_err(), "{name} {at}");
    }
}

const ANOTHER: &str = "cannot say: a long text stands here in another form than the table says, so nobody can see if a word of it changed";

/// dBASE III and Clipper end a text with 1a. FoxPro and dBASE IV write its length first, and that length can hold a 1a.
/// A book where nothing changed is refused as well, and the answer says why.
#[test]
fn a_memo_file_of_another_kind_is_not_read() {
    for version in [0x83, 0xfb] {
        let (i, before, after) = save(version, b"WORD\x1a\x1a");
        assert_eq!(said(&i, &before, &after), Ok(()));
        assert!(said(&i, &before, &harmed(&after, TEXTS, 512)).is_err(), "this was refused before as well");
        // A picture of FoxPro has the kind 0. The last two are whole texts of dBASE III by their form, and they were read before. But a
        // 00 is no letter, so nobody typed them, and nothing tells them from the head of another form.
        let picture = b"\0\0\0\0\0\0\0\x1aTWENTY SIX BYTES OF A PICTURE";
        for block in [FOXPRO, picture, DBASE4, b"\0\0\0A\x1a", b"\xff\xff\x08\0A\x1a"] {
            let (i, before, after) = save(version, block);
            for book in [&after, &harmed(&after, TEXTS, 530)] {
                assert_eq!(said(&i, &before, book), Err(format!("file {TEXTS}: {ANOTHER}")));
            }
        }
    }
}

/// What a person types never looks like the head of another kind: both heads hold a 00. ff is a letter of cp850 and cp437, in
/// cp437 the hard blank. Each of these texts is read, and a change of its first byte is seen.
#[test]
fn a_typed_text_is_never_taken_for_another_kind() {
    let typed: [&[u8]; 12] = [
        b"1",
        b"1 2 3",
        b"   ",
        b"    WORD",
        b"\xff",
        b"\xff\xff",
        b"\xff\xff\xff\xff",
        b"\xff\xff8 WORDS",
        b"\xff\xff\x8d\nWORD",
        b"\r\nWORD",
        b"00000001",
        b"",
    ];
    // Dirt, and not the head of another form. It is no letter either, but one such record does not close the book.
    let dirt: [&[u8]; 2] = [b"\0A", b"\0\0A"];
    for text in typed.into_iter().chain(dirt) {
        for end in [&b"\x1a"[..], b"\x1a\x1a", b"\x1a\0"] {
            let (i, before, after) = save(0x83, &[text, end].concat());
            assert_eq!(said(&i, &before, &after), Ok(()), "{text:x?}");
            assert!(said(&i, &before, &harmed(&after, TEXTS, 512)).is_err(), "{text:x?} changed");
        }
    }
}

/// The other direction. A FoxPro table with the texts of dBASE III or dBASE IV in it, with blocks of 64 and of 512 bytes. The head
/// of the memo file says FoxPro too, so a typed text has to begin with the kind of a FoxPro text, and it does not. The reader refused
/// this before as well. Only the words are new.
#[test]
fn a_foxpro_table_does_not_take_the_texts_of_another_kind() {
    for size in [64, 512] {
        for (block, good) in [(FOXPRO, true), (DBASE4, false), (b"TWENTY SIX LETTERS IN HERE\x1a\x1a", false), (b"1\x1a\x1a", false)] {
            let (i, before, after) = fox(size, block);
            if good {
                assert_eq!(said(&i, &before, &after), Ok(()), "{size}");
                // Each byte of the block that means something. The end mark behind the text means nothing here.
                for n in 0..block.len() - 1 {
                    assert!(said(&i, &before, &harmed(&after, FOXTEXTS, 512 + n)).is_err(), "{size} byte {n}");
                }
                continue;
            }
            // The book before the job is one that we accept, so the new one is the reason.
            let (_, accepted, _) = fox(size, FOXPRO);
            for before in [&before, &accepted] {
                assert_eq!(said(&i, before, &after), Err(format!("file {FOXTEXTS}: {ANOTHER}")), "{size} {block:x?}");
            }
        }
    }
}

/// Some Clipper programs write the dBASE III kind under the FoxPro name, like Camera 3. The head of the memo file has no block size.
#[test]
fn a_foxpro_table_with_plain_texts_says_so_in_the_head_of_its_memo_file() {
    let (i, before, after) = fox(0, b"TWENTY SIX LETTERS IN HERE\x1a\x1a");
    assert_eq!(said(&i, &before, &after), Ok(()));
    for n in 0..27 {
        assert!(said(&i, &before, &harmed(&after, FOXTEXTS, 512 + n)).is_err(), "byte {n}");
    }
    for block in [FOXPRO, DBASE4] {
        let (i, before, after) = fox(0, block);
        for book in [&after, &harmed(&after, FOXTEXTS, 530)] {
            assert_eq!(said(&i, &before, book), Err(format!("file {FOXTEXTS}: {ANOTHER}")));
        }
    }
}

/// We do not read dBASE IV at all, whatever form its texts have. A learned program may have such a table when it stays as it is.
#[test]
fn a_dbase_4_table_is_not_judged() {
    for block in [&b"WORD\x1a\x1a"[..], FOXPRO, DBASE4] {
        let (mut i, before, after) = save(0x8b, block);
        for book in [&after, &harmed(&after, TEXTS, 512), &harmed(&after, TEXTS, 530)] {
            assert_eq!(said(&i, &before, book), Err(format!("file {TABLE}: this file version is unknown")));
        }
        i.map.side_changes.retain(|s| s.file != TEXTS);
        i.files = check::files_of(&[&before, &after], &i.map).expect("list");
        assert_eq!(said(&i, &before, &after), Ok(()));
        for (name, at) in [(TABLE, 98), (TEXTS, 512), (TEXTS, 530)] {
            assert!(said(&i, &before, &harmed(&after, name, at)).is_err(), "{name} {at}");
        }
    }
}

/// Nobody can say either what stands behind a deleted row, so the whole book is refused. No note is lost: there is no answer.
#[test]
fn a_text_of_another_form_behind_a_deleted_row_is_refused_too() {
    for block in [FOXPRO, DBASE4] {
        let (mut i, mut before, mut after) = save(0x83, block);
        for book in [&mut before, &mut after] {
            book.files.get_mut(TABLE).expect("table")[97] = b'*';
        }
        let why = Err(format!("file {TEXTS}: {ANOTHER}"));
        for book in [&after, &harmed(&after, TEXTS, 530)] {
            assert_eq!(said(&i, &before, book), why);
        }
        for kind in ["desk", "import"] {
            for book in [&before, &harmed(&before, TEXTS, 530)] {
                i = saves::job_on_the_book(kind, &i, &before, book, &[]);
                assert_eq!(said(&i, &before, book), why, "{kind}");
            }
        }
    }
}

/// A memo file of this length with this head and these parts.
fn blocks(len: usize, head: [u8; 4], parts: &[(usize, &[u8])]) -> Vec<u8> {
    let mut d = vec![0; len];
    d[..4].copy_from_slice(&head);
    parts.iter().for_each(|(at, part)| d[*at..at + part.len()].copy_from_slice(part));
    d
}

/// The save in a book with this memo file. Its one row leads to this block. The list is made from a file without a text.
fn beside(version: u8, pointer: u8, texts: &str, data: &[u8]) -> (Input, BookSource, BookSource) {
    let (mut i, mut before, mut after) = save(0x83, b"WORD\x1a\x1a");
    i.map.side_changes.last_mut().expect("texts").file = texts.into();
    let put = |book: &mut BookSource, pointer: u8, data: &[u8]| {
        let mut table = notes(version);
        let at = table.len() - 2;
        table[at] = pointer;
        book.files.remove(TEXTS);
        book.files.extend([(TABLE.into(), table), (texts.into(), data.to_vec())]);
    };
    let mut good = before.clone();
    put(&mut good, b' ', &blocks(512, [1, 0, 0, 0], &[]));
    saves::as_another(&mut i, &[&good]);
    put(&mut before, b'0' + pointer, data);
    put(&mut after, b'0' + pointer, data);
    (i, before, after)
}

const IV_TEXT: &[u8] = b"\xff\xff\x08\0\x09\0\0\0A";

/// dBASE IV and FoxPro have blocks of other sizes too. A pointer then leads to another place than the one that we look at, and
/// an end mark can stand there by chance. The head of the file tells: it counts the blocks up to the end of the file, and with
/// blocks of 512 bytes that is another number.
#[test]
fn a_memo_file_with_blocks_of_another_size_is_refused() {
    let fox: &[u8] = b"\0\0\0\x01\0\0\0\x01A";
    let cases = [
        ("dBASE IV, 1024, cut behind its text", 1, 1032, blocks(1033, [2, 0, 0, 0], &[(20, &[0, 4]), (512, b"\x1a"), (1024, IV_TEXT)])),
        ("dBASE IV, 1024", 1, 1032, blocks(2048, [2, 0, 0, 0], &[(20, &[0, 4]), (512, b"\x1a"), (1024, IV_TEXT)])),
        ("dBASE IV, 1024, nothing said of the size", 1, 1032, blocks(2048, [2, 0, 0, 0], &[(512, b"\x1a"), (1024, IV_TEXT)])),
        ("FoxPro, 64", 9, 584, blocks(5120, [0, 0, 0, 80], &[(7, &[64]), (576, fox), (4608, b"\x1a")])),
        ("FoxPro, two bytes before the block", 1, 518, blocks(519, [0; 4], &[(510, &FOXPRO[..9])])),
        ("FoxPro, 1024", 1, 1032, blocks(2048, [0, 0, 0, 2], &[(6, &[4]), (512, b"\x1a"), (1024, fox)])),
    ];
    let why = "cannot say: the head of the memo file counts other blocks than the file has, so nobody knows where its long texts stand";
    for (name, pointer, at, data) in cases {
        for (version, texts) in [(0x83, TEXTS), (0xfb, TEXTS), (0xf5, FOXTEXTS)] {
            // Under the FoxPro name this is about a file that says no size. With a size it is read as a FoxPro file.
            if version == 0xf5 && data[6..8] != [0, 0] {
                continue;
            }
            let (i, before, after) = beside(version, pointer, texts, &data);
            for book in [&after, &harmed(&after, texts, at)] {
                assert_eq!(said(&i, &before, book), Err(format!("file {texts}: {why}")), "{name}, {version:x}");
            }
        }
    }
}

/// A limit, written down in docs/plan/DATABASE.md, point 37. This head was made by hand: it counts blocks of 512 bytes, and the
/// text stands where only blocks of 1024 lead, or two bytes before its block. No program that we know writes such a file, and we do not see this change.
#[test]
fn a_head_that_lies_about_its_blocks_is_believed() {
    let dbase_4 = blocks(2048, [4, 0, 0, 0], &[(512, b"\x1a"), (1024, IV_TEXT)]);
    let two_bytes_before = blocks(519, [2, 0, 0, 0], &[(510, &FOXPRO[..9])]);
    for (data, at) in [(dbase_4, 1032), (two_bytes_before, 518)] {
        let (i, before, after) = beside(0x83, 1, TEXTS, &data);
        assert_eq!(said(&i, &before, &after), Ok(()));
        assert_eq!(said(&i, &before, &harmed(&after, TEXTS, at)), Ok(()), "{at}");
    }
}
