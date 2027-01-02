//! A line per request on stdin. All samples stay in memory.
#[path = "../../tests/books/sample.rs"]
mod sample;
use serde::Deserialize;
use std::io::{self, BufRead};

#[derive(Deserialize)]
struct Call {
    op: String,
    meta: String,
    bytes: Vec<u8>,
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    if std::env::args().nth(1).as_deref() == Some("sample") {
        let s = sample::mixed();
        let allowed = [sample::allow(sample::DBF, contract::SideKind::Header)];
        let list: serde_json::Value = serde_json::from_str(sample::FILES)?;
        println!("{}", serde_json::json!({"files":s.files,"tables":s.tables,"storageTable":s.storage_table,"allowed":allowed,"list":list}));
        return Ok(());
    }
    for line in io::stdin().lock().lines() {
        let Call { op, meta, bytes } = serde_json::from_str(&line?)?;
        let answer = match op.as_str() {
            "check" => web::check(&meta, &bytes),
            "read_book" => web::read_book(&meta, &bytes),
            "records" => web::records(&meta, &bytes),
            "compare" => web::compare(&meta, &bytes),
            _ => return Err("unknown operation".into()),
        };
        // What the contract refuses never comes to the checker. Each place has to say that in the same words.
        println!("{}", answer.unwrap_or_else(|why| serde_json::json!({ "Refused": why }).to_string()));
    }
    Ok(())
}
