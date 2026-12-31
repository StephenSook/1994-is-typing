//! The judge's own look into the indexes of the captured programs. What each one holds was read from its header by hand.

/// Index, and the columns of its key: name, and '0' for zeros in front or 'A' for capitals.
const KNOWN: [(&str, &[(&str, char)]); 6] = [
    ("CVICLI1.NTX", &[("CODCLI", '0')]),
    ("BANNRO.NTX", &[("NCONTA", ' ')]),
    ("BANCONT.NTX", &[("BANCO", ' ')]),
    ("PROGNAME.NTX", &[("NAME", 'A'), ("DISKNR", ' ')]),
    ("PROGDISK.NTX", &[("DISKNR", ' '), ("CATNR", ' '), ("NAME", 'A')]),
    ("PROGCAT.NTX", &[("CATNR", ' '), ("NAME", 'A')]),
];

fn n(d: &[u8], at: usize, len: usize) -> Option<usize> {
    Some(super::number(d.get(at..at + len)?))
}

fn entries(d: &[u8], at: usize, depth: usize, out: &mut Vec<(usize, Vec<u8>)>) -> Option<()> {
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
    let count = n(d, at, 2)?;
    for i in 0..=count {
        let item = n(d, at + 2 + 2 * i, 2)?;
        if item < 4 + 2 * most || item + 4 > 1024 || i < count && item + 8 + len > 1024 {
            return None;
        }
        match n(d, at + item, 4)? {
            0 => {}
            page => entries(d, page, depth + 1, out)?,
        }
        if i < count {
            out.push((n(d, at + item + 4, 4)?, d[at + item + 8..at + item + 8 + len].to_vec()));
        }
    }
    Some(())
}

/// `rows` holds, for each row, the bytes of a column by name.
pub fn good(name: &str, old: &[u8], new: &[u8], rows: &[impl Fn(&str) -> Vec<u8>]) -> bool {
    let Some((_, columns)) = KNOWN.iter().find(|(file, _)| *file == name) else { return true };
    let words = |d: &[u8]| d[22..278].iter().take_while(|b| **b != 0).copied().collect::<Vec<u8>>();
    let free = |d: &[u8]| n(d, 8, 4).is_some_and(|at| at % 1024 == 0 && (at == 0 || at + 1024 <= d.len()));
    if new.len() < 1024 || new[..2] != [6, 0] || new[12..22] != old[12..22] || words(new) != words(old) || new[278] != 0 || !free(new) {
        return false;
    }
    let mut found = Vec::new();
    if entries(new, super::number(&new[4..8]), 0, &mut found).is_none() || !found.windows(2).all(|w| w[0].1 <= w[1].1) {
        return false;
    }
    found.sort();
    found.len() == rows.len()
        && found.iter().zip(rows).enumerate().all(|(i, ((number, key), row))| {
            let want: Vec<(u8, bool)> = columns
                .iter()
                .flat_map(|(column, how)| {
                    row(column).into_iter().map(move |b| match how {
                        '0' if b == b' ' => (b'0', true),
                        // The checker does not say how a letter with an accent looks as a capital.
                        'A' => (b.to_ascii_uppercase(), b.is_ascii()),
                        _ => (b, true),
                    })
                })
                .collect();
            *number == i + 1 && want.len() == key.len() && want.iter().zip(key).all(|((w, sure), k)| !sure || w == k)
        })
}
