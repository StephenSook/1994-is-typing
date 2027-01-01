//! One yes of a person for one kind of key on one form. Without it, a form with a dangerous word in its foot line would ask for each key
//! in each box, and a person who is asked that often says yes without reading.
//!
//! Such a yes belongs to a name, and the name is made from every cell outside the boxes of the form. So when one cell there is not what
//! it was, the yes does not count. It never covers a key that the screen itself calls dangerous, a key while the program asks something,
//! or a key outside a proven box.

use super::danger::{self, Press};
use super::look::{Around, At, Frame};
use super::place::{self, Form, Text};
use super::words::{self, Role};
use contract::Rows;
use serde::Deserialize;
use text::Table;

const COLS: usize = Rows::COLS;

/// What a person said about one kind of key on one form.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FormYes {
    /// The name of the form.
    pub form: String,
    /// "text" for our own letters and Backspace, or the name of one key.
    pub kind: String,
    /// In these boxes the key once did more than move the cursor. There it needs a yes of its own.
    pub except: Vec<At>,
}

/// The yes that a key needs here.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cover {
    pub screen: String,
    pub kind: String,
    /// The name holds for this run only.
    pub once: bool,
    /// The key needs a yes for this box alone.
    pub alone: bool,
    pub said: bool,
}

/// Is what stands in this box our own text or the front part of it, and at least one letter?
fn ours_left(frame: &Frame, table: &Table, t: &Text) -> bool {
    let (r, c, n) = t.at;
    let shown = |f: &Frame| f.letters(table, r)[c..c + n].iter().collect::<String>().trim().to_owned();
    t.filled.as_ref().filter(|(a, b, typed)| a.rows == frame.rows && b.rows == frame.rows && !typed.trim().is_empty()).is_some_and(
        |(before, after, typed)| {
            let left = shown(frame);
            left.contains(char::is_alphanumeric) && shown(after).starts_with(&left) && place::shows(before, after, table, t.at, typed)
        },
    )
}

/// The screen with the boxes of the form as they were when it opened.
fn outside(frame: &Frame, opened: &Frame, boxes: impl Iterator<Item = At>) -> Frame {
    let mut got = frame.clone();
    for (r, c, n) in boxes.filter(|b| b.0 < frame.rows && b.1 + b.2 <= COLS) {
        let place = r * COLS + c..r * COLS + c + n;
        got.cells[place.clone()].copy_from_slice(&opened.cells[place.clone()]);
        got.colours[place.clone()].copy_from_slice(&opened.colours[place]);
    }
    got
}

/// Can one yes for the form be enough for this key? Nothing means that the key needs its own yes on exactly this screen.
pub fn cover(frame: &Frame, table: &Table, press: &Press, around: &Around, form: &Form, text: Option<&Text>) -> Option<Cover> {
    let t = text.filter(|t| !t.given)?;
    let opened = form.opened.last().filter(|o| o.rows == frame.rows)?;
    let kind = match press {
        Press::Typed(_) if !t.shop => "text",
        Press::Key(k) if k == "Backspace" && ours_left(frame, table, t) => "text",
        Press::Key(k) if matches!(k.as_str(), "Enter" | "Home" | "End") => k,
        _ => return None,
    };
    let (r, c, n) = t.at;
    let in_box = frame.cursor.0 == r && (c..=c + n).contains(&frame.cursor.1) && !place::waited(frame, table, form, t.at);
    // What the screen calls this key. `D-delete` counts for the letter too.
    let named = |key: &str| match press {
        Press::Typed(ch) => key.trim_start_matches('=').eq_ignore_ascii_case(&ch.to_string()),
        Press::Key(k) => key == k,
        Press::Command(_) => true,
    };
    let risky = |s: &super::look::Shown| matches!(s.role, Role::Danger | Role::Leave | Role::Save) || words::says_yes(&s.word);
    let own = frame.every_key(table).iter().any(|s| named(&s.key) && risky(s));
    // What we typed into the boxes is no question: an S alone can be read as a yes.
    let boxes = || form.had.iter().chain(&around.ours).copied().chain([t.at]);
    let around_boxes = outside(frame, opened, boxes());
    let others = place::without_answers(&around_boxes, table, around, t.at).unwrap_or_else(|| around_boxes.clone());
    // A `(Y/N)` that the form had from the start is a part of it. Every other question stops all of this, wherever the cursor is.
    let old = opened.questions(table, around);
    let asks = others.questions(table, around).iter().any(|a| a.active || !old.iter().any(|o| (o.row, &o.text) == (a.row, &a.text)));
    if !in_box || own || asks {
        return None;
    }
    let (name, once) = danger::form_name(&around_boxes, frame, table, around);
    if name.is_empty() {
        return None;
    }
    let yes = around.forms.iter().find(|y| y.form == name && y.kind == kind);
    let alone = yes.is_some_and(|y| y.except.contains(&t.at));
    let screen = if alone { format!("{name}:{r}:{c}:{n}") } else { name };
    let said = if alone { around.told.iter().any(|y| y.question == screen && y.answer == kind) } else { yes.is_some() };
    Some(Cover { screen, kind: kind.to_owned(), once, alone, said })
}

/// What a key did besides moving the cursor and changing the box it stood in. Nothing: the yes may go on.
pub fn effect(before: &Frame, after: &Frame, table: &Table, around: &Around, (r, c, n): At) -> Vec<String> {
    if before.rows != after.rows {
        return vec!["the screen got another size".into()];
    }
    let inside = |i: usize, (r, c, n): At| (r * COLS + c..r * COLS + c + n).contains(&i);
    // A box that lights up when the cursor comes, with the same letters in it, is only the cursor.
    let lit = after.here(table);
    let rows: std::collections::BTreeSet<usize> = place::changed(before, after, table, around)
        .into_iter()
        .filter(|i| !inside(*i, (r, c, n)) && !(before.cells[*i] == after.cells[*i] && lit.is_some_and(|b| inside(*i, b))))
        .map(|i| i / COLS)
        .collect();
    let (old, new) = (around.private.frame(before, table), around.private.frame(after, table));
    let line = |f: &Frame, r: usize| f.line(table, r).trim().to_owned();
    rows.into_iter().map(|r| format!("line {r}: \"{}\" became \"{}\"", line(&old, r), line(&new, r))).collect()
}

/// The words of the screen that hold a danger, for the person who is asked.
pub fn labels(frame: &Frame, table: &Table) -> Vec<String> {
    let mut got: Vec<String> = Vec::new();
    for row in 0..frame.rows {
        let line = frame.line(table, row);
        for part in line.split(super::look::border).flat_map(|p| p.split("  ")).map(str::trim) {
            if words::anywhere(part).is_none() {
                continue;
            }
            // `F7-select DEL-delete` is two keys, and only one is the danger. Other words stay together.
            let key = |w: &&str| words::anywhere(w).is_some() && w.trim_matches(|c: char| !c.is_alphanumeric()).contains(['-', '=', ':']);
            let keys: Vec<&str> = part.split(' ').filter(key).collect();
            let label = if keys.is_empty() { part.trim_matches(['[', ']', ' ']).to_owned() } else { keys.join(" ") };
            if !got.contains(&label) {
                got.push(label);
            }
        }
    }
    got
}
