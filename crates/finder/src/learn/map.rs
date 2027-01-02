//! Puts the map and the form together from what was seen, in the shapes of the contract. Nothing is guessed here:
//! a box with no proven column does not get in.

use super::evidence::{Files, changed_files, is_number, tables};
use super::{Frame, look::border, names::Named};
use contract::*;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SeenBox {
    pub at: (u8, u8, u8),
    pub column: String,
    pub required: bool,
    pub capitals: bool,
    pub mask: Option<String>,
    pub choices: Option<Vec<String>>,
    /// Order and digits of the year.
    pub date: Option<(DateOrder, u8)>,
    /// Decimal places, when the box is a number and its column too.
    pub places: Option<u8>,
    pub hint: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Seen {
    pub form_id: String,
    pub form_name: String,
    pub program_id: String,
    pub language: String,
    pub table: String,
    /// "words" when the finder proved the letter table, "person" when somebody named it.
    pub table_proof: LetterProof,
    pub keyboard: String,
    pub evidence_id: String,
    pub proven_letters: String,
    pub start_keys: Vec<KeyStep>,
    pub path_keys: Vec<KeyStep>,
    pub boxes: Vec<SeenBox>,
    pub names: Vec<Named>,
    pub end_keys: Vec<KeyStep>,
    pub leave_keys: Vec<KeyStep>,
    pub after_save_answers: Vec<Answer>,
    pub title: Title,
    pub screen_print: String,
    pub masked_cells: Vec<(u8, u8, u8)>,
    pub file: String,
    pub key_column: String,
    pub open_row: OpenRow,
    pub danger_keys: Vec<DangerKey>,
}

/// The hash of the fixed words of a screen, with boxes and clocks taken out. The same rule as `programs/_tools/run_map.py`.
pub fn screen_print(frame: &Frame, table: &text::Table, holes: &[(u8, u8, u8)]) -> String {
    let covered: BTreeSet<usize> =
        holes.iter().flat_map(|h| (0..usize::from(h.2)).map(|i| usize::from(h.0) * Rows::COLS + usize::from(h.1) + i)).collect();
    let mut sha = Sha256::new();
    for (i, &b) in frame.cells.iter().enumerate() {
        let picture = if covered.contains(&i) { 0 } else { table.picture(b).map_or(0, u32::from) };
        sha.update(picture.to_le_bytes());
    }
    text::raw_hex(&sha.finalize())
}

/// The title: the longest words in or just under the frame of the window that holds the first box.
pub fn title(frame: &Frame, table: &text::Table, first: (u8, u8, u8), covered: &[(u8, u8, u8)]) -> Option<Title> {
    let free =
        |r: usize, c: usize| !covered.iter().any(|h| usize::from(h.0) == r && (usize::from(h.1)..usize::from(h.1 + h.2)).contains(&c));
    (0..=usize::from(first.0))
        .rev()
        .filter_map(|row| {
            let line = frame.letters(table, row);
            let mut best: Option<(usize, usize)> = None;
            let mut i = 0;
            while i < line.len() {
                if !line[i].is_alphabetic() || !free(row, i) {
                    i += 1;
                    continue;
                }
                let start = i;
                while i < line.len() && free(row, i) && !border(line[i]) && !(line[i] == ' ' && line[i..].iter().take(6).all(|&c| c == ' '))
                {
                    i += 1;
                }
                if best.is_none_or(|b| i - start > b.1 - b.0) {
                    best = Some((start, i));
                }
            }
            let (a, b) = best?;
            let text: String = line[a..b].iter().collect::<String>().trim_end().to_owned();
            // A label ends in a colon and stands in front of a box. A title does neither.
            let framed = line.iter().filter(|&&c| border(c)).count() >= 10 || row + 1 < usize::from(first.0);
            (text.chars().count() >= 6 && !text.contains(':') && framed).then_some(Title { row: row as u8, col: a as u8, text })
        })
        .next()
}

/// What else the save changed: indexes, counters, the date the program fills in.
pub fn side_changes(before: &Files, afters: &[Files], file: &str, boxes: &BTreeSet<String>, key: &str, letters: &str) -> SideChanges {
    let mut got: SideChanges = Vec::new();
    let mut add = |file: &str, kind: SideKind, column: Option<&str>, note: &str| {
        let one = SideChange { file: file.into(), kind, column: column.map(str::to_owned), note: note.into() };
        if !got.iter().any(|s| s.file == one.file && s.kind == one.kind && s.column == one.column) {
            got.push(one);
        }
    };
    for after in afters {
        for name in changed_files(before, after) {
            if name == file {
                add(file, SideKind::Header, None, "the date of the last change and the number of rows");
                continue;
            }
            let ext = name.rsplit_once('.').map_or("", |(_, e)| e);
            match ext {
                "NTX" | "NDX" | "CDX" | "IDX" => {
                    add(&name, SideKind::Index, None, "changes with each new record: a sorted list. We did not check what is in it")
                }
                "DBT" | "FPT" => {
                    add(&name, SideKind::Memo, None, "changes with each new record: long texts. We did not check what is in it")
                }
                _ => add(&name, SideKind::Counter, None, "changes with each new record. We did not check what is in it"),
            }
        }
        let Some(table) = tables(after, letters).into_iter().find(|t| t.file == file) else { continue };
        let Some(row) = table.live().max_by_key(|r| r.number) else { continue };
        for c in table.columns.iter().filter(|c| !boxes.contains(&c.name) && c.name != key && c.kind != "M") {
            if row.values.get(&c.name).is_some_and(|v| !v.is_empty()) {
                let (kind, note) = if c.kind == "D" {
                    (SideKind::Date, "a date that the program fills in itself")
                } else {
                    (SideKind::Counter, "the program fills this in itself")
                };
                add(file, kind, Some(&c.name), note);
            }
        }
    }
    got
}

#[derive(Debug, Clone, Serialize)]
pub struct Built {
    pub map: FormMap,
    pub form: Form,
    /// Rules of the contract that the map breaks. A map with one line here is never published.
    pub problems: Vec<String>,
}

/// How many letters the box takes. A column of letters or digits can be shorter than the box. A number that is stored as bytes has a
/// width that says nothing about letters: four bytes hold 58.35.
pub fn limit(slots: usize, kind: &str, len: usize) -> u16 {
    let letters = matches!(kind, "C" | "N" | "F" | "D" | "L" | "M" | "text" | "text-nul" | "text-len" | "digits");
    // The first byte of a Turbo Pascal text says how long it is.
    let room = if kind == "text-len" { len.saturating_sub(1) } else { len };
    (if letters { slots.min(room) } else { slots }) as u16
}

pub fn build(seen: Seen, before: &Files, afters: &[Files]) -> Result<Built, String> {
    let table = text::Table::by_name(&seen.table).ok_or("no such letter table")?;
    let data =
        afters.iter().find_map(|a| tables(a, &seen.table).into_iter().find(|t| t.file == seen.file)).ok_or("the table cannot be read")?;
    let mut rules = Vec::new();
    for (b, n) in seen.boxes.iter().zip(&seen.names) {
        let c = data.columns.iter().find(|c| c.name == b.column).ok_or_else(|| format!("{}: no such column", n.key))?;
        let slots = b.mask.as_ref().map_or(usize::from(b.at.2), |m| m.chars().filter(|c| matches!(c, '9' | 'A' | 'X')).count());
        let date = b.date.map(|(order, year_digits)| DateRule {
            order,
            year_digits,
            century: (year_digits == 2).then(|| Century { from: 1900, evidence_id: seen.evidence_id.clone() }),
            calendar: Calendar::Gregory,
        });
        let number = (date.is_none() && is_number(&c.kind)).then(|| NumberRule {
            decimal: ".".into(),
            places: c.places,
            stored: if matches!(c.kind.as_str(), "N" | "F") { format!("dbf-{}", c.kind) } else { c.kind.clone() },
        });
        let mask = b.mask.clone().filter(|_| date.is_none());
        rules.push(BoxRule {
            key: n.key.clone(),
            screen: "main".into(),
            at: b.at,
            column: b.column.clone(),
            required: b.required,
            max_bytes: if date.is_some() { b.at.2.into() } else { limit(slots, &c.kind, c.len as usize) },
            letters: if b.capitals { Letters::Capitals } else { Letters::AsTyped },
            read_back: if mask.is_some() { ReadBack::Masked } else { ReadBack::Trimmed },
            date,
            number,
            choices: b.choices.clone(),
            mask,
        });
    }
    let letters = LetterMap {
        table: seen.table.clone(),
        table_sha: table.sha_hex(),
        proof: seen.table_proof,
        evidence_id: Some(seen.evidence_id.clone()),
        order: LetterOrder::Logical,
        shaped: false,
    };
    let text = TextRule {
        input: letters.clone(),
        screen: letters.clone(),
        storage: letters,
        keyboard: seen.keyboard.clone(),
        font_sha: None,
        proven_letters: seen.proven_letters.clone(),
    };
    let fields = rules
        .iter()
        .zip(&seen.names)
        .zip(&seen.boxes)
        .map(|((rule, n), b)| Field {
            key: rule.key.clone(),
            label: n.label.clone(),
            old_label: n.old_label.clone(),
            hint: b.hint.clone(),
            kind: match rule {
                r if r.date.is_some() => FieldKind::Date,
                r if r.choices.is_some() => FieldKind::Choice,
                r if r.number.is_some() => FieldKind::Number,
                _ => FieldKind::Text,
            },
            rule: rule.clone(),
            hidden_for: Vec::new(),
            fixed: None,
        })
        .collect();
    let columns = rules.iter().map(|r| r.column.clone()).collect();
    // A key that the form shows is one that a person types. Without a box only the program can find it.
    let key = rules.iter().find(|r| r.column == seen.key_column).map(|r| r.key.clone());
    let (file, row_key) = (seen.file.clone(), RowKey { picked: key.is_none(), field: key });
    let map = FormMap {
        side_changes: side_changes(before, afters, &seen.file, &columns, &seen.key_column, &seen.table),
        form_id: seen.form_id.clone(),
        program_id: seen.program_id.clone(),
        version: 1,
        start_keys: seen.start_keys,
        path_keys: seen.path_keys,
        boxes: rules,
        end_keys: seen.end_keys,
        leave_keys: seen.leave_keys,
        after_save_answers: seen.after_save_answers,
        expect_title: seen.title,
        screen_print: seen.screen_print,
        masked_cells: seen.masked_cells,
        file: seen.file,
        key_column: seen.key_column,
        open_row: seen.open_row,
        text: text.clone(),
        danger_keys: seen.danger_keys,
        hand_fixes: 0,
    };
    let (id, program_id, name, old_language) = (seen.form_id, seen.program_id, seen.form_name, seen.language);
    let form = Form { id, program_id, version: 1, name, old_language, text, file, row_key, fields };
    let mut problems = map.problems();
    problems.extend(form.problems());
    Ok(Built { map, form, problems })
}
