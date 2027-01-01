//! The program finds a record through its own index. A record that the index does not know is lost for the shop.
mod saves;

use check::{Input, book_sha, check};
use contract::BookSource;
use saves::{
    edit_of, edited,
    foxpro::{index_again, index_picked, index_sorted},
    replay, whole_book,
};

const INDEX: &str = "CVICLI1.NTX";
/// What is wrong, and how to do it to the bytes of an index.
type Harm<'a> = (&'a str, &'a dyn Fn(&mut Vec<u8>));

const JOBS: [&str; 2] = ["desk", "import"];

/// A runner that hashes and lists what is there. Only the checker can see that something is wrong.
fn answer(input: &Input, before: &BookSource, after: &BookSource) -> Result<(), &'static str> {
    let mut i = input.clone();
    i.parent_sha = book_sha(&before.files);
    i.draft.sha = book_sha(&after.files);
    i.draft.other_files_changed =
        after.files.iter().filter(|(n, b)| **n != i.map.file && before.files.get(*n) != Some(b)).map(|(n, _)| n.clone()).collect();
    check(&i, before, after, None).map(drop).map_err(|e| e[0].code)
}

fn file<'a>(book: &'a mut BookSource, name: &str) -> &'a mut Vec<u8> {
    book.files.get_mut(name).expect("file")
}

#[test]
fn a_whole_book_with_a_wrong_stock_index_is_refused() {
    let (input, parent, mut after) = replay("dhpos");
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["900099"]), Ok(()), "{kind}");
    }
    assert_eq!(file(&mut after, "KEYSHOP.IDX")[976], 3);
    file(&mut after, "KEYSHOP.IDX")[976] = 0;
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["900099"]), Err("side"), "{kind}");
    }
}

#[test]
fn a_new_customer_must_be_in_the_customer_index() {
    let (input, parent, after) = replay("sccv");
    assert_eq!(answer(&input, &parent, &after), Ok(()));
    let mut old = after.clone();
    *file(&mut old, INDEX) = parent.files[INDEX].clone();
    assert_eq!(answer(&input, &parent, &old), Err("side"));
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["23"]), Ok(()), "{kind}");
        assert_eq!(whole_book(kind, &input, &parent, &old, &["23"]), Err("side"), "{kind}");
    }
}

/// `BAN->BANCO` does not name the key, but the other index says that BAN is our table.
#[test]
fn every_index_that_we_can_read_must_know_the_new_record() {
    for (id, names) in [
        ("sccv", &["CVICLI1.NTX"][..]),
        ("fluxo-1", &["BANNRO.NTX", "BANCONT.NTX"]),
        ("marjan-1-plain", &["PROGNAME.NTX", "PROGDISK.NTX", "PROGCAT.NTX"]),
    ] {
        let (input, parent, after) = replay(id);
        assert_eq!(answer(&input, &parent, &after), Ok(()), "{id}");
        for name in names {
            let entries = book::ntx::read(&after.files[*name]).expect("index").entries.len();
            assert_eq!(entries, 23, "{id} {name}");
            let mut old = after.clone();
            *file(&mut old, name) = parent.files[*name].clone();
            assert_eq!(answer(&input, &parent, &old), Err("side"), "{id} {name}");
        }
    }
}

/// An index that did not change at all does not know the new record.
#[test]
fn a_foxpro_index_from_before_is_refused() {
    for (id, names) in [("alankar", &["ADDRESS.CDX"][..]), ("camera3", &["SOCIOS01.CDX", "SOCIOS02.CDX"])] {
        let (input, parent, after) = replay(id);
        for name in names {
            let mut old = after.clone();
            *file(&mut old, name) = parent.files[*name].clone();
            assert_eq!(answer(&input, &parent, &old), Err("side"), "{id} {name}");
        }
    }
}

/// The place of the new record in the only page of the index: `23` after the 22 old ones.
fn entry(index: &[u8], n: usize) -> usize {
    1024 + usize::from(u16::from_le_bytes([index[1024 + 2 + 2 * n], index[1024 + 3 + 2 * n]]))
}

#[test]
fn an_index_that_leads_somewhere_else_is_refused() {
    let (input, parent, after) = replay("sccv");
    let new = entry(&after.files[INDEX], 22);
    assert_eq!(after.files[INDEX][new + 4..new + 13], *b"\x17\0\0\x0000023");
    let old = entry(&after.files[INDEX], 4);
    let harm: [Harm; 9] = [
        ("the number 24 for customer 23", &|d| d[new + 12] = b'4'),
        ("another record", &|d| d[new + 4] = 22),
        ("a record that is not there", &|d| d[new + 4] = 24),
        ("an old customer with a wrong number", &|d| d[old + 12] ^= 1),
        ("one entry less", &|d| d[1024] = 22),
        ("two entries in the wrong order", &|d| d.swap(1024 + 2 + 2 * 3, 1024 + 2 + 2 * 4)),
        ("a tree that starts nowhere", &|d| d[5] = 0x40),
        ("a page that leads to itself", &|d| d[new + 1] = 4),
        ("another rule for the key", &|d| d[22] = b'x'),
    ];
    for (what, harm) in harm {
        let mut other = after.clone();
        harm(file(&mut other, INDEX));
        assert_eq!(answer(&input, &parent, &other), Err("side"), "{what}");
        for kind in JOBS {
            assert_eq!(whole_book(kind, &input, &parent, &other, &["23"]), Err("side"), "{kind}: {what}");
        }
    }
    // Bytes that no page uses are left over from old work and mean nothing.
    let mut other = after.clone();
    let unused = entry(&other.files[INDEX], 40);
    file(&mut other, INDEX)[unused + 9] ^= 1;
    assert_eq!(answer(&input, &parent, &other), Ok(()));
}

/// An entry that stays in its place in the file, while the name in the row is another one now.
#[test]
fn an_edit_of_a_name_moves_it_in_the_index() {
    let (input, parent, after) = edited();
    assert_eq!(parent.files[INDEX], after.files[INDEX], "an address is in no index");
    assert_eq!(answer(&input, &parent, &after), Ok(()));
    let name = replay("fluxo-1").0.job.values().expect("values")["account"].clone();
    let (input, parent, mut after) = edit_of("fluxo-1", "account", &name, &name.replace("POUPAN", "ROUPAN"));
    assert_eq!(answer(&input, &parent, &after), Err("side"));
    let index = file(&mut after, "BANCONT.NTX");
    let at = index.windows(13).rposition(|w| w == b"SAMPLE POUPAN").expect("entry");
    index[at + 7] = b'R';
    assert_eq!(answer(&input, &parent, &after), Ok(()));
}

/// The checker knows how the program makes its index. One that says something else about itself is not from this program.
#[test]
fn an_index_made_in_another_way_is_refused() {
    let (input, parent, after) = replay("sccv");
    let harm: [Harm; 3] = [
        ("equal keys are left out", &|d| d[278] = 1),
        ("a rule with a function that we do not know", &|d| d[22..35].copy_from_slice(b"alltrim(cod)\0")),
        ("a newer kind", &|d| d[0] = 7),
    ];
    for (what, harm) in harm {
        let (mut before, mut now) = (parent.clone(), after.clone());
        harm(file(&mut before, INDEX));
        harm(file(&mut now, INDEX));
        assert_eq!(answer(&input, &before, &now), Err("side"), "{what}");
        assert_eq!(whole_book("desk", &input, &before, &now, &["23"]), Err("side"), "{what}");
    }
}

/// The list of a program that we learned says that nobody can read the keys of one index. Then every row still has to stand in it,
/// once. For the table of the form that is not enough, because nobody could say that the program finds the new record.
#[test]
fn an_index_whose_keys_nobody_reads_still_has_every_row() {
    let (mut input, mut parent, mut after) = replay("marjan-1-plain");
    let code = |book: &mut BookSource, name: &str| {
        let index = file(book, name);
        let rule = index[22..60].split(|b| *b == 0).next().expect("rule").to_vec();
        let coded = [&b"CODE("[..], &rule, b")\0"].concat();
        index[22..22 + coded.len()].copy_from_slice(&coded);
    };
    for book in [&mut parent, &mut after] {
        code(book, "DISKNR.NTX");
    }
    saves::as_another(&mut input, &[&parent, &after]);
    // The list of the programs has the same column and as many rows. A person has to say whose index it is.
    input.files.iter_mut().filter(|f| f.file == "DISKNR.NTX").for_each(|f| f.of = Some("DISKNRS.DBF".into()));
    let of = |name: &str| input.files.iter().find(|f| f.file == name).expect("listed").clone();
    assert!(of("DISKNR.NTX").why.is_some() && of("PROGNAME.NTX").why.is_none());
    assert_eq!(answer(&input, &parent, &after), Ok(()));
    let rows = usize::from(after.files["DISKNRS.DBF"][4]);
    let harm: [Harm; 5] = [
        ("one entry less", &|d| d[1024] -= 1),
        ("a record that is not there", &|d| {
            let at = entry(d, 0);
            d[at + 4] = rows as u8 + 1;
        }),
        ("one record twice and another one not at all", &|d| {
            let (one, two) = (entry(d, 0), entry(d, 1));
            d[one + 4] = d[two + 4];
        }),
        ("one entry more", &|d| {
            let at = entry(d, rows);
            d[at..at + 8].copy_from_slice(&[0, 0, 0, 0, 1, 0, 0, 0]);
            d[1024] += 1;
        }),
        ("another rule", &|d| d[22] = b'N'),
    ];
    for (what, harm) in harm {
        let mut other = after.clone();
        harm(file(&mut other, "DISKNR.NTX"));
        assert_eq!(answer(&input, &parent, &other), Err("side"), "{what}");
    }
    // The same in an index of the form, with the same word from the list.
    for book in [&mut parent, &mut after] {
        code(book, "PROGNAME.NTX");
    }
    saves::as_another(&mut input, &[&parent, &after]);
    input.files.iter_mut().filter(|f| f.file == "PROGNAME.NTX").for_each(|f| f.why = Some("nobody can read it".into()));
    assert_eq!(answer(&input, &parent, &after), Err("index"));
}

/// Marjan keeps a list of diskettes of its own. A program on a diskette that is there already does not touch it.
#[test]
fn an_index_of_another_table_may_stay_as_it_was() {
    let (input, parent, mut after) = replay("marjan-1-plain");
    for name in ["DISKNR.NTX", "DISKNRS.DBF"] {
        *file(&mut after, name) = parent.files[name].clone();
    }
    assert_eq!(answer(&input, &parent, &after), Ok(()));
}

/// What is wrong, in which file, and how to do it.
type HarmIn<'a> = (&'a str, &'a str, &'a dyn Fn(&mut Vec<u8>));

/// Every pair of damage and index here got a yes before the checker knew what an unknown byte means: a guess is no match.
fn refused(id: &str, keys: &[&str], harm: &[HarmIn]) {
    let (input, parent, after) = replay(id);
    assert_eq!(answer(&input, &parent, &after), Ok(()), "{id}");
    let mut through = Vec::new();
    for (name, what, harm) in harm {
        let mut other = after.clone();
        harm(file(&mut other, name));
        assert!(other.files[*name] != after.files[*name], "{id} {name}: {what}");
        let said = [answer(&input, &parent, &other)].into_iter().chain(JOBS.map(|kind| whole_book(kind, &input, &parent, &other, keys)));
        through.extend(said.filter(|said| *said != Err("side")).map(|said| (*name, *what, said)));
    }
    assert!(through.is_empty(), "{id}: {through:?}");
}

/// The key of customer -1 stands there as 00022, which is another customer.
#[test]
fn a_number_below_zero_does_not_stand_for_any_key() {
    let (input, parent, mut after) = replay("sccv");
    let at = parent.files["CVBCLIEN.DBF"].len();
    file(&mut after, "CVBCLIEN.DBF")[at..at + 5].copy_from_slice(b"   -1");
    for key in [b"00022", b"000-1", b"00001", b",,,,+"] {
        let new = entry(&after.files[INDEX], 22);
        file(&mut after, INDEX)[new + 8..new + 13].copy_from_slice(key);
        for kind in JOBS {
            assert_eq!(whole_book(kind, &input, &parent, &after, &["-1"]), Err("index"), "{kind} {key:?}");
        }
    }
    // A minus comes before the digits, so this one stands in the right order as well. It is still only a guess.
    let index = file(&mut after, INDEX);
    let new = entry(index, 22);
    index[new + 8..new + 13].copy_from_slice(b"000-1");
    index[1026..1026 + 46].rotate_right(2);
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["-1"]), Err("index"), "{kind} first");
    }
}

/// The new name ends in `Financi\u{eb}n \u{e9}\u{e9}n`. Nobody has shown us what such a letter becomes in a key, so there is no yes, also
/// not for the real save. With plain letters there the right key passes and no other one does.
#[test]
fn an_accented_letter_does_not_stand_for_any_byte() {
    let (input, parent, after) = replay("marjan-1");
    for (name, at) in [("PROGNAME.NTX", 1649), ("PROGDISK.NTX", 3280), ("PROGCAT.NTX", 1576)] {
        assert_eq!(after.files[name][at], 0x89, "{name}");
        let plain = replay("marjan-1-plain").2;
        assert_eq!(plain.files[name][at], b'Z', "{name}");
        for byte in [0x89, b'E', b'!', b'X', 0x82, 0] {
            let mut other = after.clone();
            file(&mut other, name)[at] = byte;
            assert_eq!(answer(&input, &parent, &other), Err("index"), "{name} {byte}");
        }
        let mark = |byte: u8| move |d: &mut Vec<u8>| d[at] = byte;
        refused(
            "marjan-1-plain",
            &["Sample FinanciZn ZZn"],
            &[
                (name, "a mark", &mark(b'!')),
                (name, "another letter", &mark(b'X')),
                (name, "an accent", &mark(0x82)),
                (name, "nothing", &mark(0)),
            ],
        );
    }
}

/// `SAMPLE ES` and `SAMPLE ESDOORN` stood the other way round in the older book.
#[test]
fn names_that_stay_keep_their_order() {
    refused(
        "marjan-1-plain",
        &["Sample FinanciZn ZZn"],
        &[("PROGNAME.NTX", "two places", &|d| {
            d.swap(1034, 1036);
            d.swap(1035, 1037);
        })],
    );
}

/// No older name begins with a Z. Between letters that no key has shown, the order of the bytes counts.
#[test]
fn a_new_first_letter_stands_in_the_order_of_the_bytes() {
    let (input, parent, mut after) = replay("fluxo-1");
    let name = "BANCONT.NTX";
    let row = parent.files["BANCO.DBF"].len() - 1;
    let cell = after.files["BANCO.DBF"][row..].windows(6).position(|w| w == b"SAMPLE").expect("name");
    file(&mut after, "BANCO.DBF")[row + cell] = b'Z';
    let index = file(&mut after, name);
    let at = (0..23).find(|n| index[entry(index, *n) + 4] == 23).expect("record");
    let new = entry(index, at);
    index[new + 8] = b'Z';
    // To the last place, which is the right one.
    index[1026 + 2 * at..1026 + 46].rotate_left(2);
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["1001"]), Ok(()), "{kind}");
    }
    let mut wrong = after.clone();
    file(&mut wrong, name)[1026 + 42..1026 + 46].rotate_left(2);
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &wrong, &["1001"]), Err("side"), "{kind}");
    }
}

/// The next new page would be written over the keys.
#[test]
fn a_page_in_use_is_not_free() {
    refused("sccv", &["23"], &[(INDEX, "the first page", &|d| d[9] ^= 4)]);
}

const MEMBER: &str = "23";
const PERSON: &str = "SAMPLE, MARIA MAPLE";

#[test]
fn a_foxpro_index_leads_to_every_record() {
    let (page, last) = (2560, 24 + 22 * 3);
    for (id, key, names) in [("camera3", MEMBER, &["SOCIOS01.CDX", "SOCIOS02.CDX"][..]), ("alankar", PERSON, &["ADDRESS.CDX"])] {
        for name in names {
            refused(
                id,
                &[key],
                &[
                    (name, "zeros", &|d| d.fill(0)),
                    (name, "other bytes", &|d| d.iter_mut().for_each(|b| *b ^= 0x55)),
                    (name, "one byte", &|d| d.truncate(1)),
                    (name, "the first half", &|d| d.truncate(1536)),
                    (name, "another record", &|d| d[page + 24] = 2),
                    (name, "a record that is not there", &|d| d[page + last] = 99),
                    (name, "one key less", &|d| d[page + 2] = 22),
                    (name, "another letter", &|d| d[page + 511] ^= 1),
                    (name, "a page in use is free", &|d| d[1536 + 5] = 10),
                    (name, "a page that is not there", &|d| d[1536 + 1] = 20),
                    (name, "another rule", &|d| d[2048] = b'X'),
                    (name, "another name", &|d| d[1535] = b'X'),
                    (name, "the free bytes are counted wrong", &|d| d[page + 12] ^= 1),
                ],
            );
        }
    }
}

/// `EAC()` is a function of the program. Its real keys show what it makes of each letter of Portuguese, and nothing about a digit,
/// a sign or the sharp s. An X and a Y stay as they are.
#[test]
fn a_letter_that_no_real_key_has_shown_cannot_be_judged() {
    let (input, parent, mut after) = replay("camera3");
    let row = parent.files["SOCIOS.DBF"].len() - 1 + 6;
    for (name, key, said) in [
        (&b"SAMPLE, JOS\x90 ANDR\x90"[..], &b"SAMPLE, JOS\x90 ANDR\x90"[..], Err("side")),
        (b"SAMPLE, JOS\x90 ANDR\x90", b"SAMPLE, JOSE ANDRE", Ok(())),
        (b"SAMPLE, JOS\x90 ANDR\x90", b"SAMPLE, JOS! ANDR!", Err("side")),
        (b"SAMPLE, JOAO 2", b"SAMPLE, JOAO 2", Ok(())),
        (b"SAMPLE, JOAO (A)", b"SAMPLE, JOAO (A)", Ok(())),
        (b"SAMPLE, JOSE A. SILVA-REIS", b"SAMPLE, JOSE A. SILVA-REIS", Ok(())),
        // A sign is no space, and none is left out.
        (b"SAMPLE, JOSE A. SILVA", b"SAMPLE, JOSE A  SILVA", Err("side")),
        (b"SAMPLE, JOSE A. SILVA", b"SAMPLE, JOSE A SILVA", Err("side")),
        (b"SAMPLE, JOAO ^", b"SAMPLE, JOAO ^", Err("index")),
        (b"SAMPLE, JOAO ~", b"SAMPLE, JOAO ~", Err("index")),
        (b"SAMPLE, JOAO `", b"SAMPLE, JOAO `", Err("index")),
        (b"SAMPLE, STRA\xe1E", b"SAMPLE, STRA\xe1E", Err("index")),
        (b"SAMPLE, MAX YARA", b"SAMPLE, MAX YARA", Ok(())),
    ] {
        let mut put = |name: &[u8], again: bool| {
            let cell = &mut file(&mut after, "SOCIOS.DBF")[row..row + 33];
            cell.fill(b' ');
            cell[..name.len()].copy_from_slice(name);
            if again {
                index_again(&mut after);
            }
        };
        put(key, true);
        put(name, false);
        assert_eq!(whole_book("desk", &input, &parent, &after, &[MEMBER]), said, "{name:?} {key:?}");
    }
}

/// Keys stand in the order of their bytes in every real index of our programs. One that is sorted by a language is not from them.
#[test]
fn an_accent_stands_where_its_byte_says() {
    let (input, mut parent, mut after) = replay("alankar");
    let like = |key: &[u8]| key.iter().map(|b| if *b == 0x90 { b'E' } else { *b }).collect::<Vec<u8>>();
    let start = 450 + 36;
    let width = after.files["ADDRESS.TRP"].len() - parent.files["ADDRESS.TRP"].len();
    for book in [&mut parent, &mut after] {
        for (row, name) in [(0, b"DORA"), (1, b"\x90MIL"), (2, b"FRED")] {
            let cell = &mut file(book, "ADDRESS.TRP")[start + row * width..start + row * width + 40];
            cell.fill(b' ');
            cell[..4].copy_from_slice(name);
        }
        index_again(book);
    }
    let mut language = after.clone();
    index_sorted(&mut language, like);
    assert!(language.files != after.files);
    for kind in JOBS {
        assert_eq!(whole_book(kind, &input, &parent, &after, &[PERSON]), Ok(()), "{kind}");
        assert_eq!(whole_book(kind, &input, &parent, &language, &[PERSON]), Err("side"), "{kind}");
    }
}

/// A list that keeps one name of two leaves the other out. That is how the program made it.
#[test]
fn a_list_of_different_names_may_leave_out_a_second_one() {
    let (input, parent, mut after) = replay("camera3");
    let first = parent.files["SOCIOS.DBF"][609 + 6..609 + 39].to_vec();
    let row = parent.files["SOCIOS.DBF"].len() - 1 + 6;
    file(&mut after, "SOCIOS.DBF")[row..row + 33].copy_from_slice(&first);
    let mut wrong = after.clone();
    index_again(&mut after);
    assert_eq!(after.files["SOCIOS01.CDX"][2562], 22);
    assert_eq!(whole_book("desk", &input, &parent, &after, &[MEMBER]), Ok(()));
    // The index knows the first one under another name, so nobody finds either of them.
    file(&mut wrong, "SOCIOS.DBF")[609 + 300 + 6..609 + 300 + 39].copy_from_slice(&first);
    index_again(&mut wrong);
    file(&mut wrong, "SOCIOS.DBF")[609 + 6] = b'B';
    assert_eq!(whole_book("desk", &input, &parent, &wrong, &["1", "2", MEMBER]), Err("side"));
}

/// Such a list holds one of two equal names and not both, and the one that it holds has to be a record that lives.
#[test]
fn a_list_of_different_names_leads_to_one_that_lives() {
    let (input, parent, mut after) = replay("camera3");
    let first = parent.files["SOCIOS.DBF"][609 + 6..609 + 39].to_vec();
    let row = parent.files["SOCIOS.DBF"].len() - 1 + 6;
    file(&mut after, "SOCIOS.DBF")[row..row + 33].copy_from_slice(&first);
    let mut both = after.clone();
    index_picked(&mut both, |key| key.to_vec(), |_| {});
    assert_eq!(both.files["SOCIOS01.CDX"][2562], 23);
    assert_eq!(whole_book("desk", &input, &parent, &both, &[MEMBER]), Err("side"));
    // The first one is deleted now, and the list still leads to it.
    file(&mut after, "SOCIOS.DBF")[609] = b'*';
    let mut dead = after.clone();
    index_again(&mut dead);
    assert_eq!(whole_book("desk", &input, &parent, &dead, &[MEMBER, "1"]), Err("side"));
    index_picked(&mut after, |key| key.to_vec(), |keys| keys.retain(|(key, record)| *record != 1 || *key != first));
    assert_eq!(whole_book("desk", &input, &parent, &after, &[MEMBER, "1"]), Ok(()));
}

/// The index was wrong before anybody typed. The old damage must not go on under a new yes.
#[test]
fn nothing_is_saved_on_top_of_a_broken_index() {
    let harm: [Harm; 4] = [
        ("an old customer was missing", &|d| {
            let at = entry(d, 4);
            d[at + 12] ^= 1;
        }),
        ("a record twice", &|d| {
            let at = entry(d, 4);
            d[at + 4] = 4;
        }),
        ("a page that leads to itself", &|d| {
            let at = entry(d, 4);
            d[at + 1] = 4;
        }),
        ("erased", &|d| d.fill(0)),
    ];
    let (input, parent, after) = replay("sccv");
    for (what, harm) in harm {
        let (mut before, mut now) = (parent.clone(), after.clone());
        harm(file(&mut before, INDEX));
        let why = |now: &BookSource| {
            let mut i = input.clone();
            i.parent_sha = book_sha(&before.files);
            i.draft.sha = book_sha(&now.files);
            check(&i, &before, now, None).expect_err(what)[0].why.clone()
        };
        let broken = "the index was broken before this job, so nobody can say that the record is found";
        assert_eq!(why(&now), broken, "{what}");
        // At the desk the old program can have written its index again. That one is judged alone.
        assert_eq!(whole_book("desk", &input, &before, &now, &["23"]), Ok(()), "{what}");
        assert_eq!(whole_book("import", &input, &before, &now, &["23"]), Err("side"), "{what}");
        harm(file(&mut now, INDEX));
        assert_eq!(why(&now), broken, "{what}");
        for kind in JOBS {
            assert_eq!(whole_book(kind, &input, &before, &now, &["23"]), Err("side"), "{kind}: {what}");
        }
    }
}

/// The book without the harm is right in all of these. But only a visit at the desk may bring it.
#[test]
fn an_edit_does_not_mend_a_broken_index() {
    let (input, mut parent, after) = edited();
    let at = entry(&parent.files[INDEX], 4);
    for harm in [&(|d: &mut Vec<u8>| d[at + 12] ^= 1) as &dyn Fn(&mut Vec<u8>), &|d| d[at + 1] = 4, &|d| d.fill(0)] {
        parent.files.insert(INDEX.into(), after.files[INDEX].clone());
        harm(file(&mut parent, INDEX));
        assert_eq!(answer(&input, &parent, &after), Err("side"));
    }
}

/// A new index in the place of a broken one keeps the rule and the shape of its keys.
#[test]
fn a_mended_index_is_made_by_the_same_rule() {
    let (input, parent, after) = replay("sccv");
    let at = entry(&parent.files[INDEX], 4);
    let breaks: [Harm; 3] =
        [("a wrong key", &|d| d[at + 12] ^= 1), ("a page that leads to itself", &|d| d[at + 1] = 4), ("erased", &|d| d.fill(0))];
    // A whole and readable index of another program, and two with another head.
    let other = replay("fluxo-1").2.files["BANNRO.NTX"].clone();
    let rules: [Harm; 4] = [
        ("a rule of another program", &|d| d.clone_from(&other)),
        ("a function around the column", &|d| d[22..36].copy_from_slice(b"str(codcli,5)\0")),
        ("a rule that nobody can read", &|d| d[22..35].copy_from_slice(b"alltrim(cod)\0")),
        ("another number of keys on a page", &|d| d[18] ^= 1),
    ];
    for (what, harm) in breaks {
        let mut before = parent.clone();
        harm(file(&mut before, INDEX));
        assert_eq!(whole_book("import", &input, &before, &after, &["23"]), Err("side"), "{what}");
        assert_eq!(whole_book("desk", &input, &before, &after, &["23"]), Ok(()), "{what}");
        for kind in JOBS {
            for (rule, harm) in &rules {
                let mut now = after.clone();
                harm(file(&mut now, INDEX));
                assert_eq!(whole_book(kind, &input, &before, &now, &["23"]), Err("side"), "{kind}: {what}, {rule}");
            }
        }
    }
}
