//! The second reader. It only knows bytes, and it is simple on purpose: it must not repeat a mistake of the first one.
mod index;

use check::Input;
use contract::{BookSource, BookTable, Proof, Reader, SideKind};

struct Cell {
    name: String,
    kind: String,
    at: usize,
    len: usize,
}

fn number(d: &[u8]) -> usize {
    d.iter().rev().fold(0, |n, &b| n * 256 + usize::from(b))
}

fn cells(table: &BookTable, data: &[u8]) -> Vec<Cell> {
    if table.reader == Reader::Fixed {
        let layout = table.layout.as_ref().expect("layout");
        return layout
            .columns
            .iter()
            .map(|c| Cell { name: c.name.clone(), kind: c.kind.clone(), at: c.at as usize, len: c.len as usize })
            .collect();
    }
    let mut at = 1;
    data[32..]
        .chunks(32)
        .take_while(|f| f[0] != 13)
        .map(|f| {
            let name = f[..11].iter().take_while(|b| **b != 0).map(|&b| char::from(b)).collect();
            let cell = Cell { name, kind: char::from(f[11]).to_string(), at, len: usize::from(f[16]) };
            at += cell.len;
            cell
        })
        .collect()
}

/// Start of the rows, bytes in a row, number of rows, and place and length of the key.
pub fn shape(table: &BookTable, data: &[u8]) -> (usize, usize, usize, (usize, usize)) {
    let key = cells(table, data).into_iter().find(|c| c.name == table.key_column).expect("key");
    let (start, width) = match &table.layout {
        Some(l) => (l.header_bytes as usize, l.record_bytes as usize),
        None => (number(&data[8..10]), number(&data[10..12])),
    };
    let rows = if table.layout.is_some() { (data.len() - start) / width } else { number(&data[4..8]) };
    (start, width, rows, (key.at, key.len))
}

fn from_hex(s: &str) -> Vec<u8> {
    (0..s.len() / 2).map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).expect("hex")).collect()
}

/// The bytes of a column that holds this text, in the way the program fills the rest.
fn filled(c: &Cell, stock: bool, text: &[u8]) -> Option<Vec<u8>> {
    if text.len() + usize::from(c.kind == "text-len") > c.len {
        return None;
    }
    let mut out = vec![b' '; c.len];
    let right = matches!(c.kind.as_str(), "N" | "F" | "digits") || stock && c.name == "STOCK";
    if c.kind == "text-len" {
        out.fill(0);
        out[0] = text.len() as u8;
        out[1..=text.len()].copy_from_slice(text);
    } else if right {
        out[c.len - text.len()..].copy_from_slice(text);
    } else {
        out[..text.len()].copy_from_slice(text);
    }
    Some(out)
}

/// The first column of this DBF line that holds what no number, no yes or no and no word can be.
fn cannot_hold(data: &[u8], line: &[u8], letters: text::Table) -> Option<String> {
    let mut at = 1;
    for f in data[32..].chunks(32).take_while(|f| f[0] != 13) {
        let cell = line[at..at + usize::from(f[16])].trim_ascii();
        at += usize::from(f[16]);
        let digits = cell.strip_prefix(b"-").or(cell.strip_prefix(b"+")).unwrap_or(cell);
        let (whole, part) = digits.split_at(digits.iter().position(|b| *b == b'.').unwrap_or(digits.len()));
        let part = part.strip_prefix(b".").unwrap_or(part);
        let long = part.iter().rposition(|b| *b != b'0').map_or(0, |n| n + 1);
        let number = whole.len() + part.len() > 0 && whole.iter().chain(part).all(u8::is_ascii_digit) && long <= usize::from(f[17]);
        let fine = match f[11] {
            b'N' | b'F' => cell.is_empty() || number,
            b'C' => cell.iter().all(|b| letters.letter(*b).is_some()),
            b'L' => cell.is_empty() || b"?TtFfYyNn".contains(&cell[0]),
            _ => true,
        };
        if !fine {
            return Some(f[..11].iter().take_while(|b| **b != 0).map(|&b| char::from(b)).collect());
        }
    }
    None
}

/// A whole number without a zero or a sign in front, as every old program here writes one.
fn plain(n: &[u8]) -> bool {
    n == b"0" || (!n.is_empty() && n[0] != b'0' && n.iter().all(u8::is_ascii_digit))
}

/// What a person takes for the same key.
fn alike(kind: &str, stock: bool, key: &[u8]) -> String {
    let text: String = key.iter().filter(|b| **b != 0).map(|&b| char::from(b)).collect();
    let text = if kind == "text-len" { text.chars().skip(1).collect() } else { text };
    let text = text.trim();
    match text.parse::<f64>() {
        Ok(n) if stock || matches!(kind, "N" | "F") => format!("{n:.4}"),
        _ => text.to_ascii_uppercase(),
    }
}

/// `real` is the save as it was, `i` is what the runner says about `new`.
pub fn holds_what_was_asked(real: &Input, i: &Input, old: &BookSource, new: &BookSource) -> Result<(), String> {
    let no = |why: &str| Err(why.to_owned());
    let map = &real.map;
    if !old.files.keys().eq(new.files.keys()) {
        return no("other files");
    }
    let stock = map.file == "KEYSHOP.TBL";
    for (name, before) in old.files.iter().filter(|(n, _)| **n != map.file) {
        let after = &new.files[name];
        let rule = map.side_changes.iter().any(|s| s.file == *name && s.column.is_none());
        if before != after && (!rule || after.len() < before.len()) {
            return Err(format!("{name} changed"));
        }
        // The cash register: the places that change in 653 runs of it, and what stands there.
        let places: &[(std::ops::Range<usize>, &str)] = match name.as_str() {
            "KEYSHOP.POS" => &[(0..1, "one more"), (627..628, "one more")],
            "POLE.DAT" => &[(0..40, "the sign"), (58..59, "")],
            "WLSDFKJN.DRY" => &[(82..86, "digits"), (116..118, "digits"), (119..121, "digits")],
            _ => &[],
        };
        if stock && name != "KEYSHOP.IDX" && (before != after || name == "KEYSHOP.POS") {
            let (mut a, mut b) = (before.clone(), after.clone());
            for (place, what) in places {
                let (Some(x), Some(y)) = (a.get_mut(place.clone()), b.get_mut(place.clone())) else {
                    return Err(format!("{name} is cut"));
                };
                let fine = match *what {
                    "one more" => y[0] == x[0].wrapping_add(1) && y[0] > 0,
                    "digits" => y.iter().all(u8::is_ascii_digit),
                    "the sign" => {
                        x == y
                            || y.starts_with(b"WELCOME TO                   SAMPLE SHOP")
                            || y.starts_with(b"REGISTER IS CLOSED    PLEASE USE ANOTHER")
                    }
                    _ => true,
                };
                if !fine {
                    return Err(format!("{name}: {what}"));
                }
                x.fill(0);
                y.fill(0);
            }
            if a != b {
                return Err(format!("{name}: a byte that the program does not touch"));
            }
        }
        if before != after && name.ends_with(".DBF") {
            // The old lines of another table, the fields before them and the mark after them. Only whole lines are new.
            let (start, width, rows) = (number(&before[8..10]), number(&before[10..12]), number(&before[4..8]));
            let old_lines = start + rows * width;
            let more = after.len() - before.len();
            let same = before[0] == after[0] && before[8..old_lines] == after[8..old_lines] && before.last() == after.last();
            if !same || !more.is_multiple_of(width) || number(&after[4..8]) != rows + more / width {
                return Err(format!("{name}: an old line"));
            }
            let letters = text::Table::by_name(&new.storage_table).expect("letters");
            if let Some(column) = after[old_lines..after.len() - 1].chunks(width).find_map(|line| cannot_hold(after, line, letters)) {
                return Err(format!("{name}: no value for {column}"));
            }
            if before[1..4] != after[1..4] && ![[26, 12, 31], [126, 12, 31]].contains(&[after[1], after[2], after[3]]) {
                return Err(format!("{name}: the day"));
            }
        }
    }
    let table = old.tables.iter().find(|t| t.file == map.file).expect("table");
    let (a, b) = (&old.files[&map.file], &new.files[&map.file]);
    let edit = matches!(real.draft.proof, Proof::Edit { .. });
    let (start, width, rows, _) = shape(table, a);
    let dbf = table.layout.is_none();
    if b.len() < start || dbf && (a[0] != b[0] || a[8..start] != b[8..start]) || !dbf && a[..start] != b[..start] {
        return no("header");
    }
    let more = usize::from(!edit && !stock);
    if b.len() != a.len() + more * width || dbf && (number(&b[4..8]) != rows + more || b.last() != a.last()) {
        return no("size");
    }
    if dbf && a[1..4] != b[1..4] && ![[26, 12, 31], [126, 12, 31]].contains(&[b[1], b[2], b[3]]) {
        return no("the day of the header");
    }
    let row = |d: &[u8], n: usize| d[start + n * width..start + (n + 1) * width].to_vec();
    let differs: Vec<usize> = (0..rows).filter(|&n| row(a, n) != row(b, n)).collect();
    let place = match (&differs[..], more) {
        ([], 1) => rows,
        ([n], 0) => *n,
        _ => return no("old rows"),
    };
    if dbf && b[start + place * width] != b' ' {
        return no("deletion mark");
    }
    let (Proof::Add { typed, .. } | Proof::Edit { typed, .. }) = &i.draft.proof else { return no("proof") };
    let (Proof::Add { typed: truth, .. } | Proof::Edit { typed: truth, .. }) = &real.draft.proof else { return no("proof") };
    let now = row(b, place);
    let was = if more == 1 { row(a, rows - 1) } else { row(a, place) };
    let columns = cells(table, b);
    let named = |at: usize| columns.iter().any(|c| (c.at..c.at + c.len).contains(&at));
    // Bytes that no column names: as in the row before, or empty.
    let gaps: Vec<usize> = (usize::from(dbf)..width).filter(|&n| !named(n)).collect();
    let one = |gap: &[usize]| {
        let same = gap.iter().all(|&n| now[n] == was[n]);
        same || more == 1 && (gap.iter().all(|&n| now[n] == 0) || gap.iter().all(|&n| now[n] == b' '))
    };
    if !gaps.chunk_by(|a, b| a + 1 == *b).all(one) {
        return no("unused bytes");
    }
    let asked = i.job.values().expect("values");
    for c in &columns {
        let cell = &now[c.at..c.at + c.len];
        let rule = map.side_changes.iter().find(|s| s.file == map.file && s.column.as_ref() == Some(&c.name)).map(|s| s.kind);
        let the_box = map.boxes.iter().find(|b| b.column == c.name);
        let is_key = c.name == map.key_column;
        let is = |text: &[u8]| filled(c, stock, text).is_some_and(|whole| whole == cell);
        let good = match (the_box.filter(|b| asked.contains_key(&b.key)), rule) {
            (Some(b), _) => {
                // The bytes that were captured on the old computer, or the letters of a key that the dice changed.
                let same = real.job.values().expect("values").get(&b.key) == asked.get(&b.key);
                let text = if same { from_hex(&truth.asked_bytes[&b.key]) } else { asked[&b.key].clone().into_bytes() };
                let whole = b.number.as_ref().is_some_and(|n| n.places == 0 && b.mask.is_none());
                is(&text)
                    && (!whole || same || plain(&text))
                    && (!stock || !is_key || text.iter().all(u8::is_ascii_digit))
                    && asked[&b.key].chars().all(|l| map.text.proven_letters.contains(l))
            }
            (None, Some(SideKind::Date)) => cell == b"20261231" || edit && *cell == was[c.at..c.at + c.len],
            (None, Some(_)) if edit => true,
            // The register stores these counters in binary. A printed '0' would mean 48.
            (None, Some(SideKind::Counter)) if stock => cell.iter().all(|&byte| byte == 0),
            (None, Some(_)) => {
                let (nul, blank) =
                    (cell.iter().all(|&x| x == 0), cell.iter().all(|&x| x == b' ') && !c.kind.contains("-le") && c.kind != "u8");
                blank && !["N", "F", "L"].contains(&c.kind.as_str())
                    || !dbf && nul
                    || c.kind == "L" && cell == b"F"
                    || c.kind != "L" && is(b"0")
            }
            (None, None) if edit => *cell == was[c.at..c.at + c.len],
            (None, None) if is_key => {
                let text = cell.trim_ascii();
                plain(text) && is(text)
            }
            (None, None) => cell.iter().all(|&x| x == b' '),
        };
        if !good {
            return Err(format!("column {} of the row", c.name));
        }
        if is_key {
            if (0..rows)
                .filter(|&n| n != place)
                .any(|n| alike(&c.kind, stock, &row(b, n)[c.at..c.at + c.len]) == alike(&c.kind, stock, cell))
            {
                return no("the key is taken");
            }
            let captured = the_box.and_then(|b| truth.asked_bytes.get(&b.key));
            let same = is(&captured.map_or_else(|| truth.file_row_key.clone().into_bytes(), |hex| from_hex(hex)));
            let said = if same {
                truth.file_row_key.clone().into_bytes()
            } else if c.kind == "text-len" {
                cell[1..].iter().copied().take(usize::from(cell[0])).collect()
            } else {
                cell.trim_ascii().to_vec()
            };
            if [&typed.changed_row_key, &typed.file_row_key, &typed.screen_row_key].iter().any(|k| k.as_bytes() != said) {
                return no("the runner names another row");
            }
        }
    }
    let all: Vec<_> = (0..rows + more)
        .map(|n| {
            let (row, columns) = (row(b, n), &columns);
            move |name: &str| columns.iter().find(|c| c.name == name).map(|c| row[c.at..c.at + c.len].to_vec()).expect("column")
        })
        .collect();
    for rule in map.side_changes.iter().filter(|s| s.kind == SideKind::Index) {
        let (before, after) = (&old.files[&rule.file], &new.files[&rule.file]);
        let good = match rule.file.as_str() {
            // It has its own rule below.
            "KEYSHOP.IDX" => true,
            // The program's list of diskettes: the number is the first column.
            "DISKNR.NTX" => {
                let d = &new.files["DISKNRS.DBF"];
                let (start, width) = (number(&d[8..10]), number(&d[10..12]));
                let list: Vec<_> = (0..number(&d[4..8])).map(|n| move |_: &str| d[start + n * width + 1..][..5].to_vec()).collect();
                let marked = (0..list.len()).all(|n| matches!(d[start + n * width], b' ' | b'*'));
                marked && index::good(&rule.file, before, after, &list)
            }
            _ => index::good(&rule.file, before, after, &all) && (edit || before != after),
        };
        if !good {
            return Err(format!("the index {}", rule.file));
        }
    }
    if stock {
        let key = String::from_utf8_lossy(&now[50..64]).trim().parse::<u64>().unwrap_or(0);
        let mut index = old.files["KEYSHOP.IDX"].clone();
        index[place] = (key % 256) as u8;
        if index != new.files["KEYSHOP.IDX"] {
            return no("the index");
        }
    }
    let count = |d: &[u8]| if stock { (0..rows).filter(|&n| row(d, n)[50..64] != [b' '; 14]).count() } else { rows } as u32;
    let (before, after) = (count(a), if stock { count(b) } else { (rows + more) as u32 });
    if (typed.rows_before, typed.rows_after) != (before, after)
        || !typed.reopened_same
        || typed.asked != *asked
        || typed.found != *asked
        || typed.screen_readback != *asked
        || typed.asked_bytes != typed.found_bytes
    {
        return no("the runner says something else");
    }
    Ok(())
}
