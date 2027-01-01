//! The one proof about a record, for the learner on our computer and for the page. It gets raw things and no conclusions: the files before
//! and after, every screen with the key that went in on it, and which value each letter belongs to. It can say three things: what the
//! checker says about the record, whether the old program itself showed the record after a new start, and what became of a wrong value.

use super::danger::Press;
use super::evidence::{Files, LAYOUTS, same_value, tables};
use super::look::Frame;
use super::saved::{self, Said, read_box, shown};
use contract::{BookTable, BoxRule, FormMap, Row, Rows, Table, Vals};
use serde::{Deserialize, Serialize};

/// One key that the program took, and the screen that it went in on.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub on: Frame,
    pub press: Press,
    /// The box of the record whose value this letter belongs to. None: a key of the map, or a text of a person.
    #[serde(default)]
    pub from: Option<String>,
}

/// One run of the old program, from its start to its last screen. No last screen: the emulator broke.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Run {
    pub steps: Vec<Step>,
    pub last: Option<Frame>,
}

impl Run {
    fn after(&self, step: usize) -> Option<&Frame> {
        self.steps.get(step + 1).map(|s| &s.on).or(self.last.as_ref())
    }

    fn letters(&self) -> impl Iterator<Item = (usize, char)> {
        self.steps.iter().enumerate().filter_map(|(i, s)| match s.press {
            Press::Typed(c) | Press::Command(c) => Some((i, c)),
            Press::Key(_) => None,
        })
    }
}

/// Everything that was seen of one record.
pub struct Raw<'a> {
    pub map: &'a FormMap,
    pub before: &'a Files,
    pub after: &'a Files,
    pub asked: &'a Vals,
    pub run: &'a Run,
    /// The run after a new start, and the form as it stands without a record.
    pub again: Option<(&'a Run, &'a Frame)>,
    /// The box that got a wrong value on purpose.
    pub bad: Option<&'a str>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Fate {
    /// Every table was read whole before and after, and no living row is new, changed or gone.
    Refused,
    /// A new row stayed in the file. The wrong value is not in it, and every old row is as it was.
    Unfinished,
    /// The wrong value, or a part of it, stands in a living row.
    Accepted,
    /// An old row is not what it was.
    Changed,
    CannotSay,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Bad {
    pub fate: Fate,
    /// In plain words, without a value of the shop.
    pub how: String,
    /// The columns of an unfinished row that hold something.
    pub left: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proof {
    #[serde(flatten)]
    pub said: Said,
    pub opened_again: bool,
    pub bad: Option<Bad>,
}

pub fn prove(raw: &Raw) -> Proof {
    let seen = raw.again.map(|(run, form)| opened(raw.map, raw.asked, run, form));
    let said = saved::saved(raw.map, raw.before, raw.after, raw.asked, seen.as_ref().map(|s| s.as_ref().map_err(String::as_str)));
    Proof { opened_again: matches!(seen, Some(Ok(_))), bad: raw.bad.map(|key| bad(raw, key)), said }
}

fn bare(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_uppercase).collect()
}

/// The key after which this whole value was typed in the run, wherever it went. A value of one or two places has to be a text by itself,
/// or the 3 of a menu would be the 3 of a box.
fn typed_at(run: &Run, value: &str) -> Option<usize> {
    let want = bare(value);
    let (mut all, mut text, mut last) = (String::new(), String::new(), None);
    for (i, c) in run.letters() {
        let gap = last.is_some_and(|l: usize| {
            run.steps[l + 1..i].iter().any(|s| !matches!(&s.press, Press::Key(k) if matches!(k.as_str(), "Left" | "Right")))
        });
        if gap {
            text.clear();
        }
        for x in c.to_uppercase().filter(|x| x.is_alphanumeric()) {
            all.push(x);
            text.push(x);
        }
        last = Some(i);
        if if want.chars().count() > 2 { all.ends_with(&want) } else { text == want } {
            return Some(i);
        }
    }
    None
}

/// Did the old program itself show the record? All values stand in the places of the form, and one of them, beside the one that names the
/// record, came from the program: nobody typed it in this run, and the empty form does not show it. A value that was typed to find the
/// record proves nothing, and it has to be typed before the record stood there.
fn opened(map: &FormMap, asked: &Vals, run: &Run, form: &Frame) -> Result<(Vals, i32, Frame), String> {
    let table = text::Table::by_name(&map.text.storage.table).ok_or("no such letter table")?;
    let last = run.last.as_ref().ok_or("the second start did not come to its end")?;
    let (shift, values) = shown(last, &table, map, asked)
        .ok_or("after a new start the screen did not show all values of the record in the places of the form")?;
    let empty =
        |b: &BoxRule| [0, shift].into_iter().all(|s| read_box(form, &table, b, s).is_some_and(|v| bare(&v) != bare(&asked[&b.key])));
    let full: Vec<(&BoxRule, Option<usize>)> =
        map.boxes.iter().filter(|b| !bare(&asked[&b.key]).is_empty()).map(|b| (b, typed_at(run, &asked[&b.key]))).collect();
    let own: Vec<&BoxRule> = full.iter().filter(|(b, t)| t.is_none() && b.column != map.key_column && empty(b)).map(|f| f.0).collect();
    if own.is_empty() {
        return Err("after a new start every value on the screen was typed there, names the record, or stands in the empty form too".into());
    }
    let there = |f: &Frame| own.iter().all(|b| read_box(f, &table, b, shift).as_ref() == asked.get(&b.key));
    let stood = run.steps.iter().position(|s| there(&s.on)).unwrap_or(run.steps.len());
    if full.iter().any(|(_, t)| t.is_some_and(|t| t >= stood)) {
        return Err("a value of the record was typed after the record stood on the screen".into());
    }
    Ok((values, shift, last.clone()))
}

fn bad(raw: &Raw, key: &str) -> Bad {
    let say = |fate, how: &str| Bad { fate, how: how.into(), left: Vec::new() };
    let rule = raw.map.boxes.iter().find(|b| b.key == key);
    let (Some(rule), Some(value), Some(letters)) = (rule, raw.asked.get(key), text::Table::by_name(&raw.map.text.storage.table)) else {
        return say(Fate::CannotSay, "the map does not know the box of the wrong value");
    };
    // The files come first: what stands in them counts, whatever the screen looked like.
    let left = match stayed(raw, rule, value, &letters) {
        Ok(left) => left,
        Err((fate, how)) => return say(fate, &how),
    };
    match typed(raw.map, rule, value, raw.run, &letters) {
        Err(why) => say(Fate::CannotSay, why),
        Ok(how) => match left {
            None => say(Fate::Refused, &how),
            Some(left) => Bad { left, ..say(Fate::Unfinished, &how) },
        },
    }
}

/// How the wrong value went in, from the screens. Err: this run never tried it, so it says nothing.
fn typed(map: &FormMap, rule: &BoxRule, value: &str, run: &Run, table: &text::Table) -> Result<String, &'static str> {
    let (r, c, n) = (usize::from(rule.at.0), usize::from(rule.at.1), usize::from(rule.at.2));
    let cells = |f: &Frame| f.cells.get(r * Rows::COLS + c..r * Rows::COLS + c + n).map(<[u8]>::to_vec);
    let all: Vec<char> = value.chars().collect();
    let (mut next, mut refused, mut end) = (0, None, 0);
    for (i, step) in run.steps.iter().enumerate().filter(|(_, s)| s.from.as_deref() == Some(&rule.key)) {
        let Press::Typed(letter) = step.press else { continue };
        // The last place of a box is its start and its width, minus one. One more is its neighbour.
        if step.on.cursor.0 != r || !(c..c + n).contains(&step.on.cursor.1) {
            return Err("a letter of the wrong value went to another place");
        }
        // The marks of a pattern stand in the box by themselves.
        while all.get(next).is_some_and(|x| *x != letter && !x.is_alphanumeric()) {
            next += 1;
        }
        if refused.is_some() && all.get(next) != Some(&letter) {
            break; // the hands went on with the next letter, but the box said no to this one
        }
        if all.get(next) != Some(&letter) {
            return Err("other letters than the wrong value went into its box");
        }
        let Some(after) = run.after(i) else { return Err("the run broke while the wrong value was typed") };
        // A box that shows something else than what went in so far did not take the letter either. With the last letter it may print more.
        let shows = |f: &Frame| cells(f).map(|c| bare(&c.iter().filter_map(|b| table.picture(*b)).collect::<String>()));
        let so_far = bare(&all[..=next].iter().collect::<String>());
        let kept = next + 1 == all.len() || shows(after).is_some_and(|s| s.contains(&so_far));
        let took = (cells(after) != cells(&step.on) && kept) || !letter.is_alphanumeric();
        refused = (!took).then_some(next + 1);
        next += usize::from(took);
        end = i + 1;
    }
    match refused {
        Some(_) if run.last.is_none() => return Err("the run broke while the wrong value was typed"),
        Some(at) => return Ok(format!("its box did not take letter {at} of {}", all.len())),
        None if next == 0 => return Err("the wrong value was never typed into its box"),
        None if next < all.len() => return Err("only a part of the wrong value was typed"),
        None => {}
    }
    // All of it went in. Now somebody has to say no: the box itself, or the program after the whole ending of the map.
    let (Some(last), Some(key)) = (&run.last, run.steps.get(end)) else { return Err("the run broke before anybody could say no") };
    let line = |f: &Frame| f.cells.get(r * Rows::COLS..(r + 1) * Rows::COLS).map(|l| [&l[..c], &l[c + n..]].concat());
    let next = run.after(end).unwrap_or(last);
    if last.cursor.0 == r && (c..=c + n).contains(&last.cursor.1) && line(last) == line(&key.on) {
        return Ok("all of it was typed, and the program stayed in the box".into());
    }
    if line(next) == line(&key.on) && read_box(next, table, rule, 0).is_some_and(|v| bare(&v) != bare(value)) {
        return Ok("all of it was typed, and the box did not keep it".into());
    }
    let mut left = map.end_keys.iter().map(|k| &k.press).peekable();
    for step in &run.steps[end..] {
        let same = |k: &contract::Key| match (k, &step.press) {
            (contract::Key::Key(a), Press::Key(b)) => serde_json::to_value(a).is_ok_and(|a| a == b.as_str()),
            (contract::Key::Text(a), Press::Typed(b) | Press::Command(b)) => a.starts_with(*b) || a.starts_with('{'),
            _ => false,
        };
        left.next_if(|k| same(k));
    }
    match left.peek() {
        None => Ok("all of it was typed and every key that saves was pressed, and the program did not keep the record".into()),
        Some(_) => Err("the run stopped somewhere else, so nobody said no to the wrong value"),
    }
}

type Gone = (Fate, String);
/// The filled columns of one row: name, kind, value.
type Filled = Vec<(String, String, String)>;

/// What the run left in the files. Ok: no old row changed and the wrong value stands nowhere. Some: a new row stayed, and the columns that
/// it fills.
fn stayed(raw: &Raw, rule: &BoxRule, value: &str, letters: &text::Table) -> Result<Option<Vec<String>>, Gone> {
    let (old, new) = (tables(raw.before, letters.name()), tables(raw.after, letters.name()));
    if !old.iter().any(|t| t.file == raw.map.file) {
        return Err((Fate::CannotSay, "nobody could read the file before the run".into()));
    }
    // A file that should be a table, that the run changed, and that nobody can read before or after: it can hold anything.
    let table = |n: &str| n.to_ascii_uppercase().ends_with(".DBF") || given(raw.before).iter().any(|t| t.file == n);
    let known = |n: &str| old.iter().chain(&new).any(|t| t.file == n);
    if raw.before.keys().chain(raw.after.keys()).any(|n| table(n) && !known(n) && raw.before.get(n) != raw.after.get(n)) {
        return Err((Fate::CannotSay, "the run changed a table that nobody can read".into()));
    }
    let mut left: Option<Vec<String>> = None;
    for file in old.iter().chain(&new).map(|t| &t.file).collect::<std::collections::BTreeSet<_>>() {
        let find = |all: &[Table]| all.iter().find(|t| t.file == *file).cloned();
        let own = |column: &str| *file == raw.map.file && column == rule.column;
        let rows: Vec<Filled> = match (find(&old), find(&new)) {
            (Some(a), Some(b)) => differ(&a, &b)?,
            (Some(a), None) => torn(raw, &a, letters)?,
            (None, _) => {
                return Err((Fate::CannotSay, "the run made a file that was not there before, or nobody could read it before".into()));
            }
        };
        if !rows.is_empty() {
            left.get_or_insert_default();
        }
        for (column, kind, stored) in rows.into_iter().flatten() {
            if holds(own(&column), &kind, &stored, value) {
                return Err((Fate::Accepted, "the wrong value, or a part of it, stands in a row of the file".into()));
            }
            left.iter_mut().filter(|l| !l.contains(&column)).for_each(|l| l.push(column.clone()));
        }
    }
    // A file that is no table can keep it too, and nobody knows what it means there.
    let wrong: Vec<u8> = value.chars().filter_map(|c| letters.byte(c)).map(|b| b.to_ascii_uppercase()).collect();
    let times = |d: &[u8]| d.windows(wrong.len().max(1)).filter(|w| w.eq_ignore_ascii_case(&wrong)).count();
    let read = |n: &String| n == LAYOUTS || new.iter().any(|t| t.file == *n);
    // So short a value is everywhere. Then any change of such a file is enough.
    let kept = |(n, d): (&String, &Vec<u8>)| {
        let was = raw.before.get(n);
        !read(n) && if wrong.len() > 2 { times(d) > was.map_or(0, |b| times(b)) } else { was != Some(d) }
    };
    if raw.after.iter().any(kept) {
        return Err((Fate::CannotSay, "the wrong value can stand in another file, and nobody can read that one".into()));
    }
    Ok(left)
}

/// The layouts that a person gave.
fn given(files: &Files) -> Vec<BookTable> {
    files.get(LAYOUTS).and_then(|j| serde_json::from_slice(j).ok()).unwrap_or_default()
}

/// Does this column hold the wrong value? In its own column a part of it is enough.
fn holds(own: bool, kind: &str, stored: &str, wrong: &str) -> bool {
    let (s, w) = (bare(stored), bare(wrong));
    !s.is_empty() && (same_value(kind, stored, wrong).is_some() || (own && w.starts_with(&s)) || (w.chars().count() > 2 && s.contains(&w)))
}

/// Every new living row. An old row that is not the same any more ends it.
fn differ(old: &Table, new: &Table) -> Result<Vec<Filled>, Gone> {
    let filled = |r: &Row| {
        let value = |c: &contract::Column| r.values.get(&c.name).filter(|v| !v.trim().is_empty()).cloned();
        new.columns.iter().filter_map(|c| Some((c.name.clone(), c.kind.clone(), value(c)?))).collect()
    };
    let was = |r: &Row| old.live().find(|o| o.number == r.number);
    if old.live().any(|o| new.live().find(|r| r.number == o.number) != Some(o)) {
        return Err((Fate::Changed, "a row of the shop is not what it was before".into()));
    }
    Ok(new.live().filter(|r| was(r).is_none()).map(filled).collect())
}

/// A table that could be read before and cannot be read now. The unfinished rows that explain it, and never an empty list: every other reason
/// is no answer. So everything that is not one of these rows has to be as it was.
fn torn(raw: &Raw, old: &Table, letters: &text::Table) -> Result<Vec<Filled>, Gone> {
    let cannot = || (Fate::CannotSay, "nobody could read the file after that".to_owned());
    let given = given(raw.before);
    let (a, b) = raw.before.get(&old.file).zip(raw.after.get(&old.file)).ok_or_else(cannot)?;
    let two = |i: usize| a.get(i..i + 2).map(|x| usize::from(u16::from_le_bytes([x[0], x[1]])));
    let fixed = given.iter().find(|t| t.file == old.file).and_then(|t| t.layout.as_ref());
    let (head, width, mark) = match fixed {
        Some(l) => (l.header_bytes as usize, l.record_bytes as usize, 0),
        None => two(8).zip(two(10)).map(|(h, w)| (h, w, 1)).ok_or_else(cannot)?,
    };
    let (Some(was), Some(now)) = (a.get(..head), b.get(..head)) else { return Err(cannot()) };
    // Only the date and the number of rows may change in the head of a dBase file.
    let same = was.iter().zip(now).enumerate().all(|(i, (x, y))| x == y || (fixed.is_none() && (1..8).contains(&i)));
    if width == 0 || !same || b.len() < a.len() || !beside(raw, &old.file) {
        return Err(cannot());
    }
    let cut = (b.len() - head) / width * width;
    let (rows, rest) = (b[head..head + cut].chunks(width).collect::<Vec<_>>(), &b[head + cut..]);
    let whole = match fixed {
        Some(_) => rest.is_empty(),
        None => matches!(rest, [] | [26]) && now.get(4..8).is_some_and(|n| n == (rows.len() as u32).to_le_bytes()),
    };
    // With the old bytes in the place of the new ones it has to be readable, beside all other files as they are now. Then only the rows explain it.
    let mut others = raw.after.clone();
    others.insert(old.file.clone(), a.clone());
    let readable = tables(&others, letters.name()).iter().any(|t| t.file == old.file && t.live().eq(old.live()));
    if !whole || !readable {
        return Err(cannot());
    }
    let mut got = Vec::new();
    for (i, now) in rows.iter().enumerate() {
        if a[head..].chunks(width).nth(i) == Some(now) {
            continue;
        }
        if old.live().any(|r| r.number as usize == i + 1) {
            return Err((Fate::Changed, "a row of the shop is not what it was before".into()));
        }
        let mut at = mark;
        let mut row = Vec::new();
        for c in &old.columns {
            let raw = now.get(at..at + c.len as usize).unwrap_or_default();
            at += c.len as usize;
            if raw.iter().any(|x| !matches!(x, 0 | 32)) {
                row.push((
                    c.name.clone(),
                    "C".into(),
                    raw.iter().filter_map(|x| letters.picture(*x)).collect::<String>().trim().to_owned(),
                ));
            }
        }
        got.push(row);
    }
    if got.is_empty() { Err(cannot()) } else { Ok(got) }
}

/// Are all files that share the name of this table still there, like the one with its long texts?
fn beside(raw: &Raw, file: &str) -> bool {
    let stem = |n: &str| n.rsplit_once('.').map_or(n, |x| x.0).to_ascii_uppercase();
    raw.before.keys().filter(|n| stem(n) == stem(file)).all(|n| raw.after.contains_key(n))
}
