//! The files of each copy, read once.
use book::read_book;
use contract::{BookSource, BookTable, Reader, Table};
use std::collections::BTreeMap;

type Files = BTreeMap<String, Vec<u8>>;

/// The tables of each folder.
#[derive(Default)]
pub struct Folders(BTreeMap<String, Vec<Table>>);

/// Every file that the real reader can open as a dBase table. The first column stands in as the key.
fn tables(files: &Files, letters: &str) -> Vec<Table> {
    files
        .iter()
        .filter_map(|(name, data)| {
            let head = data.get(32..43)?;
            let end = head.iter().position(|&b| b == 0).unwrap_or(11);
            let key_column = std::str::from_utf8(&head[..end]).ok()?.trim_end().to_owned();
            // A memo field needs its own file, so the whole folder goes along.
            let spec = BookTable { file: name.clone(), reader: Reader::Dbf, key_column, layout: None };
            read_book(&BookSource { files: files.clone(), tables: vec![spec], storage_table: letters.into() }).ok()?.tables.pop()
        })
        .collect()
}

impl Folders {
    pub fn keep(&mut self, name: &str, letters: &str, list: Vec<(String, usize)>, mut bytes: &[u8]) -> Result<(), String> {
        let mut files = Files::new();
        for (name, len) in list {
            let (file, rest) = bytes.split_at_checked(len).ok_or("a file is cut short")?;
            if files.insert(name.to_uppercase(), file.to_vec()).is_some() {
                return Err(format!("two files are called {name}"));
            }
            bytes = rest;
        }
        if !bytes.is_empty() {
            return Err("more bytes than the list names".into());
        }
        self.0.insert(name.into(), tables(&files, letters));
        Ok(())
    }

    pub fn forget(&mut self, name: &str) {
        self.0.remove(name);
    }

    pub fn table(&self, name: &str, file: &str) -> Result<&Table, String> {
        let kept = self.0.get(name).ok_or_else(|| format!("no files are kept for {name}"))?;
        kept.iter().find(|t| t.file == file).ok_or_else(|| "the table cannot be read".into())
    }
}
