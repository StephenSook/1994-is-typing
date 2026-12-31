//! Usage: cargo run -p screen --example show -- page.raw cp860
//! Supply one visible page of interleaved letter and colour bytes.
use screen::{Rows, Screen};
use std::{env, error::Error, fs};
use text::Table;

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<_> = env::args().skip(1).collect();
    let [path, name] = args.as_slice() else { return Err("usage: show <page.raw> <table>".into()) };
    let table = Table::by_name(name).ok_or("unknown letter table")?;
    let raw = fs::read(path)?;
    let rows = Rows::from_count(raw.len() / (Rows::COLS * 2)).ok_or("expected an 80-column page with 25, 43 or 50 rows")?;
    let screen = Screen::from_vram(&raw, rows, &table)?;
    let boxes = screen.boxes();
    for (row, line) in screen.text().lines().enumerate() {
        println!("{row:02} {line}");
        let mut marks = [b' '; Rows::COLS];
        for b in boxes.iter().filter(|b| usize::from(b.row) == row) {
            let start = usize::from(b.col);
            marks[start..start + usize::from(b.len)].fill(b'^');
        }
        if marks.contains(&b'^') {
            println!("   {}", std::str::from_utf8(&marks)?.trim_end());
        }
    }
    for b in boxes {
        println!("({}, {}, {}) {}  {}", b.row, b.col, b.len, b.label, b.hint.as_deref().unwrap_or(""));
    }
    Ok(())
}
