//! The judge's own look into the indexes of the captured programs. What each one holds was read from its header by hand.

/// Index, and the columns of its key: name, and '0' for zeros in front, 'A' for capitals, '8' for a number in eight bytes.
const KNOWN: [(&str, &[(&str, char)]); 10] = [
    ("DISKNR.NTX", &[("DISKNR", ' ')]),
    ("CVICLI1.NTX", &[("CODCLI", '0')]),
    ("BANNRO.NTX", &[("NCONTA", ' ')]),
    ("BANCONT.NTX", &[("BANCO", ' ')]),
    ("PROGNAME.NTX", &[("NAME", 'A'), ("DISKNR", ' ')]),
    ("PROGDISK.NTX", &[("DISKNR", ' '), ("CATNR", ' '), ("NAME", 'A')]),
    ("PROGCAT.NTX", &[("CATNR", ' '), ("NAME", 'A')]),
    ("ADDRESS.CDX", &[("CLIENTID", ' '), ("NAME", ' ')]),
    ("SOCIOS01.CDX", &[("NOME_SOCIO", ' ')]),
    ("SOCIOS02.CDX", &[("NUME_SOCIO", '8')]),
];

fn n(d: &[u8], at: usize, len: usize) -> Option<usize> {
    Some(super::number(d.get(at..at + len)?))
}

/// The number of pages from here on down.
fn entries(d: &[u8], at: usize, depth: usize, out: &mut Vec<(usize, Vec<u8>)>) -> Option<usize> {
    let (len, most) = (n(d, 14, 2)?, n(d, 18, 2)?);
    if depth > 9 || at == 0 || at % 1024 != 0 || at + 1024 > d.len() || n(d, at, 2)? > most {
        return None;
    }
    // The next new key goes into one of the free places, so all places stand in the list, and each one once.
    let mut places = (0..=most).map(|i| n(d, at + 2 + 2 * i, 2)).collect::<Option<Vec<_>>>()?;
    places.sort_unstable();
    if places.iter().enumerate().any(|(i, place)| *place != 4 + 2 * most + i * (len + 8)) {
        return None;
    }
    let (count, mut pages) = (n(d, at, 2)?, 1);
    for i in 0..=count {
        let item = n(d, at + 2 + 2 * i, 2)?;
        if item < 4 + 2 * most || item + 4 > 1024 || i < count && item + 8 + len > 1024 {
            return None;
        }
        match n(d, at + item, 4)? {
            0 => {}
            page => pages += entries(d, page, depth + 1, out)?,
        }
        if i < count {
            out.push((n(d, at + item + 4, 4)?, d[at + item + 8..at + item + 8 + len].to_vec()));
        }
    }
    Some(pages)
}

/// A FoxPro page that is the whole tree. All the real ones are.
fn foxpro(d: &[u8], at: usize, len: usize, fill: u8) -> Option<Vec<(usize, Vec<u8>)>> {
    let d = d.get(at..at + 512)?;
    let (count, bits, size) = (n(d, 2, 2)?, [d[20], d[21], d[22]].map(u32::from), usize::from(d[23]));
    let full = bits.map(|b| 2usize.checked_pow(b).map(|n| n - 1));
    let masks = [n(d, 14, 4), n(d, 18, 1), n(d, 19, 1)];
    if d[..2] != [3, 0] || d[4..12] != [255; 8] || bits.iter().sum::<u32>() as usize != 8 * size || size == 0 || full != masks {
        return None;
    }
    let first = 24 + count * size;
    let (mut end, mut out) = (512usize, Vec::<(usize, Vec<u8>)>::new());
    for i in 0..count {
        let item = n(d, 24 + i * size, size)?;
        let (record, same, rest) = (item % (1 << bits[0]), (item >> bits[0]) % (1 << bits[1]), item >> (bits[0] + bits[1]));
        let mut key = if same == 0 { vec![] } else { out.last()?.1.get(..same)?.to_vec() };
        let own = len.checked_sub(same + rest)?;
        end = end.checked_sub(own).filter(|end| *end >= first)?;
        key.extend(&d[end..end + own]);
        key.resize(len, fill);
        out.push((record, key));
    }
    (n(d, 12, 2)? == end - first).then_some(out)
}

/// Two headers, the page with the one name, and the page with the keys.
fn foxpro_entries(old: &[u8], new: &[u8], fill: u8) -> Option<Vec<(usize, Vec<u8>)>> {
    let free = |at: usize| [[0; 4], [255; 4]].iter().any(|none| new[at + 4..at + 8] == *none);
    let head = |at: usize| new[at..at + 4] == old[at..at + 4] && new[at + 12..at + 1024] == old[at + 12..at + 1024] && free(at);
    if new.len() != old.len() || !head(0) || !head(1536) || foxpro(new, 1024, 10, b' ')? != foxpro(old, 1024, 10, b' ')? {
        return None;
    }
    foxpro(new, 2560, n(new, 1548, 2)?, fill)
}

fn clipper_entries(old: &[u8], new: &[u8]) -> Option<Vec<(usize, Vec<u8>)>> {
    let words = |d: &[u8]| d[22..278].iter().take_while(|b| **b != 0).copied().collect::<Vec<u8>>();
    if new.len() < 1024
        || new[..2] != [6, 0]
        || new[12..22] != old[12..22]
        || words(new) != words(old)
        || new[22 + words(new).len()..1024].iter().any(|b| *b != 0)
    {
        return None;
    }
    let mut found = Vec::new();
    let pages = entries(new, super::number(&new[4..8]), 0, &mut found)?;
    // All real ones fill the file with pages in use. A free page is one behind them, and none of them has one.
    (new[8..12] == [0; 4] && new.len() == 1024 * (1 + pages)).then_some(found)
}

/// `rows` holds, for each row, the bytes of a column by name.
pub fn good(name: &str, old: &[u8], new: &[u8], rows: &[impl Fn(&str) -> Vec<u8>]) -> bool {
    let known = KNOWN.iter().find(|(file, _)| *file == name);
    let eight = known.is_some_and(|(_, columns)| columns[0].1 == '8');
    let found = match &name[name.len() - 4..] {
        ".NTX" => clipper_entries(old, new),
        ".CDX" => foxpro_entries(old, new, if eight { 0 } else { b' ' }),
        _ => return true,
    };
    let Some(mut found) = found else { return false };
    let Some((_, columns)) = known else { return false };
    if !found.windows(2).all(|w| w[0].1 <= w[1].1) {
        return false;
    }
    found.sort();
    found.len() == rows.len()
        && found.iter().zip(rows).enumerate().all(|(i, ((number, key), row))| {
            let want: Vec<u8> = columns.iter().flat_map(|(column, how)| piece(&row(column), *how)).collect();
            *number == i + 1 && want == *key
        })
}

fn piece(cell: &[u8], how: char) -> Vec<u8> {
    match how {
        '0' => cell.iter().map(|b| if *b == b' ' { b'0' } else { *b }).collect(),
        // Marjan leaves a letter with an accent as it is. Its captures show that.
        'A' => cell.to_ascii_uppercase(),
        '8' => {
            let n: f64 = String::from_utf8_lossy(cell).trim().parse().unwrap_or(-1.0);
            let mut bytes = n.to_be_bytes();
            bytes[0] ^= 0x80;
            bytes.to_vec()
        }
        _ => cell.to_vec(),
    }
}
