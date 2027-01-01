//! What a map and a job ask for, checked once before the first key.
use crate::{Action, words};
use contract::{Checked, FormMap, Job, Key, NamedKey, OpenBy, Place, QuestionLine, ReadBack, Rows};
use std::collections::BTreeSet;

pub(crate) struct Plan {
    pub map: FormMap,
    /// The value of each box, in the order of the map.
    pub asked: Vec<String>,
    /// The box that finds the record again. None when the program shows its last record by itself.
    pub opens_by: Option<usize>,
    /// On a shop's own old computer nobody can look into the file.
    pub file_check: bool,
}

/// A mask over a part of a line hides a clock or a date. One over a whole line can hide a list or a menu too.
pub(crate) fn is_clock((_, _, len): (u8, u8, u8)) -> bool {
    usize::from(len) < Rows::COLS
}

fn person<T>(why: impl Into<String>) -> Result<T, Action> {
    Err(Action::NeedsPerson(why.into()))
}

impl Plan {
    /// `row_key` is the number that the machine picked for a new record. A phone never sends it.
    pub fn new(map: &FormMap, job: &Job, row_key: Option<&str>) -> Result<Self, Action> {
        let (form_id, form_version, values) = match job {
            Job::Add { form_id, form_version, values, .. } => (form_id, form_version, values),
            Job::Edit { .. } => return person("the map says how to add a record, not how to change one"),
            _ => return person("this kind of job is not typed into a form"),
        };
        if let Some(why) = map.problems().first() {
            return person(format!("the map cannot be used: {why}"));
        }
        if let Some(why) = job.problems().first() {
            return person(format!("the job cannot be used: {why}"));
        }
        if *form_id != map.form_id || *form_version != map.version {
            return person("the job is for another form, or for another version of it");
        }
        check_boxes(map)?;
        check_keys(map)?;
        if let Some(key) = values.keys().find(|k| !map.boxes.iter().any(|b| b.key == **k)) {
            return person(format!("the form has no box '{key}'"));
        }

        let mut asked = Vec::with_capacity(map.boxes.len());
        for b in &map.boxes {
            let own = row_key.filter(|_| b.column == map.key_column);
            let value = match (values.get(&b.key), own) {
                (Some(sent), Some(own)) if sent != own => return person(format!("two different values for the box '{}'", b.key)),
                (Some(value), _) => value.as_str(),
                (None, Some(own)) => own,
                (None, None) => return person(format!("nobody gave a value for the box '{}'", b.key)),
            };
            check_value(map, b, value)?;
            asked.push(value.to_owned());
        }
        let opens_by = opening_box(map)?;
        if opens_by.is_some_and(|i| asked[i].is_empty()) {
            return person("the record cannot be opened again without its key");
        }
        // Reading back only the number that we typed a moment ago proves nothing.
        if !asked.iter().enumerate().any(|(i, v)| Some(i) != opens_by && !v.is_empty()) {
            return person("the job holds nothing that could be read back");
        }
        Ok(Self { map: map.clone(), asked, opens_by, file_check: job.place() != Place::OldPc })
    }
}

impl Plan {
    /// A value the way its box shows it, with the marks of the pattern.
    pub fn as_shown(&self, i: usize) -> String {
        let mut left = self.asked[i].chars();
        let slot = |m: char| if matches!(m, '9' | 'A' | 'X') { left.next().unwrap_or(' ') } else { m };
        self.map.boxes[i]
            .mask
            .as_ref()
            .filter(|_| !self.asked[i].is_empty())
            .map_or_else(String::new, |mask| mask.chars().map(slot).collect())
    }
}

fn check_value(map: &FormMap, b: &contract::BoxRule, value: &str) -> Result<(), Action> {
    let refuse = |why: &str| Err(Action::Refuse(format!("box '{}': {why}", b.key)));
    match text::encode_proven(value, &map.text) {
        Ok(_) => {}
        Err(text::TextError::Letters(bad)) => {
            let letters = bad.iter().map(|l| l.letter.escape_debug().to_string()).collect::<Vec<_>>().join(" ");
            return refuse(&format!("these letters are not proven for this program: {letters}"));
        }
        Err(_) => return person("the letter tables of this map cannot be used"),
    }
    if value.trim() != value {
        return refuse("a space at the end or at the start cannot be seen on the old screen");
    }
    if !check::fits(b, value) {
        return refuse("the old box cannot take this value");
    }
    Ok(())
}

fn check_boxes(map: &FormMap) -> Result<(), Action> {
    let on_screen = |&(row, col, len): &(u8, u8, u8)| {
        usize::from(row) < Rows::R50.count() && usize::from(col) + usize::from(len) <= Rows::COLS && len > 0
    };
    if !map.boxes.iter().map(|b| &b.at).chain(&map.masked_cells).all(on_screen) {
        return person("the map has a box outside the screen");
    }
    if map.boxes.iter().map(|b| &b.key).collect::<BTreeSet<_>>().len() != map.boxes.len() || map.boxes.len() > 64 {
        return person("the map has too many boxes, or two with the same key");
    }
    if map.boxes.iter().any(|b| b.screen != map.boxes[0].screen) {
        return person("a form on two pages is not supported");
    }
    let odd_mask = |b: &contract::BoxRule| match &b.mask {
        Some(mask) => mask.chars().count() != usize::from(b.at.2),
        None => b.read_back == ReadBack::Masked,
    };
    if let Some(b) = map.boxes.iter().find(|b| odd_mask(b)) {
        return person(format!("the pattern of the box '{}' does not fit", b.key));
    }
    Ok(())
}

/// Every key of the map must have words to wait for where it begins, and none may be dangerous.
fn check_keys(map: &FormMap) -> Result<(), Action> {
    let chains = [&map.start_keys, &map.path_keys, &map.end_keys, &map.leave_keys, &map.open_row.keys];
    if map.path_keys.is_empty()
        || chains.iter().any(|c| c.len() > 64)
        || map.after_save_answers.iter().map(|a| a.press.len()).sum::<usize>() > 64
    {
        return person("the map has no way to the form, or too many keys");
    }
    if chains.iter().any(|c| c.first().is_some_and(|s| s.wait_for.as_ref().is_none_or(|w| w.trim().is_empty()))) {
        return person("a key of the map would go in without looking at the screen first");
    }
    for s in chains.into_iter().flatten() {
        let cue = s.wait_for.as_deref();
        // "F2-print" in a menu line is no question.
        let asks = s.line.is_some() || cue.is_some_and(|c| c.contains('?'));
        check_question(map, cue, s.line.as_ref(), std::slice::from_ref(&s.press), asks)?;
    }
    for a in &map.after_save_answers {
        check_question(map, Some(&a.when_shown), a.line.as_ref(), &a.press, true)?;
    }
    Ok(())
}

fn check_question(map: &FormMap, cue: Option<&str>, line: Option<&QuestionLine>, press: &[Key], asks: bool) -> Result<(), Action> {
    if let Some(danger) = map.danger_keys.iter().find(|d| press.contains(&d.press)) {
        return person(format!("the map presses the key that the program calls '{}'", danger.label));
    }
    let Some(words) = line.map(|l| l.text.as_str()).or(cue) else { return Ok(()) };
    if words::dangerous(words) {
        return person(format!("the map answers a question that nobody but a person may answer: {words}"));
    }
    if asks && words::about_printing(words) && !press.iter().all(says_no) {
        return person(format!("the map would not say no to the printer: {words}"));
    }
    Ok(())
}

pub(crate) fn says_no(key: &Key) -> bool {
    match key {
        Key::Key(key) => *key == NamedKey::Esc,
        Key::Text(text) => text.eq_ignore_ascii_case("n"),
    }
}

fn opening_box(map: &FormMap) -> Result<Option<usize>, Action> {
    let column = match map.open_row.by {
        OpenBy::Last => return Ok(None),
        OpenBy::Key => Some(&map.key_column),
        OpenBy::Column => map.open_row.column.as_ref(),
    };
    match map.boxes.iter().position(|b| Some(&b.column) == column) {
        Some(i) => Ok(Some(i)),
        None => person("the record cannot be opened again: the form has no box for its key"),
    }
}
