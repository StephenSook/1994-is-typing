use check::{BookFile, Files, Input};
use contract::{BookSource, BookTable, Checked, Field, FormMap, Job, ReceiptDraft, SideChange, SideChanges};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;

type Directory = Vec<(String, u32)>;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Metadata {
    tables: Vec<Value>,
    storage_table: String,
    parent: Option<Directory>,
    files: Directory,
    target: Option<Directory>,
    input: Option<Value>,
    #[serde(default)]
    allowed: Vec<Value>,
    map: Option<Value>,
    /// Which files a learned program has. Our own programs have a list inside the checker.
    #[serde(default)]
    book_files: Vec<BookFile>,
}

/// What the contract describes is checked by the rules of the contract. So a word that nobody knows, or a number that
/// another side cannot hold, is refused here, and not later by the database or a phone.
fn strict<T: DeserializeOwned + Serialize + Checked>(about: &str, value: &Value) -> Result<(), String> {
    contract::read_value::<T>(value).map(drop).map_err(|e| format!("{about}: {e}"))
}

/// The same for a type that knows all its keys by itself. Without the way back into JSON this stays small.
fn plain<T: DeserializeOwned + Checked>(about: &str, value: &Value) -> Result<T, String> {
    contract::read_plain(value).map_err(|e| format!("{about}: {e}"))
}

/// The draft that goes in says what the runner saw, and not yet that it is right. So its keys and its numbers are checked here, and
/// whether the file and the screen hold what was asked is the word of the checker, which answers with a code and a box.
#[derive(Serialize, Deserialize)]
#[serde(transparent)]
struct Seen(ReceiptDraft);
impl Checked for Seen {}

fn input(value: Value) -> Result<Input, String> {
    plain::<Job>("job", &value["job"])?;
    strict::<Seen>("draft", &value["draft"])?;
    plain::<FormMap>("map", &value["map"])?;
    for field in value["fields"].as_array().into_iter().flatten() {
        plain::<Field>("fields", field)?;
    }
    serde_json::from_value(value).map_err(|e| e.to_string())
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
        let tables = m.tables.iter().map(|t| plain::<BookTable>("tables", t)).collect::<Result<Vec<_>, _>>()?;
        let allowed = m.allowed.iter().map(|a| plain::<SideChange>("allowed", a)).collect::<Result<_, _>>()?;
        let source = |files| BookSource { files, tables: tables.clone(), storage_table: m.storage_table.clone() };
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
        Ok(Self {
            parent,
            new,
            target,
            input: m.input.map(input).transpose()?,
            allowed,
            map: m.map.as_ref().map(|map| plain("map", map)).transpose()?,
            book_files: m.book_files,
        })
    }
}
