use check::{BookFile, Files, Input};
use contract::{BookSource, BookTable, FormMap, SideChanges};
use serde::Deserialize;

type Directory = Vec<(String, u32)>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Metadata {
    tables: Vec<BookTable>,
    storage_table: String,
    parent: Option<Directory>,
    files: Directory,
    target: Option<Directory>,
    input: Option<Input>,
    #[serde(default)]
    allowed: SideChanges,
    map: Option<FormMap>,
    /// Which files a learned program has. Our own programs have a list inside the checker.
    #[serde(default)]
    book_files: Vec<BookFile>,
}

pub struct Packet {
    pub parent: Option<BookSource>,
    pub new: BookSource,
    pub target: Option<Files>,
    pub input: Option<Input>,
    pub allowed: SideChanges,
    pub map: Option<FormMap>,
    pub book_files: Vec<BookFile>,
}

impl Packet {
    pub fn read(meta: &str, mut bytes: &[u8]) -> Result<Self, String> {
        let m: Metadata = serde_json::from_str(meta).map_err(|e| e.to_string())?;
        let source = |files| BookSource { files, tables: m.tables.clone(), storage_table: m.storage_table.clone() };
        let mut take = |dir: Directory| -> Result<Files, String> {
            let mut files = Files::new();
            for (name, len) in dir {
                let (file, rest) = bytes.split_at_checked(len as usize).ok_or("short file")?;
                if files.insert(name, file.to_vec()).is_some() {
                    return Err("duplicate file".into());
                }
                bytes = rest;
            }
            Ok(files)
        };
        let parent = m.parent.map(&mut take).transpose()?.map(source);
        let new = source(take(m.files)?);
        let target = m.target.map(take).transpose()?;
        if !bytes.is_empty() {
            return Err("extra bytes".into());
        }
        Ok(Self { parent, new, target, input: m.input, allowed: m.allowed, map: m.map, book_files: m.book_files })
    }
}
