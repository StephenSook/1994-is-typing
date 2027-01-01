//! The exact pictures of one program, recorded before, and the one list of steps that is made from them.
//!
//! A map tells words and places. That is too little for a camera that sees no cursor: a menu can show the same words
//! with another line chosen. So each key belongs to one whole picture, every letter and every colour of it.
use crate::driver::Walk;
use crate::form::{Plan, Refused, box_name, saves_on_last};
use crate::prompt::{self, Prompt};
use contract::{Key, KeyStep, NamedKey, QuestionLine, Rows};
use screen::Screen;
use serde::{Deserialize, Serialize};
use text::Table;

/// Cells that may change by themselves, like a clock. With more of them a picture would say too little.
const MOST_MASKED: usize = 200;
const ENTER: Key = Key::Key(NamedKey::Enter);

/// When the program shows a picture. The numbers count the steps of the map from 0.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub enum Moment {
    /// Before this key of `pathKeys`.
    Way(usize),
    /// The empty form, on the way in and again on the way back to the record.
    Opened,
    /// A question before the save, right after this box. `answer` counts in `afterSaveAnswers`.
    Asks { answer: usize, after: String },
    /// The form after that question, with the patterns of its empty boxes.
    Filling,
    /// Before this key of `endKeys`, with every value in its box.
    End(usize),
    /// A question after the save. They come in the order of the list.
    AfterSave { answer: usize },
    /// Before this key of `leaveKeys`.
    Leave(usize),
    /// Before this key of `openRow`. A key that types a box needs none: it goes into the empty form.
    Open(usize),
    /// The record, opened again.
    Shown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Picture {
    pub at: Moment,
    /// One byte for each cell, row by row, in the letter table of the map.
    pub cells: Vec<u8>,
    /// The colour byte of each cell.
    pub colours: Vec<u8>,
}

/// What a camera can tell of one cell: a space has no ink, and a full block has no paper.
fn visible(letter: char, attribute: u8) -> (char, u8) {
    match letter {
        c if c.is_whitespace() => (' ', attribute & 0xf0),
        '█' => ('█', attribute & 0x0f),
        c => (c, attribute),
    }
}

/// One whole expected screen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Page(Vec<(char, u8)>);

impl Page {
    /// Cells that are not as expected, without the ones that change by themselves.
    pub fn differs(&self, plan: &Plan, screen: &Screen) -> Vec<(u8, u8)> {
        let rows = screen.rows().count();
        if rows * Rows::COLS != self.0.len() {
            return vec![(0, 0)];
        }
        (0..rows as u8)
            .flat_map(|r| (0..Rows::COLS as u8).map(move |c| (r, c)))
            .zip(&self.0)
            .filter(|&((r, c), want)| !plan.is_masked(r, c) && seen(screen, r, c) != Some(*want))
            .map(|(at, _)| at)
            .collect()
    }

    fn same(&self, plan: &Plan, other: &Self) -> bool {
        let place = |i: usize| ((i / Rows::COLS) as u8, (i % Rows::COLS) as u8);
        self.0.len() == other.0.len()
            && self.0.iter().zip(&other.0).enumerate().all(|(i, (a, b))| a == b || plan.is_masked(place(i).0, place(i).1))
    }

    fn lines(&self) -> Vec<String> {
        self.0.chunks(Rows::COLS).map(|l| l.iter().map(|c| c.0).collect()).collect()
    }
}

fn seen(screen: &Screen, row: u8, col: u8) -> Option<(char, u8)> {
    let c = screen.colour_at(row, col)?;
    Some(visible(screen.letter_at(row, col)?, c.foreground | (c.background_if_bright() << 4)))
}

/// One key and the only screen on which it may go out.
pub(crate) struct Step {
    pub page: Page,
    pub key: Key,
    /// The box that this key types into.
    pub fills: Option<usize>,
    /// The form must be there.
    pub form: bool,
    /// From this key on the record can be in the file.
    pub saves: bool,
    /// For the list of the keys after the save.
    pub name: String,
}

/// The whole job. There are no branches: a program that does something else gets no key.
pub(crate) struct Script {
    pub steps: Vec<Step>,
    /// The record, opened again.
    pub shown: Page,
    /// The program itself says that the number is not in its book.
    pub missing: Option<Page>,
}

/// What stands in a box.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Holds {
    Nothing,
    /// Typed, and the cursor is still in it.
    Typed,
    /// The program took the value and moved on.
    Left,
}

struct Book<'a> {
    plan: &'a Plan,
    all: Vec<(Moment, Screen)>,
}

fn refuse<T>(why: impl Into<String>) -> Result<T, Refused> {
    Err(Refused::Map(why.into()))
}

impl Book<'_> {
    fn find(&self, at: &Moment) -> Result<&Screen, Refused> {
        match self.all.iter().find(|(m, _)| m == at) {
            Some((_, screen)) => Ok(screen),
            None => refuse(format!("{} has no exact picture for {at:?}", self.plan.map.program_id)),
        }
    }

    fn empty_boxes(&self) -> Result<&Screen, Refused> {
        self.find(&Moment::Filling).or_else(|_| self.find(&Moment::Opened))
    }

    /// The picture as it was recorded.
    fn whole(&self, screen: &Screen) -> Page {
        let rows = screen.rows().count() as u8;
        Page((0..rows).flat_map(|r| (0..Rows::COLS as u8).map(move |c| (r, c))).filter_map(|(r, c)| seen(screen, r, c)).collect())
    }

    /// The picture with our values in the boxes. The colours are the recorded ones.
    fn with(&self, screen: &Screen, holds: &[Holds], empty: &Screen) -> Result<Page, Refused> {
        let mut page = self.whole(screen);
        for (b, &h) in self.plan.boxes.iter().zip(holds) {
            let letters = if h == Holds::Nothing || b.asked.is_empty() { b.cells(empty) } else { b.drawn(h == Holds::Left) };
            let Some(letters) = letters else { return refuse("a box does not fit its picture") };
            for ((row, col), letter) in b.places().zip(letters) {
                let Some(c) = screen.colour_at(row, col) else { return refuse("a box does not fit its picture") };
                page.0[usize::from(row) * Rows::COLS + usize::from(col)] = visible(letter, c.foreground | (c.background_if_bright() << 4));
            }
        }
        Ok(page)
    }

    /// The recorded picture shows the words that the map names for this step.
    fn says(&self, screen: &Screen, words: Option<&String>, line: Option<&QuestionLine>) -> Result<(), Refused> {
        let lines = self.whole(screen).lines();
        let fine = match (line, words) {
            (Some(line), _) => {
                lines.get(usize::from(line.row)).is_some_and(|l| Prompt::fits(self.plan, line, line.row, l))
                    && words.is_none_or(|w| lines.iter().filter(|l| prompt::mentions(l, w)).count() == 1)
            }
            (None, Some(words)) => lines.iter().any(|l| prompt::mentions(l, words)),
            (None, None) => true,
        };
        if fine { Ok(()) } else { refuse(format!("the picture does not show '{}'", words.map_or("", String::as_str))) }
    }

    /// A screen without the form. What this phone typed may not stand there any more.
    fn away(&self, at: Moment, step: &KeyStep) -> Result<Page, Refused> {
        let screen = self.find(&at)?;
        if self.plan.has_title(screen) {
            return refuse(format!("the picture for {at:?} still shows the form"));
        }
        self.says(screen, step.wait_for.as_ref(), step.line.as_ref())?;
        Ok(self.whole(screen))
    }
}

impl Script {
    pub fn new(plan: &Plan, walk: &Walk, pictures: &[Picture]) -> Result<Self, Refused> {
        let map = &plan.map;
        let Some(table) = Table::by_name(&map.text.screen.table) else { return refuse("the letter table is not known") };
        if pictures.len() > 256 {
            return refuse("too many pictures");
        }
        if map.masked_cells.iter().map(|m| usize::from(m.2)).sum::<usize>() > MOST_MASKED {
            return refuse("too much of the screen may change by itself");
        }
        if plan.boxes.iter().any(|b| b.places().any(|(row, col)| plan.is_masked(row, col))) {
            return refuse("a box may change by itself, so nobody could read it back");
        }
        let mut all: Vec<(Moment, Screen)> = Vec::with_capacity(pictures.len());
        for p in pictures {
            let Some(rows) = [Rows::R25, Rows::R43, Rows::R50].into_iter().find(|r| r.count() * Rows::COLS == p.cells.len()) else {
                return refuse("a picture has a wrong size");
            };
            let Ok(screen) = Screen::from_parts(&p.cells, &p.colours, rows, (0, 0), &table) else {
                return refuse("a picture cannot be read");
            };
            if all.iter().any(|(m, s)| *m == p.at || s.rows() != rows) {
                return refuse(format!("two pictures for {:?}, or of two sizes", p.at));
            }
            all.push((p.at.clone(), screen));
        }
        let book = Book { plan, all };
        let opened = book.find(&Moment::Opened)?;
        if !plan.is_form(opened) {
            return refuse("the picture of the empty form is another one than the map's");
        }
        let empty = book.empty_boxes()?;
        let asks = questions(&book)?;
        let mut steps = Vec::new();
        for (i, step) in map.path_keys.iter().enumerate() {
            let page = book.away(Moment::Way(i), step)?;
            steps.push(Step { page, key: step.press.clone(), fills: None, form: false, saves: false, name: format!("pathKeys[{i}]") });
        }

        // The form, box by box.
        let automatic = saves_on_last(map);
        let mut holds = vec![Holds::Nothing; plan.boxes.len()];
        let mut form = opened;
        for (i, b) in plan.boxes.iter().enumerate() {
            let last = i + 1 == plan.boxes.len();
            let on_form = |key, fills, saves, holds: &[Holds]| -> Result<Step, Refused> {
                let name = format!("box {}", b.key);
                Ok(Step { page: book.with(form, holds, form)?, key, fills, form: true, saves, name })
            };
            let full = b.is_full() && walk.full_box_moves_on;
            if b.asked.is_empty() {
                steps.push(on_form(ENTER, None, last && automatic, &holds)?);
            } else {
                steps.push(on_form(Key::Text(b.asked.clone()), Some(i), last && automatic && full, &holds)?);
                if !full {
                    holds[i] = Holds::Typed;
                    steps.push(on_form(ENTER, None, last && automatic, &holds)?);
                }
            }
            holds[i] = Holds::Left;
            let asked = asks.iter().find(|(_, after)| *after == b.key);
            let passes = walk.pass_after.contains(&b.key) && !(last && automatic);
            if asked.is_some() && (passes || last) {
                return refuse("a question and a box to pass after the same box are not supported here");
            }
            if passes {
                steps.push(on_form(ENTER, None, false, &holds)?);
            }
            if let Some((answer, after)) = asked {
                let a = &map.after_save_answers[*answer];
                let screen = book.find(&Moment::Asks { answer: *answer, after: after.clone() })?;
                let page = book.with(screen, &holds, form)?;
                let name = format!("question '{}'", a.when_shown);
                steps.push(Step { page, key: one_key(&a.press)?, fills: None, form: true, saves: false, name });
                form = book.find(&Moment::Filling)?;
                if [screen, form].iter().any(|s| !plan.has_title(s)) {
                    return refuse("the form is gone during a question before the save");
                }
            }
        }
        if !automatic {
            for (i, step) in map.end_keys.iter().enumerate() {
                let screen = book.find(&Moment::End(i))?;
                book.says(screen, step.wait_for.as_ref(), step.line.as_ref())?;
                if !plan.has_title(screen) {
                    return refuse("the form is gone before the last key that saves");
                }
                let page = book.with(screen, &holds, empty)?;
                steps.push(Step { page, key: step.press.clone(), fills: None, form: true, saves: true, name: format!("endKeys[{i}]") });
            }
        }

        // From here on only these keys, in this order. None of them types into a new record.
        let mut later = |page, key, name| steps.push(Step { page, key, fills: None, form: false, saves: true, name });
        for (at, screen) in &book.all {
            let Moment::AfterSave { answer } = at else { continue };
            let a = &map.after_save_answers[*answer];
            later(book.with(screen, &holds, empty)?, one_key(&a.press)?, format!("question '{}'", a.when_shown));
        }
        for (i, step) in map.leave_keys.iter().enumerate() {
            later(book.away(Moment::Leave(i), step)?, step.press.clone(), format!("leaveKeys[{i}]"));
        }
        let mut found = vec![Holds::Nothing; plan.boxes.len()];
        let mut looked_up = None;
        let mut skip_enter = false;
        for (i, step) in map.open_row.keys.iter().enumerate() {
            let name = format!("openRow[{i}]");
            if let Some(b) = box_name(&step.press).and_then(|n| plan.boxes.iter().position(|b| b.key == n)) {
                later(book.with(opened, &found, opened)?, Key::Text(plan.boxes[b].asked.clone()), name);
                skip_enter = plan.boxes[b].is_full() && walk.full_box_moves_on;
                found[b] = if skip_enter { Holds::Left } else { Holds::Typed };
                looked_up = Some(b);
            } else if let Some(b) = looked_up.filter(|&b| step.press == ENTER && (skip_enter || found[b] == Holds::Typed)) {
                if !skip_enter {
                    later(book.with(opened, &found, opened)?, ENTER, name);
                }
                (found[b], skip_enter) = (Holds::Left, false);
            } else {
                later(book.away(Moment::Open(i), step)?, step.press.clone(), name);
            }
        }
        if let Some(i) = plan.open_by {
            let b = &plan.boxes[i];
            later(book.with(opened, &found, opened)?, Key::Text(b.asked.clone()), format!("box {}", b.key));
            if !(b.is_full() && walk.full_box_moves_on) {
                found[i] = Holds::Typed;
                later(book.with(opened, &found, opened)?, ENTER, format!("box {}", b.key));
            }
            found[i] = Holds::Left;
            looked_up = Some(i);
        }
        // A key that leaves the screen as it was cannot be checked. Inside the form that is a limit of the camera, which
        // sees no cursor: a wrong box shows with the next value, before the save.
        for pair in steps.windows(2) {
            if !(pair[0].form && pair[1].form) && pair[0].page.same(plan, &pair[1].page) {
                return refuse(format!("the picture after {} is the same as before", pair[0].name));
            }
        }
        let screen = book.find(&Moment::Shown)?;
        if !plan.has_title(screen) || plan.unknown_question(&book.whole(screen).lines()).is_some() {
            return refuse("the picture of the opened record is not the form");
        }
        let shown = book.with(screen, &holds, empty)?;
        if steps.last().is_none_or(|last| last.page.same(plan, &shown)) {
            return refuse("the opened record looks like the screen before it");
        }
        // Only the question that the program asks for a new number says that the record is missing.
        let missing = match looked_up.and_then(|b| asks.iter().find(|(_, after)| *after == plan.boxes[b].key)) {
            Some((answer, after)) => {
                Some(book.with(book.find(&Moment::Asks { answer: *answer, after: after.clone() })?, &found, opened)?)
            }
            None => None,
        };
        Ok(Self { steps, shown, missing })
    }
}

fn one_key(keys: &[Key]) -> Result<Key, Refused> {
    match keys {
        [key] => Ok(key.clone()),
        _ => refuse("an answer of more than one key has no picture in between"),
    }
}

/// Every answer of the map has one place, before the save or after it. The ones before it are returned.
fn questions(book: &Book) -> Result<Vec<(usize, String)>, Refused> {
    let map = &book.plan.map;
    let mut before: Vec<(usize, String)> = Vec::new();
    let mut after = Vec::new();
    for (at, screen) in &book.all {
        let answer = match at {
            Moment::Asks { answer, after: key } => {
                if !book.plan.boxes.iter().any(|b| b.key == *key) || before.iter().any(|(_, k)| k == key) {
                    return refuse("a question after a box that is not there, or two after one box");
                }
                before.push((*answer, key.clone()));
                *answer
            }
            Moment::AfterSave { answer } => {
                after.push(*answer);
                *answer
            }
            _ => continue,
        };
        let Some(a) = map.after_save_answers.get(answer) else { return refuse("a picture for an answer that the map does not have") };
        if !book.plan.has_title(screen) {
            return refuse("a question without its form is not supported here");
        }
        book.says(screen, Some(&a.when_shown), a.line.as_ref())?;
    }
    for (i, a) in map.after_save_answers.iter().enumerate() {
        if before.iter().filter(|(n, _)| *n == i).count() + after.iter().filter(|n| **n == i).count() != 1 {
            return refuse(format!("the question '{}' needs one place, before the save or after it", a.when_shown));
        }
    }
    // After the save no answer may be one that adds or agrees before it. It could do that again.
    let same = |a: &Key, b: &Key| match (a, b) {
        (Key::Text(a), Key::Text(b)) => a.to_lowercase() == b.to_lowercase(),
        (a, b) => a == b,
    };
    let agrees: Vec<&Key> =
        before.iter().flat_map(|(i, _)| &map.after_save_answers[*i].press).chain(map.end_keys.iter().map(|s| &s.press)).collect();
    // Enter opens a menu line too. There the whole screen without the form stands for it.
    let back = map.leave_keys.iter().chain(&map.open_row.keys).map(|s| &s.press).filter(|k| **k != ENTER);
    if after.iter().flat_map(|i| &map.after_save_answers[*i].press).chain(back).any(|k| agrees.iter().any(|a| same(a, k))) {
        return refuse("a step after the save is the same key as one that adds or saves");
    }
    Ok(before)
}
