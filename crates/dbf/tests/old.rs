//! Local compatibility check. Use anonymous file numbers even on failure.
use book::Book;
use contract::{BookSource, BookTable, Reader};
use dbf::Dbf;
use std::path::{Path, PathBuf};
use std::{fs, io};

fn collect(dir: &Path, files: &mut Vec<PathBuf>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let path = entry.path();
        if kind.is_dir() {
            collect(&path, files)?;
        } else if kind.is_file() && path.extension().is_some_and(|s| s.eq_ignore_ascii_case("dbf")) {
            files.push(path);
        }
    }
    Ok(())
}

fn check(path: &Path) -> Result<usize, String> {
    let data = fs::read(path).map_err(|e| e.kind().to_string())?;
    // The first column is enough for this read check. No shop map is available.
    let first = data.get(32..43).unwrap_or_default();
    let name = first.split(|&b| b == 0).next().unwrap_or_default();
    let letters = text::Table::by_name("cp860").expect("letter table");
    let key_column = name.iter().filter_map(|&b| letters.letter(b)).collect::<String>().trim_end_matches(' ').to_owned();
    let file = "TABLE.DBF".to_owned();
    let mut source = BookSource {
        files: [(file.clone(), data)].into(),
        tables: vec![BookTable { file, reader: Reader::Dbf, key_column, layout: None }],
        storage_table: "cp860".into(),
    };
    if let Some(dir) = path.parent() {
        for entry in fs::read_dir(dir).map_err(|e| e.kind().to_string())? {
            let entry = entry.map_err(|e| e.kind().to_string())?;
            let memo = if source.files["TABLE.DBF"].first() == Some(&0xf5) { "FPT" } else { "DBT" };
            if entry.file_name().eq_ignore_ascii_case(path.with_extension(memo).file_name().expect("file"))
                && entry.file_type().map_err(|e| e.kind().to_string())?.is_file()
            {
                source.files.insert(format!("TABLE.{memo}"), fs::read(entry.path()).map_err(|e| e.kind().to_string())?);
            }
        }
    }
    Dbf::read(&source).map(|f| f.tables[0].rows.len()).map_err(|e| {
        let bytes = &source.files["TABLE.DBF"];
        let format = match bytes.first() {
            Some(0x03 | 0x83) => "DBF III",
            Some(0x8b | 0x04) => "DBF IV",
            Some(0xf5 | 0x30) => "FoxPro",
            _ => "other format",
        };
        let location = if e.file.ends_with(".DBT") { "memo" } else { "table" };
        format!("{format} {location} {:?} {:?} {}", e.code, e.at, e.detail)
    })
}

#[test]
#[ignore = "needs OLD_BOOKS"]
fn local_books() -> io::Result<()> {
    let mut files = Vec::new();
    collect(Path::new(&std::env::var_os("OLD_BOOKS").expect("set OLD_BOOKS")), &mut files)?;
    files.sort();
    assert!(!files.is_empty());
    let (mut failed, mut rows) = (0, 0);
    for (i, path) in files.iter().enumerate() {
        match check(path) {
            Ok(n) => rows += n,
            Err(why) => {
                failed += 1;
                println!("file {}: {why}", i + 1);
            }
        }
    }
    println!("read {} of {} files, {rows} physical rows, {failed} failures", files.len() - failed, files.len());
    assert_eq!(failed, 0);
    Ok(())
}
