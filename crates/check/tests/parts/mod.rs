//! What each byte of a file is, said by the plain layout of the format. This shares no code with the readers of the checker.
use check::{BookFile, Role};

/// The name of the part for every byte, and the piece that it belongs to: the third column, the second row, the fifth key.
pub type Parts = Vec<(&'static str, usize)>;

fn two(d: &[u8], at: usize) -> usize {
    usize::from(d[at]) + 256 * usize::from(d[at + 1])
}

struct Paint(Parts);

impl Paint {
    fn on(&mut self, from: usize, len: usize, part: &'static str, piece: usize) {
        self.0[from..from + len].fill((part, piece));
    }
}

pub fn of(f: &BookFile, d: &[u8]) -> Parts {
    let whole = match f.role {
        Role::Table if f.columns.is_some() => return table(d),
        Role::Table => return stock(d),
        Role::Index if f.file.ends_with(".CDX") => return foxpro(d),
        Role::Index if f.file.ends_with(".NTX") => return clipper(d),
        Role::Memo => return memo(d),
        Role::Index => "stock index: one byte for each place",
        Role::Counter => "counter: any byte",
        Role::Words if f.frame.is_some() => "page: any byte",
        Role::Words => "words: any byte",
        Role::Kept => "kept: any byte",
    };
    let mut p = Paint((0..d.len()).map(|at| (whole, at)).collect());
    for (n, r) in f.ranges.iter().enumerate() {
        p.on(r.at, r.len, "place that the program writes", n);
    }
    p.0
}

fn table(d: &[u8]) -> Parts {
    let mut p = Paint(vec![("table: end mark", 0); d.len()]);
    for (from, len, part) in [
        (0, 1, "table: version"),
        (1, 3, "table: day"),
        (4, 4, "table: number of rows"),
        (8, 2, "table: where the rows start"),
        (10, 2, "table: length of a row"),
        (12, 16, "table: empty places of the head"),
        (28, 1, "table: mark for an index of the same name"),
        (29, 3, "table: empty places of the head"),
    ] {
        p.on(from, len, part, 0);
    }
    let (start, width, mut at, mut columns) = (two(d, 8), two(d, 10), 32, Vec::new());
    while d[at] != 13 {
        let (n, name) = (columns.len(), d[at..at + 11].iter().position(|b| *b == 0).unwrap_or(11));
        p.on(at, 32, "column: empty places", n);
        p.on(at, name, "column: name", n);
        p.on(at + name, 11 - name, "column: behind the name", n);
        p.on(at + 11, 1, "column: kind", n);
        p.on(at + 12, 4, "column: address in the old computer", n);
        p.on(at + 16, 1, "column: length", n);
        let plain = matches!(d[at + 11], b'C' | b'N');
        p.on(at + 17, 1, if plain { "column: decimals" } else { "column: decimals of a date or a memo" }, n);
        columns.push(usize::from(d[at + 16]) + if d[at + 11] == b'C' { 256 * usize::from(d[at + 17]) } else { 0 });
        at += 32;
    }
    p.on(at, 1, "table: end of the columns", 0);
    p.on(at + 1, start - at - 1, "table: behind the columns", 0);
    for row in 0..two(d, 4) {
        let mut at = start + row * width;
        let gone = d[at] == b'*';
        p.on(at, 1, "row: mark", row);
        at += 1;
        for (n, len) in columns.iter().enumerate() {
            p.on(at, *len, if gone { "deleted row: words" } else { "row: words" }, row * 1000 + n);
            at += len;
        }
    }
    p.0
}

/// The items of the cash register, 120 bytes each, without any head. The first one is never used.
fn stock(d: &[u8]) -> Parts {
    const COLUMNS: [(usize, usize); 13] =
        [(0, 24), (24, 7), (31, 1), (32, 1), (33, 4), (37, 4), (42, 4), (50, 14), (64, 4), (68, 4), (72, 2), (76, 30), (106, 4)];
    let mut p = Paint(vec![("item: bytes without a name", 0); d.len()]);
    for row in 0..d.len() / 120 {
        let from = row * 120;
        let empty = d[from + 50..from + 64] == [b' '; 14];
        p.on(from, 120, if empty { "empty item: any byte" } else { "item: bytes without a name" }, row * 1000);
        for (n, (at, len)) in COLUMNS.iter().enumerate().filter(|_| !empty) {
            p.on(from + at, *len, "item: words", row * 1000 + n);
        }
    }
    p.0
}

fn memo(d: &[u8]) -> Parts {
    let mut p = Paint(vec![("memo: blocks", 0); d.len()]);
    p.on(0, 4, "memo: next free block", 0);
    p.on(4, 508, "memo: rest of the head", 0);
    p.0
}

fn clipper(d: &[u8]) -> Parts {
    let mut p = Paint(vec![("index page: free bytes", 0); d.len()]);
    let (root, item, most) = (two(d, 4), two(d, 12), two(d, 18));
    assert_eq!((d.len(), root), (2048, 1024), "one page of keys");
    p.on(0, 1024, "index head: free bytes", 0);
    for (from, len, part) in [
        (0, 2, "index head: kind"),
        (2, 2, "index head: a count of the program for itself"),
        (4, 4, "index head: first page"),
        (8, 4, "index head: free page"),
        (12, 2, "index head: length of an entry"),
        (14, 2, "index head: length of a key"),
        (16, 2, "index head: decimals"),
        (18, 4, "index head: most and fewest keys"),
        (22, 1 + d[22..].iter().position(|b| *b == 0).expect("end"), "index head: rule"),
        (278, 1, "index head: one record for each key"),
    ] {
        p.on(from, len, part, 0);
    }
    let count = two(d, root);
    p.on(root, 2, "index page: number of keys", 0);
    for n in 0..=most {
        let at = root + two(d, root + 2 + 2 * n);
        p.on(root + 2 + 2 * n, 2, if n <= count { "index page: place of an entry" } else { "index page: place of a free entry" }, n);
        match n.cmp(&count) {
            std::cmp::Ordering::Less => {
                p.on(at, 4, "index entry: page below", n);
                p.on(at + 4, 4, "index entry: record", n);
                p.on(at + 8, item - 8, "index entry: key", n);
            }
            std::cmp::Ordering::Equal => p.on(at, 4, "index entry: page below", n),
            std::cmp::Ordering::Greater => p.on(at, item, "index page: free entry", n),
        }
    }
    p.0
}

/// The list of names, its page, the one index that it names, and the page of that one.
fn foxpro(d: &[u8]) -> Parts {
    assert_eq!(d.len(), 3072, "one page of keys");
    let mut p = Paint(vec![("", 0); d.len()]);
    for (n, head) in [0, 1536].into_iter().enumerate() {
        p.on(head, 1024, "index head: free bytes", n);
        for (from, len, part) in [
            (0, 4, "index head: first page"),
            (4, 4, "index head: free page"),
            (8, 4, "index head: a count of the program for itself"),
            (12, 2, "index head: length of a key"),
            (14, 2, "index head: kind"),
            (502, 10, "index head: direction and lengths of the rule"),
        ] {
            p.on(head + from, len, part, n);
        }
        let rule = two(d, head + 510);
        p.on(head + 512, rule, "index head: rule", n);
    }
    for (n, page) in [1024, 2560].into_iter().enumerate() {
        let (count, size) = (two(d, page + 2), usize::from(d[page + 23]));
        for (from, len, part) in [
            (0, 2, "index page: kind"),
            (2, 2, "index page: number of keys"),
            (4, 8, "index page: pages beside it"),
            (12, 2, "index page: number of free bytes"),
            (14, 10, "index page: how numbers are packed"),
        ] {
            p.on(page + from, len, part, n);
        }
        let (first, free) = (page + 24 + count * size, two(d, page + 12));
        (0..count).for_each(|i| p.on(page + 24 + i * size, size, "index entry: record and lengths", n * 1000 + i));
        p.on(first, free, "index page: free bytes", n);
        p.on(first + free, page + 512 - first - free, "index entry: letters of the keys", n);
    }
    p.0
}
