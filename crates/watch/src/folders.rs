//! The files of each copy, read once.
use contract::Table;
use finder::learn::ask::Folders;
use finder::learn::evidence::{Files, tables};
use std::borrow::Cow;
use std::collections::BTreeMap;

pub struct Folder {
    pub files: Files,
    pub tables: Vec<Table>,
}

#[derive(Default)]
pub struct Kept(BTreeMap<String, Folder>);

impl Kept {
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
        let tables = tables(&files, letters);
        self.0.insert(name.into(), Folder { files, tables });
        Ok(())
    }

    pub fn forget(&mut self, name: &str) {
        self.0.remove(name);
    }

    pub fn get(&self, name: &str) -> Result<&Folder, String> {
        self.0.get(name).ok_or_else(|| format!("no files are kept for {name}"))
    }

    pub fn table(&self, name: &str, file: &str) -> Result<&Table, String> {
        self.get(name)?.tables.iter().find(|t| t.file == file).ok_or_else(|| "the table cannot be read".into())
    }
}

impl Folders for Kept {
    fn files(&self, folder: &str) -> Result<Cow<'_, Files>, String> {
        Ok(Cow::Borrowed(&self.get(folder)?.files))
    }
    fn tables(&self, folder: &str, _letters: &str) -> Result<Cow<'_, [Table]>, String> {
        Ok(Cow::Borrowed(&self.get(folder)?.tables))
    }
}
