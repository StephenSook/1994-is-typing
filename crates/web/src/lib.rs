//! JSON describes the files. Their contents travel in one Uint8Array.
mod packet;
use contract::{BookSource, FileError, FileProblem, Folder, LetterMap, LetterOrder, LetterProof};
use packet::Packet;
use serde::Serialize;
use wasm_bindgen::prelude::wasm_bindgen;

fn json(v: &impl Serialize) -> Result<String, String> {
    serde_json::to_string(v).map_err(|e| e.to_string())
}

#[wasm_bindgen]
pub fn check(meta: &str, bytes: &[u8]) -> Result<String, String> {
    let p = Packet::read(meta, bytes)?;
    let input = p.input.ok_or("missing checker input")?;
    json(&check::check(&input, &p.parent.ok_or("missing parent")?, &p.new, p.target.as_ref()))
}

/// A small broken file with one key a hundred thousand times would fill the memory of a phone with rows, only to be refused.
fn distinct(source: &BookSource) -> Result<Folder, FileError> {
    if let Some(file) = book::twin_key(source) {
        let detail = "two records have the same key".into();
        return Err(FileError { file: file.into(), at: None, code: FileProblem::BadHeader, detail });
    }
    book::read_book(source)
}

#[wasm_bindgen]
pub fn read_book(meta: &str, bytes: &[u8]) -> Result<String, String> {
    let p = Packet::read(meta, bytes)?;
    json(&distinct(&p.new).map(|f| f.tables))
}

/// Every record of the form's file by the fields of the form: the records that a shop starts with. For the server only.
#[wasm_bindgen]
pub fn records(meta: &str, bytes: &[u8]) -> Result<String, String> {
    let p = Packet::read(meta, bytes)?;
    json(&check::records(&p.new, &p.map.ok_or("missing map")?, &p.book_files))
}

#[wasm_bindgen]
pub fn compare(meta: &str, bytes: &[u8]) -> Result<String, String> {
    let p = Packet::read(meta, bytes)?;
    let result = book::read_book(&p.parent.ok_or("missing parent")?)
        .and_then(|before| book::read_book(&p.new).map(|after| book::compare(&before, &after, &p.allowed)));
    json(&result)
}

fn table(name: &str) -> Result<text::Table, String> {
    text::Table::by_name(name).ok_or_else(|| "unknown letter table".into())
}

#[wasm_bindgen]
pub fn read_screen(name: &str, rows: u32, vram: &[u8]) -> Result<String, String> {
    let size = screen::Rows::from_count(rows as usize).ok_or("unknown row count")?;
    screen::Screen::from_vram(vram, size, &table(name)?).map(|s| s.text()).map_err(|e| e.to_string())
}

fn letters(name: &str) -> Result<LetterMap, String> {
    Ok(LetterMap {
        table: name.into(),
        table_sha: table(name)?.sha_hex(),
        proof: LetterProof::None,
        evidence_id: None,
        order: LetterOrder::Logical,
        shaped: false,
    })
}

#[wasm_bindgen]
pub fn encode(name: &str, value: &str) -> Result<Vec<u8>, String> {
    text::encode(value, &letters(name)?).map_err(|e| format!("{e:?}"))
}

#[wasm_bindgen]
pub fn decode(name: &str, bytes: &[u8]) -> Result<String, String> {
    text::decode(bytes, &letters(name)?).map_err(|e| format!("{e:?}"))
}
