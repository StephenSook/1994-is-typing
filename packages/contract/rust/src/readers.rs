use crate::{BookTable, Checked, Rules, SideKind, Vals, is_hex, named_fit};
use serde::{Deserialize, Serialize};
use std::fmt;

/// The three screen sizes we read. Any other size stops with a clear message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Rows {
    R25,
    R43,
    R50,
}
impl Rows {
    pub const COLS: usize = 80;
    pub fn count(self) -> usize {
        match self {
            Self::R25 => 25,
            Self::R43 => 43,
            Self::R50 => 50,
        }
    }
    pub fn from_count(n: usize) -> Option<Self> {
        [Self::R25, Self::R43, Self::R50].into_iter().find(|r| r.count() == n)
    }
}

/// A box the reader found on a screen: where it is, and the words that name it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoxAt {
    pub row: u8,
    pub col: u8,
    pub len: u8,
    pub label: String,
    pub hint: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "code", rename_all = "snake_case", deny_unknown_fields)]
pub enum ScreenError {
    OddSize { rows: u32, cols: u32 },
    UnknownMode { mode: u32 },
    TooShort { want: u32, got: u32 },
    UnknownLetter { row: u8, col: u8, byte: u8 },
}
impl Checked for ScreenError {}
impl fmt::Display for ScreenError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::OddSize { rows, cols } => write!(f, "the old screen is {cols} by {rows}, and we read 80 by 25, 43 or 50"),
            Self::UnknownMode { mode } => write!(f, "the old screen is in mode {mode}, which is not a text mode we know"),
            Self::TooShort { want, got } => write!(f, "expected {want} bytes of screen and got {got}"),
            Self::UnknownLetter { row, col, byte } => write!(f, "byte {byte:#04x} at row {row}, column {col} is no letter in this table"),
        }
    }
}
impl std::error::Error for ScreenError {}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FileProblem {
    Missing,
    CutShort,
    BadHeader,
    UnknownType,
    UnknownLetter,
    NoLayout,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FileError {
    pub code: FileProblem,
    pub file: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<u64>,
    pub detail: String,
}
impl Checked for FileError {}
impl fmt::Display for FileError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.file, self.detail)
    }
}
impl std::error::Error for FileError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BadByte {
    pub at: usize,
    pub byte: u8,
}
impl Checked for BadByte {}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LetterWhy {
    NotInTable,
    NotProven,
    TwoTablesDisagree,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BadLetter {
    /// Place in the text, counted in letters.
    pub at: usize,
    pub letter: String,
    pub why: LetterWhy,
}
impl Checked for BadLetter {
    fn problems(&self) -> Vec<String> {
        Rules::new().need(!self.letter.is_empty(), "which letter").done()
    }
}

/// The files of one shop, as they are, and how to read them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BookSource {
    /// Name in capitals, and the bytes.
    pub files: std::collections::BTreeMap<String, Vec<u8>>,
    pub tables: Vec<BookTable>,
    /// The letter table the data files use.
    pub storage_table: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Column {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub len: u32,
    pub places: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Row {
    /// Place in the file, from 1. It is not the key.
    pub number: u32,
    pub key: String,
    pub deleted: bool,
    /// Text as a person would read it, without the spaces that fill the column.
    pub values: Vals,
    /// Every byte of the column, as hex.
    pub bytes: Vals,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Table {
    pub file: String,
    pub columns: Vec<Column>,
    pub rows: Vec<Row>,
}
impl Table {
    /// Rows that are not marked deleted.
    pub fn live(&self) -> impl Iterator<Item = &Row> {
        self.rows.iter().filter(|r| !r.deleted)
    }
}

/// One whole book, read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Folder {
    pub tables: Vec<Table>,
    /// Every file with its bytes, so a change outside the tables is seen too.
    pub files: std::collections::BTreeMap<String, Vec<u8>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RowChange {
    pub file: String,
    pub row_number: u32,
    pub key: String,
    pub before: Option<Vals>,
    pub after: Option<Vals>,
    pub before_bytes: Option<Vals>,
    pub after_bytes: Option<Vals>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SideSeen {
    pub file: String,
    pub kind: SideKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<String>,
    pub at: u64,
    pub len: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Refused {
    pub file: String,
    pub why: String,
}

/// Everything that is different between two books.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Diff {
    pub added: Vec<RowChange>,
    pub changed: Vec<RowChange>,
    pub deleted: Vec<RowChange>,
    pub side: Vec<SideSeen>,
    /// Anything the map does not allow. One line here means the save is refused.
    pub refused: Vec<Refused>,
    pub rows_before: u32,
    pub rows_after: u32,
}
impl Checked for Diff {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        for row in self.added.iter().chain(&self.changed).chain(&self.deleted) {
            r.need(row.row_number > 0, "rows count from 1")
                .need([&row.before, &row.after].into_iter().flatten().all(named_fit), "too many fields, or one too long")
                .need(
                    [&row.before_bytes, &row.after_bytes].into_iter().flatten().flat_map(Vals::values).all(|b| is_hex(b)),
                    "bytes are lower-case hex",
                );
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Step {
    Start,
    Path,
    Form,
    Fill,
    Review,
    Save,
    Answer,
    Leave,
    File,
    Reopen,
    Compare,
    Done,
}

/// Where the driver is in one job.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Phase {
    pub step: Step,
    /// Which key or box of this step.
    pub at: u32,
    pub tries: u32,
}
impl Checked for Phase {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BoxSeen {
    pub key: String,
    pub shown: String,
    pub bytes: String,
    /// The old screen hides what was typed, so nobody saw it.
    pub hidden: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScreenEvidence {
    pub title: String,
    pub boxes: Vec<BoxSeen>,
    pub raw: Vec<String>,
}
impl Checked for ScreenEvidence {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        for b in &self.boxes {
            r.field_key(&b.key).need(is_hex(&b.bytes), "bytes are lower-case hex");
        }
        r.done()
    }
}

/// One camera picture, 8-bit grey.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GrayImage {
    pub width: usize,
    pub height: usize,
    pub pixels: Vec<u8>,
}
