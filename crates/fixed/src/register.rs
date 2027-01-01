//! D H Cash Register uses a fixed number of places, including gaps between items.
use crate::{FileError, FileProblem, error};
use contract::{Diff, FixedLayout, Folder, Refused, SideChange, SideKind};

pub(crate) const FILE: &str = "KEYSHOP.TBL";
pub(crate) const INDEX: &str = "KEYSHOP.IDX";

pub(super) fn validate(layout: &FixedLayout, data: &[u8]) -> Result<(), FileError> {
    let has = |name, kind, at, len| layout.columns.iter().any(|c| c.name == name && c.kind == kind && c.at == at && c.len == len);
    if layout.header_bytes != 120
        || layout.record_bytes != 120
        || !has("STOCK", "text", 50, 14)
        || !has("PRICE", "digits", 24, 7)
        || !has("DESC", "text", 0, 24)
    {
        return Err(super::layout_error(FILE, "expected the stock list layout"));
    }
    if data.len() != 2001 * 120 || !data.starts_with(b"VERSION\x06\x0c") {
        return Err(error(FILE, FileProblem::BadHeader, Some(0), "expected the stock list with 2000 places"));
    }
    Ok(())
}

pub(super) fn key(raw: &[u8], at: usize) -> Result<String, FileError> {
    let invalid = || error(FILE, FileProblem::BadHeader, Some(at), "expected a right-aligned stock number");
    let key = std::str::from_utf8(raw).map_err(|_| invalid())?.trim_start_matches(' ');
    if !key.bytes().all(|b| b.is_ascii_digit()) {
        return Err(invalid());
    }
    Ok(key.to_owned())
}

// The maker's section headings have stock numbers but no price. Keep that absence distinct from zero.
pub(super) fn heading(record: &[u8]) -> bool {
    if record[24..31] != [b' '; 7] {
        return false;
    }
    let Ok(description) = std::str::from_utf8(&record[..24]) else { return false };
    let title = description.trim_matches('-');
    description.starts_with("---") && description.ends_with("---") && title.starts_with('>') && title.ends_with('<') && title.len() > 2
}

pub(crate) fn is_stock_list(folder: &Folder) -> bool {
    folder.tables.iter().any(|t| t.file == FILE && t.columns.iter().any(|c| c.name == "STOCK" && c.kind == "text"))
}

// This form lists counters to allow zero defaults on new items only.
pub(crate) fn check_changes(before: &Folder, after: &Folder, allowed: &[SideChange], diff: &mut Diff) {
    if !is_stock_list(after) {
        return;
    }
    diff.refused.extend([before, after].into_iter().filter_map(wrong_index));
    for rule in allowed.iter().filter(|s| s.file == FILE && s.kind == SideKind::Counter) {
        let Some(name) = &rule.column else { continue };
        if diff.side.iter().any(|s| s.file == FILE && s.column.as_ref() == Some(name)) {
            diff.refused.push(Refused { file: FILE.into(), why: format!("an old item's {name} changed") });
        }
        for row in diff.added.iter().filter(|r| r.file == FILE) {
            let bytes = row.after_bytes.as_ref().and_then(|fields| fields.get(name));
            if !bytes.is_some_and(|hex| !hex.is_empty() && hex.bytes().all(|b| b == b'0')) {
                diff.refused.push(Refused { file: FILE.into(), why: format!("a new item's {name} must start at zero") });
            }
        }
    }
}

// One byte per place. A free place has no stock number and its index byte is zero.
pub(crate) fn wrong_index(folder: &Folder) -> Option<Refused> {
    let table = folder.tables.iter().find(|t| t.file == FILE)?;
    let valid =
        folder.files.get(INDEX).is_some_and(|index| {
            index.len() == table.rows.len()
                && table.rows.iter().zip(index).all(|(row, &byte)| {
                    if row.deleted { byte == 0 } else { row.key.parse::<u64>().is_ok_and(|n| n % 256 == u64::from(byte)) }
                })
        });
    (!valid).then(|| Refused { file: INDEX.into(), why: "the index does not match the stock list".into() })
}
