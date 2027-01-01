//! The FoxPro indexes of the real books, one made by hand with pages over pages, and random damage.
use book::cdx::{Cdx, read};
use std::fs;

const REAL: [(&str, &str, &str, &str, usize); 3] = [
    ("../../programs/camera3/book/SOCIOS01.CDX", "SOCIOS01", "EAC(NOME_SOCIO)", "SAMPLE, ANITA ABACATE            ", 33),
    ("../../programs/camera3/book/SOCIOS02.CDX", "SOCIOS02", "NUME_SOCIO", "", 8),
    (
        "../../programs/alankar/book/ADDRESS.CDX",
        "ADDNAME",
        "ADDRESS->CLIENTID + ADDRESS->NAME",
        "MISC      SAMPLE, ANIL MANGO                      ",
        50,
    ),
];

fn index(d: &[u8]) -> Option<Cdx<'_>> {
    read(d, |rule| rule == "NUME_SOCIO")
}

#[test]
fn reads_every_index_of_the_real_books() {
    for (path, name, rule, first, len) in REAL {
        let bytes = fs::read(path).expect(path);
        let cdx = index(&bytes).expect(path);
        let [tag] = &cdx.tags[..] else { panic!("{path}") };
        assert_eq!((tag.name.trim_ascii_end(), tag.expression, tag.key_len), (name.as_bytes(), rule, len), "{path}");
        assert_eq!((tag.unique, tag.partial), (path.contains("SOCIOS"), false), "{path}");
        assert!(tag.entries.iter().map(|e| e.0).eq(1..=22), "{path}");
        assert!(tag.entries.windows(2).all(|w| w[0].1 < w[1].1), "{path}");
        assert!(tag.entries.iter().all(|e| e.1.len() == len), "{path}");
        // A number is eight bytes, the largest first, with the first bit turned over: 1, and 2.
        let number = vec![vec![0xbf, 0xf0, 0, 0, 0, 0, 0, 0], vec![0xc0, 0, 0, 0, 0, 0, 0, 0]];
        let found: Vec<_> = tag.entries[..2].iter().map(|e| e.1.clone()).collect();
        assert!(if first.is_empty() { found == number } else { found[0] == first.as_bytes() }, "{path}");
    }
}

/// An index by hand: key pages from 2048 on, and over them one page that leads to all.
fn by_hand(leaves: &[&[(u32, &[u8; 4])]]) -> Vec<u8> {
    let put = |d: &mut Vec<u8>, at: usize, b: &[u8]| d[at..at + b.len()].copy_from_slice(b);
    let root = 2560 + 512 * leaves.len();
    let mut d = vec![0; root + 512];
    let header = |d: &mut Vec<u8>, at: usize, root: u32, key: u16, kind: u8, rule: &[u8]| {
        put(d, at, &root.to_le_bytes());
        put(d, at + 12, &key.to_le_bytes());
        d[at + 14] = kind;
        put(d, at + 512, rule);
    };
    header(&mut d, 0, 1024, 10, 0xe0, b"");
    header(&mut d, 1536, root as u32, 4, 0x60, b"NAME");
    let keys = |d: &mut Vec<u8>, at: usize, kind: u16, beside: [u32; 2], items: &[(u32, &[u8])]| {
        let (mut end, bytes) = (at + 512, 3 * items.len());
        put(d, at, &kind.to_le_bytes());
        put(d, at + 2, &(items.len() as u16).to_le_bytes());
        put(d, at + 4, &beside[0].to_le_bytes());
        put(d, at + 8, &beside[1].to_le_bytes());
        put(d, at + 14, &0xffffu32.to_le_bytes());
        put(d, at + 18, &[15, 15, 16, 4, 4, 3]);
        for (i, (record, key)) in items.iter().enumerate() {
            put(d, at + 24 + 3 * i, &record.to_le_bytes()[..3]);
            end -= key.len();
            put(d, end, key);
        }
        put(d, at + 12, &((end - at - 24 - bytes) as u16).to_le_bytes());
    };
    keys(&mut d, 1024, 3, [u32::MAX; 2], &[(1536, b"TAG       ")]);
    let place = |i: usize| 2560 + 512 * i as u32;
    for (i, leaf) in leaves.iter().enumerate() {
        let beside = [if i == 0 { u32::MAX } else { place(i - 1) }, if i + 1 == leaves.len() { u32::MAX } else { place(i + 1) }];
        let items: Vec<(u32, &[u8])> = leaf.iter().map(|(n, k)| (*n, &k[..])).collect();
        keys(&mut d, place(i) as usize, 2, beside, &items);
        let (record, key) = leaf.last().expect("a key");
        let at = root + 12 + 12 * i;
        put(&mut d, at, *key);
        put(&mut d, at + 4, &record.to_be_bytes());
        put(&mut d, at + 8, &place(i).to_be_bytes());
    }
    put(&mut d, root, &[1, 0, leaves.len() as u8, 0, 255, 255, 255, 255, 255, 255, 255, 255]);
    d
}

const TWO: [&[(u32, &[u8; 4])]; 2] = [&[(2, b"ANNA"), (3, b"BERT")], &[(1, b"CARL"), (4, b"DORA")]];

#[test]
fn reads_pages_under_a_page() {
    let d = by_hand(&TWO);
    let cdx = read(&d, |_| false).expect("index");
    let found: Vec<_> = cdx.tags[0].entries.iter().map(|(n, k)| (*n, &k[..])).collect();
    assert_eq!(found, [(2, &b"ANNA"[..]), (3, b"BERT"), (1, b"CARL"), (4, b"DORA")]);
    assert_eq!(cdx.live.iter().copied().collect::<Vec<_>>(), (0..8).map(|n| n * 512).collect::<Vec<_>>());
}

#[test]
fn refuses_what_would_lead_a_program_astray() {
    let root = 2560 + 1024;
    let mut through = Vec::new();
    for (what, at, byte) in [
        ("the free page is a page of keys", 1536 + 5, 10),
        ("the free page is not in the file", 1536 + 6, 1),
        ("the free page of the list is the root", 5, 4),
        ("a page that leads to itself", root + 12 + 10, 14),
        ("the last key under a page is another", root + 12, b'X'),
        ("the last record under a page is another", root + 12 + 7, 9),
        ("a page does not know the next one", 2560 + 9, 0),
        ("the free bytes are counted wrong", 2560 + 12, 1),
        ("the bits do not fill an item", 2560 + 20, 15),
        ("a page of another kind", 2560, 4),
        ("keys that go down", 1536 + 502, 1),
        ("a tag that is no index of many", 1536 + 14, 0x20),
        ("keys without a length", 1536 + 12, 0),
        ("the list of names with a rule", 512, b'X'),
    ] {
        let mut d = by_hand(&TWO);
        assert_ne!(d[at], byte, "{what}");
        d[at] = byte;
        if read(&d, |_| false).is_some() {
            through.push(what);
        }
    }
    assert!(through.is_empty(), "{through:?}");
    for d in [vec![], vec![0; 3072], by_hand(&TWO)[..3584].to_vec(), by_hand(&TWO)[..4095].to_vec()] {
        assert!(read(&d, |_| false).is_none(), "{}", d.len());
    }
}

/// Damage anywhere is an answer or None. Nothing stops the program, and nothing runs for ever.
#[test]
fn random_damage_never_stops_the_reader() {
    let mut books: Vec<Vec<u8>> = REAL.iter().map(|r| fs::read(r.0).expect("bytes")).collect();
    books.push(by_hand(&TWO));
    let mut seed = 7u64;
    let mut next = |n: usize| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (seed >> 33) as usize % n
    };
    let (mut none, mut some) = (0, 0);
    for _ in 0..40_000 {
        let mut d = books[next(4)].clone();
        for _ in 0..=next(3) {
            let at = next(d.len());
            d[at] = next(256) as u8;
        }
        if next(8) == 0 {
            d.truncate(next(d.len()));
        }
        *(if index(&d).is_some() { &mut some } else { &mut none }) += 1;
    }
    assert!(none > 5_000 && some > 5_000, "{none} {some}");
}
