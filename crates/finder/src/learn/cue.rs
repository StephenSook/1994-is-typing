//! What a map needs before the driver of the cloud may use it: words to wait for in front of its keys, and no key that only a person
//! knows. The words come from screens of proven records and from nowhere else.

use super::{Frame, look::border, words};
use contract::{FormMap, Key, KeyStep, OpenBy, QuestionLine, Title};
use serde::{Deserialize, Serialize};
use text::Table;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Words {
    /// They came with this screen. The best ones stand first.
    pub new: Vec<String>,
    /// They stood on the screen before, too.
    pub old: Vec<String>,
}

/// The screens of one moment, one from each record, and the screens around it.
#[derive(Debug, Clone, Deserialize)]
pub struct Moment {
    /// The screen on which the key went in.
    pub on: Vec<Frame>,
    /// The screen of the key before, when there was one.
    #[serde(default)]
    pub before: Vec<Frame>,
    /// Screens on which the words must be gone.
    #[serde(default)]
    pub gone: Vec<Frame>,
    /// The boxes of the form. They count only where the title stands.
    #[serde(default)]
    pub boxes: Vec<(u8, u8, u8)>,
    #[serde(default)]
    pub title: Option<Title>,
}

/// The pieces of one line, with the column where each begins. Lines of a frame and two spaces part them.
fn pieces(line: &str) -> Vec<(usize, String)> {
    let letters: Vec<char> = line.chars().collect();
    let (mut got, mut at) = (Vec::new(), 0);
    while at < letters.len() {
        let gap =
            |i: usize| letters.get(i).is_none_or(|c| border(*c)) || (letters[i] == ' ' && letters.get(i + 1).is_none_or(|c| *c == ' '));
        if letters[at] == ' ' || border(letters[at]) {
            at += 1;
            continue;
        }
        let end = (at..).find(|i| gap(*i)).unwrap_or(letters.len());
        got.push((at, letters[at..end].iter().collect()));
        at = end;
    }
    got
}

/// Words that stood at the same place on every one of these screens, outside the boxes. No digits: a number can count on. No dangerous
/// word: nobody should wait for one.
pub fn words(moment: &Moment, table: &Table) -> Words {
    let mut got = Words { new: Vec::new(), old: Vec::new() };
    let Some((first, others)) = moment.on.split_first() else { return got };
    let is_form = |f: &Frame| {
        moment.title.as_ref().is_some_and(|t| {
            let line: String = f.line(table, usize::from(t.row)).chars().skip(usize::from(t.col)).collect();
            usize::from(t.row) < f.rows && line.starts_with(&t.text)
        })
    };
    let form = moment.on.iter().any(is_form);
    let has = |f: &Frame, row: usize, text: &str| row < f.rows && f.line(table, row).contains(text);
    for row in 0..first.rows {
        for (at, text) in pieces(&first.line(table, row)) {
            let end = at + text.chars().count();
            let in_box = form
                && moment
                    .boxes
                    .iter()
                    .any(|&(r, c, n)| usize::from(r) == row && usize::from(c) < end && at < usize::from(c) + usize::from(n));
            let stands = |f: &Frame| row < f.rows && pieces(&f.line(table, row)).contains(&(at, text.clone()));
            let letters = text.chars().filter(|c| c.is_alphabetic()).count();
            let plain = letters >= 5 && !text.contains(|c: char| c.is_numeric()) && !words::dangerous(&text);
            let gone = moment.gone.iter().all(|f| (0..f.rows).all(|r| !has(f, r, &text)));
            if in_box || !plain || !gone || !others.iter().all(stands) {
                continue;
            }
            let new = moment.before.iter().all(|f| !has(f, row, &text));
            (if new { &mut got.new } else { &mut got.old }).push(text);
        }
    }
    for list in [&mut got.new, &mut got.old] {
        list.sort_by_key(|w| std::cmp::Reverse(w.chars().count()));
    }
    got
}

/// The message line on which the program asks this, when it is one: on every screen the same words in the same place, and nothing else of
/// the empty form is different, apart from the boxes. A question in a window has no line. `holes`: the boxes, the clocks and the dates.
pub fn line(form: &Frame, on: &[Frame], cue: &str, holes: &[(u8, u8, u8)], table: &Table) -> Option<QuestionLine> {
    let hole = |row: usize, col: usize| {
        holes.iter().any(|&(r, c, n)| usize::from(r) == row && (usize::from(c)..usize::from(c) + usize::from(n)).contains(&col))
    };
    let one = |now: &Frame| {
        if now.rows != form.rows {
            return None;
        }
        let other = |row: usize| {
            let (was, is) = (form.letters(table, row), now.letters(table, row));
            (0..is.len()).filter(|&c| was[c] != is[c] && !hole(row, c)).collect::<Vec<_>>()
        };
        let mut rows = (0..now.rows).map(|r| (r, other(r))).filter(|(_, cells)| !cells.is_empty());
        let (Some((row, cells)), None) = (rows.next(), rows.next()) else { return None };
        let words = now.letters(table, row);
        let begin = words.windows(cue.chars().count().max(1)).position(|w| w.iter().collect::<String>() == cue)?;
        // It begins where the line begins to differ, at the first letter of that word, and goes on to the frame or to the edge.
        let mut from = begin.min(cells[0]);
        while from > 0 && words[from - 1] != ' ' && !border(words[from - 1]) && words[from] != ' ' {
            from -= 1;
        }
        let from = (from..=begin).find(|&c| words[c] != ' ')?;
        let to = (from..words.len()).find(|&c| border(words[c])).unwrap_or(words.len());
        let all_in = cells.iter().all(|c| (from..to).contains(c) || words[*c] == ' ' && *c < from && form.letters(table, row)[*c] == ' ');
        if !all_in || (from..to).any(|c| hole(row, c)) {
            return None;
        }
        let text = words[from..to].iter().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
        text.contains(cue).then_some(QuestionLine { row: row as u8, col: from as u8, width: (to - from) as u8, text })
    };
    let first = one(on.first()?)?;
    on.iter().all(|now| one(now).as_ref() == Some(&first)).then_some(first)
}

/// Is this text a place for something that only a person or a record knows, like `{code}`?
fn placeholder(key: &Key) -> Option<&str> {
    let Key::Text(text) = key else { return None };
    text.strip_prefix('{')?.strip_suffix('}').filter(|name| !name.is_empty())
}

/// Why the driver of the cloud cannot use this map. Nothing means that it is ready.
pub fn not_ready(map: &FormMap) -> Vec<String> {
    let chains = [
        ("to start the program", &map.start_keys),
        ("to the form", &map.path_keys),
        ("that save", &map.end_keys),
        ("that leave the form", &map.leave_keys),
        ("back to the record", &map.open_row.keys),
    ];
    let mut why = Vec::new();
    for (what, steps) in chains {
        if steps.first().is_some_and(|s: &KeyStep| s.wait_for.as_ref().is_none_or(|w| w.trim().is_empty())) {
            why.push(format!("no words stood in the same place in front of the first of the keys {what}"));
        }
        let names = steps.iter().filter_map(|s| placeholder(&s.press));
        why.extend(names.map(|name| format!("the keys {what} need the text {name}, and a map may not hold it")));
    }
    let answers = map.after_save_answers.iter().flat_map(|a| &a.press).filter_map(placeholder);
    why.extend(answers.map(|name| format!("an answer needs the text {name}, and a map may not hold it")));
    let column = match map.open_row.by {
        OpenBy::Last => None,
        OpenBy::Key => Some(map.key_column.as_str()),
        OpenBy::Column => Some(map.open_row.column.as_deref().unwrap_or_default()),
    };
    if let Some(column) = column.filter(|c| !map.boxes.iter().any(|b| b.column == *c)) {
        why.push(format!("the program asks for {column} to show a record again, and the form has no such box"));
    }
    let presses = chains.iter().flat_map(|c| c.1).map(|s| &s.press).chain(map.after_save_answers.iter().flat_map(|a| &a.press));
    for danger in map.danger_keys.iter().filter(|d| presses.clone().any(|p| *p == d.press)) {
        why.push(format!("the map presses a key that the program calls '{}'", danger.label));
    }
    why
}
