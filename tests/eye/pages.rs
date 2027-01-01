use contract::Rows;
use text::Table;

pub struct Page {
    pub name: String,
    pub rows: Rows,
    pub table: Table,
    pub bytes: Vec<u8>,
    pub attrs: Vec<u8>,
}

fn unpack(value: &serde_json::Value) -> Vec<u8> {
    let mut out = Vec::new();
    let mut bits = 0u32;
    let mut n = 0;
    for b in value.as_str().unwrap().bytes().take_while(|b| *b != b'=') {
        let digit = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".iter().position(|&v| b == v).unwrap();
        bits = (bits << 6) | digit as u32;
        n += 6;
        if n >= 8 {
            n -= 8;
            out.push((bits >> n) as u8);
        }
    }
    assert_eq!(out.len(), 2000);
    out
}

pub fn recorded() -> Vec<Page> {
    let data: serde_json::Value = serde_json::from_str(include_str!("../../apps/web/test/look/frames/sccv.json")).unwrap();
    assert_eq!((data["rows"].as_u64(), data["cols"].as_u64()), (Some(25), Some(80)));
    let frames = data["screens"].as_array().unwrap();
    assert_eq!(frames.len(), 21);
    frames
        .iter()
        .map(|f| Page {
            name: f["step"].as_str().unwrap().to_owned(),
            table: Table::by_name(data["table"].as_str().unwrap()).unwrap(),
            rows: Rows::R25,
            bytes: unpack(&f["cells"]),
            attrs: unpack(&f["colours"]),
        })
        .collect()
}

pub fn glyph(c: char) -> Option<[u8; 16]> {
    let data = include_bytes!("../../crates/eye/spleen.dat");
    let point = (c as u32).to_le_bytes();
    data.as_chunks::<20>().0.iter().find(|item| item[..4] == point).map(|item| item[4..].try_into().unwrap())
}

pub fn alphabet(t: Table) -> Vec<u8> {
    (32..=255).filter(|&b| t.picture(b).and_then(glyph).is_some_and(|bits| b == 32 || bits != [0; 16])).collect()
}

/// Without the few line drawings that differ from another letter in one dot only. A chart with both is refused.
pub fn apart(t: Table) -> Vec<u8> {
    let bits = |b: u8| u128::from_be_bytes(t.picture(b).and_then(glyph).unwrap());
    let mut out: Vec<u8> = Vec::new();
    for b in alphabet(t) {
        if out.iter().all(|&old| (bits(old) ^ bits(b)).count_ones() >= 2) {
            out.push(b);
        }
    }
    out
}

pub fn random(seed: u32) -> impl FnMut() -> u32 {
    let mut state = seed;
    move || {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        state
    }
}

pub fn page(table: Table, rows: Rows, seed: u32) -> Page {
    let mut draw = random(seed);
    let letters = alphabet(table);
    let n = rows.count() * 80;
    assert!(letters.len() > 100);
    Page {
        name: format!("{}-{seed}", table.name()),
        rows,
        table,
        bytes: (0..n).map(|_| letters[draw() as usize % letters.len()]).collect(),
        attrs: (0..n).map(|_| [7, 0x4f, 0x31][draw() as usize % 3]).collect(),
    }
}
