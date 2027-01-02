use crate::{Checked, Job, Rows, Rules, Vals, is_address, is_dos_name, is_name, named_fit};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Owner,
    Staff,
    Guest,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LetterProof {
    Mark,
    Words,
    Person,
    None,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LetterOrder {
    Logical,
    Visual,
}

/// A letter table by name. The same number can mean different tables, so a number alone is never enough.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LetterMap {
    pub table: String,
    pub table_sha: String,
    pub proof: LetterProof,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence_id: Option<String>,
    pub order: LetterOrder,
    pub shaped: bool,
}
impl Checked for LetterMap {
    fn problems(&self) -> Vec<String> {
        Rules::new()
            .need(!self.table.is_empty(), "a letter table needs a name")
            .need(
                self.proof == LetterProof::None || self.evidence_id.as_ref().is_some_and(|e| !e.is_empty()),
                "a proven table names its evidence",
            )
            .sha(&self.table_sha)
            .done()
    }
}

/// Three maps, because a program can type, show and store letters differently.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TextRule {
    pub input: LetterMap,
    pub screen: LetterMap,
    pub storage: LetterMap,
    pub keyboard: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font_sha: Option<String>,
    /// Only these letters may be typed.
    pub proven_letters: String,
}
impl Checked for TextRule {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.also(self.input.problems()).also(self.screen.problems()).also(self.storage.problems());
        if let Some(s) = &self.font_sha {
            r.sha(s);
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DateOrder {
    Dmy,
    Mdy,
    Ymd,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Calendar {
    Gregory,
    Persian,
    Buddhist,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Century {
    pub from: i32,
    pub evidence_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DateRule {
    pub order: DateOrder,
    pub year_digits: u8,
    /// `null` is an answer too, so the key is always there.
    #[serde(deserialize_with = "Option::deserialize")]
    pub century: Option<Century>,
    pub calendar: Calendar,
}
impl Checked for DateRule {
    fn problems(&self) -> Vec<String> {
        Rules::new().need(matches!(self.year_digits, 2 | 4), "a year has 2 or 4 digits").done()
    }
}

/// `stored` is the exact number type in the file. An unknown type is refused, never guessed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NumberRule {
    pub decimal: String,
    pub places: u8,
    pub stored: String,
}
impl Checked for NumberRule {
    fn problems(&self) -> Vec<String> {
        Rules::new()
            .need(self.decimal == "." || self.decimal == ",", "a decimal mark is . or ,")
            .need(self.places <= 8, "8 decimal places at most")
            .need(!self.stored.is_empty(), "the stored number type is missing")
            .done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Letters {
    AsTyped,
    Capitals,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReadBack {
    Same,
    Trimmed,
    Masked,
}

/// A mask is the box's own pattern. 9 = one digit, A = one letter, X = any one character.
/// Everything else is printed by the program.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoxRule {
    pub key: String,
    pub screen: String,
    /// row, column, length. Rows and columns count from 0
    pub at: (u8, u8, u8),
    pub column: String,
    pub required: bool,
    pub max_bytes: u16,
    pub letters: Letters,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<DateRule>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub number: Option<NumberRule>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub choices: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mask: Option<String>,
    pub read_back: ReadBack,
}
impl Checked for BoxRule {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.field_key(&self.key)
            .need(self.at.2 > 0 && self.max_bytes > 0, "a box needs a length")
            .need(self.choices.as_ref().is_none_or(|c| !c.is_empty()), "a list needs choices");
        if let Some(d) = &self.date {
            r.also(d.problems());
        }
        if let Some(n) = &self.number {
            r.also(n.problems());
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FieldKind {
    Text,
    Number,
    Date,
    Choice,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Field {
    pub key: String,
    pub label: String,
    pub old_label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
    pub kind: FieldKind,
    #[serde(rename = "box")]
    pub rule: BoxRule,
    pub hidden_for: Vec<Role>,
    /// What the server puts into this box of every new record. Nobody is asked for it and no client sends it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fixed: Option<String>,
}
impl Checked for Field {
    fn problems(&self) -> Vec<String> {
        Rules::new()
            .field_key(&self.key)
            .need(!self.label.is_empty(), "a field needs a label")
            .need(self.fixed.as_ref().is_none_or(|f| (1..=2000).contains(&f.chars().count())), "a fixed value has 1 to 2000 letters")
            .also(self.rule.problems())
            .done()
    }
}

/// The box that holds the key of a record. `picked`: the program finds the key of a new record, and no client sends it.
/// No box: the program never shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RowKey {
    #[serde(rename = "box", default, skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    pub picked: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Form {
    pub id: String,
    pub program_id: String,
    pub version: u32,
    pub name: String,
    pub old_language: String,
    pub text: TextRule,
    /// The file that a save of this form changes.
    pub file: String,
    pub row_key: RowKey,
    pub fields: Vec<Field>,
}
impl Checked for Form {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        let keys: BTreeSet<_> = self.fields.iter().map(|f| &f.key).collect();
        let key = match &self.row_key.field {
            Some(key) => self.fields.iter().any(|f| f.key == *key && f.fixed.is_none()),
            None => self.row_key.picked,
        };
        r.id(&self.id)
            .id(&self.program_id)
            .need(self.version > 0, "versions start at 1")
            .need(!self.name.is_empty(), "a form needs a name")
            .need(self.old_language.chars().count() >= 2, "a form needs its language")
            .need(!self.file.is_empty(), "a form names the file it writes")
            .need(key, "the key has a box that somebody fills, or the program picks it")
            .need(!self.fields.is_empty(), "a form needs fields")
            .need(
                self.fields.iter().all(|f| self.row_key.field.as_ref() != Some(&f.key) || f.hidden_for.is_empty()),
                "the key is never hidden",
            )
            .need(keys.len() == self.fields.len(), "two fields have the same key")
            .need(self.fields.iter().all(|f| f.key == f.rule.key), "a field and its box need the same key")
            .also(self.text.problems());
        for f in &self.fields {
            r.also(f.problems());
        }
        r.done()
    }
}

impl Form {
    /// Does this request hold the boxes that it has to hold? The form is the one that the request names, and the role is the one of the person who asks.
    /// This looks only at which boxes are there. What may stand in them is point 14 of `DATABASE.md`. An empty list means that it is good.
    pub fn request_problems(&self, job: &Job, role: Role) -> Vec<String> {
        let (Job::Add { form_id, form_version, values, .. } | Job::Edit { form_id, form_version, values, .. }) = job else {
            return vec!["only an add or an edit fills a form".to_owned()];
        };
        let is_add = matches!(job, Job::Add { .. });
        let mut r = Rules::new();
        r.need(*form_id == self.id && *form_version == self.version, "the request names another form");
        // Why this person may not send the box. None when they may.
        let why = |f: &Field| {
            if self.row_key.field.as_ref() == Some(&f.key) && (!is_add || self.row_key.picked) {
                Some(if is_add { "the program picks the key" } else { "an edit never holds the key" })
            } else if f.fixed.is_some() {
                Some("the database fills this box")
            } else {
                f.hidden_for.contains(&role).then_some("this person may not see the box")
            }
        };
        for key in values.keys() {
            let problem = self.fields.iter().find(|f| f.key == *key).map_or(Some("the form has no such box"), why);
            r.need(problem.is_none(), problem.unwrap_or_default());
        }
        for f in self.fields.iter().filter(|f| is_add && why(f).is_none()) {
            r.need(values.contains_key(&f.key), "a box is missing");
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum NamedKey {
    Enter,
    Esc,
    Tab,
    BackTab,
    Backspace,
    Insert,
    Delete,
    Home,
    End,
    PageUp,
    PageDown,
    Up,
    Down,
    Left,
    Right,
    F1,
    F2,
    F3,
    F4,
    F5,
    F6,
    F7,
    F8,
    F9,
    F10,
    CtrlW,
    CtrlEnter,
    CtrlEnd,
}

/// One named key, or text typed letter by letter through the program's own letter table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Key {
    Key(NamedKey),
    Text(String),
}
impl Checked for Key {
    fn problems(&self) -> Vec<String> {
        Rules::new().need(!matches!(self, Key::Text(t) if t.is_empty() || t.chars().count() > 80), "1 to 80 letters in one press").done()
    }
}

/// The message area starts at the first letter. Its width includes the remaining blank cells.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct QuestionLine {
    pub row: u8,
    pub col: u8,
    pub width: u8,
    pub text: String,
}

impl QuestionLine {
    // An old map may omit the line. A present line cannot be null.
    fn present<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Self>, D::Error> {
        Self::deserialize(d).map(Some)
    }

    fn problems(&self, cue: Option<&str>) -> Vec<String> {
        let fits = usize::from(self.col) + usize::from(self.width) <= Rows::COLS && usize::from(self.row) < Rows::R50.count();
        let words = self.text.split(' ').all(|word| !word.is_empty() && !word.contains(char::is_whitespace));
        Rules::new()
            .need(fits && self.width > 0, "the question needs an area on the screen")
            .need(words, "the question needs words separated by single spaces")
            .need(self.text.chars().count() <= usize::from(self.width), "the question is wider than its area")
            .need(cue.is_some_and(|c| !c.trim().is_empty() && self.text.contains(c)), "the question must contain its cue")
            .done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct KeyStep {
    pub press: Key,
    /// Words that must be on the screen before the key goes in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wait_for: Option<String>,
    #[serde(default, deserialize_with = "QuestionLine::present", skip_serializing_if = "Option::is_none")]
    pub line: Option<QuestionLine>,
}
impl Checked for KeyStep {
    fn problems(&self) -> Vec<String> {
        let mut problems = self.press.problems();
        if let Some(line) = &self.line {
            problems.extend(line.problems(self.wait_for.as_deref()));
        }
        problems
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SideKind {
    Counter,
    Index,
    Memo,
    Date,
    Header,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SideChange {
    pub file: String,
    pub kind: SideKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<String>,
    pub note: String,
}
impl Checked for SideChange {
    fn problems(&self) -> Vec<String> {
        Rules::new().need(!self.file.is_empty(), "which file").done()
    }
}
pub type SideChanges = Vec<SideChange>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Answer {
    pub when_shown: String,
    pub press: Vec<Key>,
    #[serde(default, deserialize_with = "QuestionLine::present", skip_serializing_if = "Option::is_none")]
    pub line: Option<QuestionLine>,
}
impl Checked for Answer {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.need(!self.when_shown.is_empty() && !self.press.is_empty(), "an answer needs words and a key");
        for key in &self.press {
            r.also(key.problems());
        }
        if let Some(line) = &self.line {
            r.also(line.problems(Some(&self.when_shown)));
        }
        r.done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Title {
    pub row: u8,
    pub col: u8,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OpenBy {
    Key,
    Column,
    Last,
}

/// How this program can open the new row again, so it can be read back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OpenRow {
    pub by: OpenBy,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<String>,
    pub keys: Vec<KeyStep>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DangerKey {
    pub label: String,
    pub press: Key,
}

/// What the driver and the checker need to know about one form of one program.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FormMap {
    pub form_id: String,
    pub program_id: String,
    pub version: u32,
    pub start_keys: Vec<KeyStep>,
    pub path_keys: Vec<KeyStep>,
    pub boxes: Vec<BoxRule>,
    pub end_keys: Vec<KeyStep>,
    pub leave_keys: Vec<KeyStep>,
    pub after_save_answers: Vec<Answer>,
    pub expect_title: Title,
    /// Hash of the fixed words on the screen, with boxes and clocks masked out.
    pub screen_print: String,
    pub masked_cells: Vec<(u8, u8, u8)>,
    pub file: String,
    pub key_column: String,
    pub open_row: OpenRow,
    pub side_changes: SideChanges,
    pub text: TextRule,
    pub danger_keys: Vec<DangerKey>,
    /// How many times a person corrected this map.
    pub hand_fixes: u32,
}
impl Checked for FormMap {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.id(&self.form_id)
            .id(&self.program_id)
            .need(self.version > 0, "versions start at 1")
            .need(!self.file.is_empty() && !self.key_column.is_empty(), "a map names its file and its key column")
            .need(!self.boxes.is_empty(), "a map needs boxes")
            .need(!self.end_keys.is_empty(), "a map needs its save key")
            .need(!self.open_row.keys.is_empty(), "a map needs a way to open the row again")
            .need(self.open_row.column.as_ref().map_or(self.open_row.by != OpenBy::Column, |c| !c.is_empty()), "which column")
            .need(self.masked_cells.iter().all(|cells| cells.2 > 0), "hidden cells have a length")
            .need(!self.expect_title.text.is_empty(), "a map needs the screen's title")
            .sha(&self.screen_print)
            .also(self.text.problems());
        for b in &self.boxes {
            r.also(b.problems());
        }
        for steps in [&self.start_keys, &self.path_keys, &self.end_keys, &self.leave_keys, &self.open_row.keys] {
            for step in steps {
                r.also(step.problems());
            }
        }
        for answer in &self.after_save_answers {
            r.also(answer.problems());
        }
        for danger in &self.danger_keys {
            r.also(danger.press.problems());
        }
        for side in &self.side_changes {
            r.also(side.problems());
        }
        r.done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FixedColumn {
    pub name: String,
    pub at: u32,
    pub len: u32,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub places: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FixedLayout {
    pub record_bytes: u32,
    pub header_bytes: u32,
    pub columns: Vec<FixedColumn>,
}
impl Checked for FixedLayout {
    fn problems(&self) -> Vec<String> {
        Rules::new()
            .need(self.record_bytes > 0 && !self.columns.is_empty(), "a layout needs a record size and columns")
            .need(self.columns.iter().all(|c| c.len > 0 && c.at + c.len <= self.record_bytes), "a column runs past the end of its record")
            .need(self.columns.iter().all(|c| !c.name.is_empty() && !c.kind.is_empty()), "a column has a name and a type")
            .done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Reader {
    Dbf,
    Fixed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BookTable {
    pub file: String,
    pub reader: Reader,
    pub key_column: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub layout: Option<FixedLayout>,
}
impl Checked for BookTable {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.need(self.reader == Reader::Dbf || self.layout.is_some(), "a fixed-size table needs its layout")
            .need(!self.file.is_empty() && !self.key_column.is_empty(), "a table names its file and its key column");
        if let Some(l) = &self.layout {
            r.also(l.problems());
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TypingWay {
    ScanCode,
    ZeroScanCode,
    SpaceScanCode,
    ScreenKeys,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Start {
    pub command: String,
    pub dos_country: u16,
    pub keyboard: String,
    pub machine: String,
    pub conf: Vals,
}

/// `programs/<id>/manifest.json`
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProgramManifest {
    pub id: String,
    pub version: u32,
    pub name: String,
    pub maker: String,
    pub year: Option<u16>,
    /// Where in the program's own files the year stands.
    pub year_proof: String,
    pub country: String,
    pub language: String,
    pub licence: String,
    pub source: String,
    pub may_share: bool,
    pub may_host: bool,
    pub may_film: bool,
    pub start: Start,
    pub typing: TypingWay,
    pub fixed_files: BTreeMap<String, String>,
    pub book_files: Vec<String>,
    /// The folders that the program makes by itself, one level deep. The machine refuses every other one.
    pub book_folders: Vec<String>,
    pub tables: Vec<BookTable>,
    pub original_sha: String,
    pub clean_book_sha: String,
}
impl Checked for ProgramManifest {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.id(&self.id)
            .need(self.version > 0, "versions start at 1")
            .need(
                !self.name.is_empty() && !self.maker.is_empty() && !self.licence.is_empty(),
                "a program has a name, a maker and a licence",
            )
            .need(self.country.chars().count() == 2 && self.language.chars().count() >= 2, "a country has two letters")
            .need(named_fit(&self.start.conf) && !self.start.command.is_empty(), "a program has its start command")
            .need(self.year.is_none_or(|y| (1975..=2015).contains(&y)), "that is not the year of an old program")
            .need(is_address(&self.source, &["http://", "https://"]), "the source is an address that begins with http:// or https://")
            .need(self.fixed_files.keys().all(|k| is_name(k)), "the name of a file has 1 to 80 letters")
            .need(!self.book_files.is_empty() && !self.tables.is_empty(), "a program needs its book files and tables")
            .need(self.book_folders.iter().all(|f| is_dos_name(f)), "a folder has a DOS name in capitals")
            .need(self.book_folders.iter().collect::<BTreeSet<_>>().len() == self.book_folders.len(), "the same folder twice")
            .need(
                // For DOS a and A are one letter in a name.
                !self.book_files.iter().chain(self.fixed_files.keys()).any(|f| self.book_folders.contains(&f.to_ascii_uppercase())),
                "a folder has the name of a file",
            )
            .sha(&self.original_sha)
            .sha(&self.clean_book_sha);
        for s in self.fixed_files.values() {
            r.sha(s);
        }
        for t in &self.tables {
            r.also(t.problems());
        }
        r.done()
    }
}
