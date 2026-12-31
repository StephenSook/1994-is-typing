//! `check <parent> <copy>` reads two stored copies and compares them with the product's own code. The question
//! comes in as JSON, the answer goes out as JSON. `check receipt` reads a receipt with the contract's rules.
use contract::{BookSource, BookTable, Folder, Reader, SideChange, SideKind, Vals};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

const FILE: &str = "CVBCLIEN.DBF";
const KEY: &str = "CODCLI";
const LETTERS: &str = "cp860";

/// A stored copy is the exact stream that the contract hashes: for each file, sorted by name, the length of the
/// name, the name, the length of the bytes, the bytes. So the hash of the object is the hash of the book.
fn unpack(raw: &[u8]) -> Result<BTreeMap<String, Vec<u8>>, String> {
    let mut files = BTreeMap::new();
    let mut rest = raw;
    let mut last = String::new();
    while !rest.is_empty() {
        let mut part = || {
            let (size, tail) = rest.split_first_chunk::<8>().ok_or("the copy ends inside a length")?;
            let size = usize::try_from(u64::from_le_bytes(*size)).map_err(|e| e.to_string())?;
            let (part, tail) = tail.split_at_checked(size).ok_or("the copy ends inside a file")?;
            rest = tail;
            Ok::<_, String>(part.to_vec())
        };
        let name = String::from_utf8(part()?).map_err(|e| e.to_string())?;
        let bytes = part()?;
        if name <= last {
            return Err("the files are not in order".into());
        }
        last.clone_from(&name);
        files.insert(name, bytes);
    }
    if files.is_empty() { Err("the copy is empty".into()) } else { Ok(files) }
}

fn sha(raw: &[u8]) -> String {
    text::raw_hex(&Sha256::digest(raw))
}

fn read(path: &str) -> Result<(String, Folder), String> {
    let raw = std::fs::read(path).map_err(|e| format!("cannot read the copy: {e}"))?;
    let tables = vec![BookTable { file: FILE.into(), reader: Reader::Dbf, key_column: KEY.into(), layout: None }];
    let source = BookSource { files: unpack(&raw)?, tables, storage_table: LETTERS.into() };
    Ok((sha(&raw), book::read_book(&source).map_err(|e| e.to_string())?))
}

fn bytes_of(value: &str) -> Result<String, String> {
    let table = text::Table::by_name(LETTERS).ok_or("no letter table")?;
    let bytes: Option<Vec<u8>> = value.chars().map(|c| table.byte(c)).collect();
    Ok(text::raw_hex(&bytes.ok_or("a letter is not in the table")?))
}

/// The stored bytes without the spaces that fill the column.
fn unfilled(hex: &str) -> &str {
    let mut hex = hex;
    while let Some(x) = hex.strip_suffix("20") {
        hex = x;
    }
    while let Some(x) = hex.strip_prefix("20") {
        hex = x;
    }
    hex
}

fn check(parent: &str, copy: &str, question: &Value) -> Result<Value, String> {
    let (parent_sha, before) = read(parent)?;
    let (copy_sha, after) = read(copy)?;
    let mut why = Vec::new();
    if question["parentSha"] != json!(parent_sha) {
        why.push("the parent is not the head book".to_owned());
    }
    if question["sha"] != json!(copy_sha) {
        why.push("the copy is not the one that was uploaded".into());
    }
    let side = |file: &str, kind, note: &str| SideChange { file: file.into(), kind, column: None, note: note.into() };
    let allowed =
        vec![side(FILE, SideKind::Header, "row count and last-changed date"), side("CVICLI1.NTX", SideKind::Index, "index by code")];
    let diff = book::compare(&before, &after, &allowed);
    why.extend(diff.refused.iter().map(|r| format!("{}: {}", r.file, r.why)));
    if diff.added.len() != 1 || !diff.changed.is_empty() || !diff.deleted.is_empty() || diff.rows_after != diff.rows_before + 1 {
        why.push(format!("{} rows added, {} changed, {} deleted", diff.added.len(), diff.changed.len(), diff.deleted.len()));
    }
    let asked: Vals = serde_json::from_value(question["values"].clone()).map_err(|e| e.to_string())?;
    let columns: Vals = serde_json::from_value(question["columns"].clone()).map_err(|e| e.to_string())?;
    let (mut found, mut asked_bytes, mut found_bytes, mut key) = (Vals::new(), Vals::new(), Vals::new(), String::new());
    if let Some(row) = diff.added.first() {
        key.clone_from(&row.key);
        if before.tables.iter().flat_map(|t| &t.rows).any(|r| r.key == row.key) {
            why.push("an old row has the same key".into());
        }
        let (values, bytes) = (row.after.clone().unwrap_or_default(), row.after_bytes.clone().unwrap_or_default());
        for (field, value) in &asked {
            let column = columns.get(field).ok_or_else(|| format!("no column for {field}"))?;
            found.insert(field.clone(), values.get(column).cloned().unwrap_or_default());
            found_bytes.insert(field.clone(), unfilled(bytes.get(column).map_or("", String::as_str)).to_owned());
            asked_bytes.insert(field.clone(), bytes_of(value)?);
        }
        for (column, value) in values.iter().filter(|(c, v)| *c != KEY && !v.is_empty() && !columns.values().any(|x| x == *c)) {
            why.push(format!("{column} holds {value:?} and nobody asked for it"));
        }
    }
    if asked != found || asked_bytes != found_bytes {
        why.push("the file does not hold what was asked".into());
    }
    let mut others: Vec<_> = diff.side.iter().map(|s| s.file.clone()).filter(|f| f != FILE).collect();
    others.dedup();
    Ok(json!({"ok": why.is_empty(), "why": why, "sha": copy_sha, "parentSha": parent_sha, "result": {
        "file": FILE, "rowKey": key, "asked": asked, "found": found, "askedBytes": asked_bytes, "foundBytes": found_bytes,
        "rowsBefore": diff.rows_before, "rowsAfter": diff.rows_after, "otherFilesChanged": others}}))
}

fn run() -> Result<Value, String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let input = std::io::read_to_string(std::io::stdin()).map_err(|e| e.to_string())?;
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["receipt"] => contract::read::<contract::Receipt>(&input).map(|r| json!({"ok": true, "rev": r.rev})),
        [parent, copy] => check(parent, copy, &serde_json::from_str(&input).map_err(|e| e.to_string())?),
        _ => Err("check <parent> <copy>, or check receipt".into()),
    }
}

fn main() {
    // A copy that cannot be read is an answer too: it is refused, with the reason.
    println!("{}", run().unwrap_or_else(|why| json!({"ok": false, "why": [why], "result": {}})));
}
