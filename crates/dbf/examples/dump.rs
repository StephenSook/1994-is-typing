//! One line of metadata, then exactly the stated table and memo bytes.
//! Keep one process for the whole run so small books do not pay for startup.
use contract::{BookSource, BookTable, Table};
use std::io::{self, BufRead, Write};

fn source(line: &str, input: &mut impl BufRead) -> Result<BookSource, Box<dyn std::error::Error>> {
    let mut parts = line.trim_end().splitn(5, ' ');
    let mut next = || parts.next().ok_or("short request");
    let storage_table = next()?.to_string();
    let mut data = vec![0; next()?.parse()?];
    let mut memo = vec![0; next()?.parse()?];
    let extension = next()?;
    let table: BookTable = contract::read(next()?)?;
    input.read_exact(&mut data)?;
    input.read_exact(&mut memo)?;
    let mut files = std::collections::BTreeMap::new();
    if extension != "-" {
        let (stem, _) = table.file.rsplit_once('.').ok_or("missing extension")?;
        files.insert(format!("{stem}.{extension}"), memo);
    }
    files.insert(table.file.clone(), data);
    Ok(BookSource { files, tables: vec![table], storage_table })
}

// This crate has no JSON writer dependency. Escape every JSON control character.
fn quoted(out: &mut impl Write, text: &str) -> io::Result<()> {
    write!(out, "\"")?;
    for c in text.chars() {
        match c {
            '"' | '\\' => write!(out, "\\{c}")?,
            '\0'..='\x1f' => write!(out, "\\u{:04x}", c as u32)?,
            _ => write!(out, "{c}")?,
        }
    }
    write!(out, "\"")
}

fn dump(out: &mut impl Write, table: &Table) -> io::Result<()> {
    write!(out, "[")?;
    for (i, row) in table.rows.iter().enumerate() {
        if i > 0 {
            write!(out, ",")?;
        }
        if row.deleted {
            write!(out, "null")?;
            continue;
        }
        write!(out, "[{},", row.number)?;
        quoted(out, &row.key)?;
        write!(out, ",{{")?;
        for (j, (name, value)) in row.values.iter().enumerate() {
            if j > 0 {
                write!(out, ",")?;
            }
            quoted(out, name)?;
            write!(out, ":")?;
            quoted(out, value)?;
        }
        write!(out, "}}]")?;
    }
    writeln!(out, "]")
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut input = io::stdin().lock();
    let mut out = io::BufWriter::new(io::stdout().lock());
    let mut line = String::new();
    while input.read_line(&mut line)? != 0 {
        let book = source(&line, &mut input)?;
        match book::read_book(&book) {
            Ok(folder) => dump(&mut out, folder.tables.first().ok_or("missing table")?)?,
            Err(e) => {
                write!(out, "{{\"error\":")?;
                quoted(&mut out, &format!("{:?}", e.code))?;
                writeln!(out, ",\"at\":{}}}", e.at.map_or_else(|| "null".into(), |n| n.to_string()))?;
            }
        }
        line.clear();
    }
    out.flush()?;
    Ok(())
}
