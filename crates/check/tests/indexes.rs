//! The program finds a record through its own index. A record that the index does not know is lost for the shop.
mod saves;

use check::{Input, book_sha, check};
use contract::BookSource;
use saves::{edit_of, edited, replay, whole_book};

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
        ("marjan-1", &["PROGNAME.NTX", "PROGDISK.NTX", "PROGCAT.NTX"]),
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

/// These formats we cannot read. We only see that an index with the name of the table did not change at all.
#[test]
fn an_index_that_we_cannot_read_must_at_least_change() {
    for (id, names) in [("alankar", &["ADDRESS.CDX"][..]), ("camera3", &["SOCIOS01.CDX", "SOCIOS02.CDX"]), ("kiosk-1", &["KUNDEN.IDX"])] {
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

/// Nothing is claimed about an index that was not right before we came, or that is made in a way we do not know.
#[test]
fn an_index_that_we_do_not_understand_does_not_stop_a_save() {
    let (input, parent, after) = replay("sccv");
    let harm: [Harm; 4] = [
        ("an old customer was missing", &|d| {
            let at = entry(d, 4);
            d[at + 12] ^= 1;
        }),
        ("equal keys are left out", &|d| d[278] = 1),
        ("a rule with a function that we do not know", &|d| d[22..35].copy_from_slice(b"alltrim(cod)\0")),
        ("a newer kind", &|d| d[0] = 7),
    ];
    for (what, harm) in harm {
        let (mut before, mut now) = (parent.clone(), after.clone());
        harm(file(&mut before, INDEX));
        harm(file(&mut now, INDEX));
        assert_eq!(answer(&input, &before, &now), Ok(()), "{what}");
    }
}

/// Marjan keeps a list of diskettes of its own. A program on a diskette that is there already does not touch it.
#[test]
fn an_index_of_another_table_may_stay_as_it_was() {
    let (input, parent, mut after) = replay("marjan-1");
    for name in ["DISKNR.NTX", "DISKNRS.DBF"] {
        *file(&mut after, name) = parent.files[name].clone();
    }
    assert_eq!(answer(&input, &parent, &after), Ok(()));
}
