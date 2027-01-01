//! What stands on one screen, read with the map. Nothing here picks a key.
use crate::plan::{Plan, is_clock};
use crate::window::{self, Area, Cell};
use crate::words::{locate, mentions, squeezed};
use contract::{BoxSeen, FormMap, Key, KeyStep, QuestionLine, ReadBack, Rows, ScreenEvidence};
use screen::Screen;
use std::ops::Range;

type At = (u8, u8, u8);

fn inside((row, col, len): At, r: u8, c: u8) -> bool {
    r == row && c >= col && u16::from(c) < u16::from(col) + u16::from(len)
}

/// What one screen cannot tell. `step` has none of it.
#[derive(Default)]
pub(crate) struct Memory {
    /// The empty form as it stood when it opened.
    pub form: Option<Screen>,
    /// The last screen on which the form was right, and how many boxes were read right on it.
    pub good: Option<(Screen, usize)>,
    /// The screens on which the first start key and the first path key were pressed.
    pub start: Option<Screen>,
    pub menu: Option<Screen>,
}

pub(crate) struct Question {
    /// None when its words stand on the form all the time, like a title.
    pub area: Option<Area>,
    pub words: String,
    /// It stands in its own line or in a window, so all these words belong to it.
    pub framed: bool,
}

/// What is wrong with the form while it is filled.
pub(crate) enum Trouble {
    /// The old program wrote on the line where it also asks its questions.
    Says(u8),
    /// Words changed at a place where the map has none.
    Strange(u8),
    /// This box does not show what was asked.
    Box(usize),
    NoForm,
}

pub(crate) struct Page<'a> {
    pub plan: &'a Plan,
    now: &'a Screen,
    memory: &'a Memory,
    /// So many boxes were typed.
    typed: usize,
    /// The lines without what we typed, so that no typed word can pass for a question.
    lines: Vec<String>,
}

impl<'a> Page<'a> {
    pub fn new(plan: &'a Plan, memory: &'a Memory, now: &'a Screen, typed: usize) -> Self {
        let mut page = Self { plan, now, memory, typed, lines: Vec::new() };
        // Only a box that shows its own value is blanked. A window over the boxes stays readable.
        let ours: Vec<At> = (0..plan.asked.len()).filter(|&i| page.holds(i)).map(|i| plan.map.boxes[i].at).collect();
        let letter = |r, c| if ours.iter().any(|&at| inside(at, r, c)) { ' ' } else { now.letter_at(r, c).unwrap_or(' ') };
        page.lines = (0..now.rows().count() as u8).map(|r| (0..Rows::COLS as u8).map(|c| letter(r, c)).collect()).collect();
        page
    }

    pub fn lines(&self) -> impl Iterator<Item = &str> {
        self.lines.iter().map(String::as_str)
    }

    fn form(&self) -> Option<&Screen> {
        self.memory.form.as_ref()
    }

    fn cells(&self, (row, col, len): At) -> Vec<char> {
        (col..col + len).map(|c| self.now.letter_at(row, c).unwrap_or(' ')).collect()
    }

    /// The cells of a box without what fills the free part around the value: the cash register puts byte 0x16 there while a
    /// value goes in, and a window can leave a piece of its frame. Between two letters such a sign stays, because a name with
    /// a sign in it is not the name.
    fn cells_of_the_value(&self, (row, col, len): At) -> Range<u8> {
        let nothing = |c: &u8| {
            let frame = self.now.letter_at(row, *c).is_none_or(|l| l == ' ' || ('\u{2500}'..='\u{259f}').contains(&l));
            frame || is_fill(self.now, row, *c)
        };
        let from = (col..col + len).find(|c| !nothing(c)).unwrap_or(col + len);
        from..(from..col + len).rev().find(|c| !nothing(c)).map_or(from, |c| c + 1)
    }

    pub fn has_title(&self) -> bool {
        has_title(&self.plan.map, self.now)
    }

    /// The whole form as the map knows it, every fixed word. True only while the cursor stands in the first box:
    /// many programs write something else on the last line after that.
    pub fn is_the_form(&self) -> bool {
        let map = &self.plan.map;
        let holes: Vec<At> = map.boxes.iter().map(|b| b.at).chain(map.masked_cells.iter().copied()).collect();
        text::raw_hex(&self.now.print(&holes)) == map.screen_print
    }

    /// What a box shows, with its read-back rule taken off. None when the marks of its pattern are not in their places.
    pub fn shown(&self, i: usize) -> Option<String> {
        let b = &self.plan.map.boxes[i];
        let mut cells = self.cells(b.at);
        if b.read_back != ReadBack::Same {
            let value = self.cells_of_the_value(b.at);
            (b.at.1..).zip(&mut cells).filter(|(c, _)| !value.contains(c)).for_each(|(_, cell)| *cell = ' ');
        }
        let slot = |m: char| matches!(m, '9' | 'A' | 'X');
        let text: String = match &b.mask {
            Some(mask) if mask.chars().zip(&cells).any(|(m, c)| !slot(m) && m != *c) => return None,
            Some(mask) => mask.chars().zip(&cells).filter(|(m, _)| slot(*m)).map(|(_, c)| c).collect(),
            None => cells.into_iter().collect(),
        };
        if b.read_back == ReadBack::Same {
            return Some(text);
        }
        let text = text.trim();
        // An empty date still shows its strokes.
        if b.date.is_some() && !text.chars().any(char::is_alphanumeric) {
            return Some(String::new());
        }
        Some(b.number.as_ref().map_or_else(|| text.to_owned(), |n| without_groups(&n.decimal, text)))
    }

    pub fn holds(&self, i: usize) -> bool {
        self.shown(i).as_ref() == Some(&self.plan.asked[i])
    }

    /// Nothing stands in the box but the marks of its pattern, the strokes of a date or the zeros of a number.
    fn empty(&self, i: usize) -> bool {
        let b = &self.plan.map.boxes[i];
        let zero = b.number.is_some() || b.choices.iter().flatten().any(|c| c == "0");
        let mut marks = b.mask.iter().flat_map(|m| m.chars());
        // A piece of a frame can belong to a window over the form, so here it is not nothing.
        (b.at.1..).zip(self.cells(b.at)).all(|(col, c)| {
            let mark = marks.next() == Some(c);
            c == ' '
                || mark
                || is_fill(self.now, b.at.0, col)
                || (b.date.is_some() && !c.is_alphanumeric())
                || (zero && matches!(c, '0' | '.' | ','))
        })
    }

    /// The first box that is not empty when the form opens. The cash book proposes the next account number in its key box
    /// (CADBAN.PRG: `NCONTA := ban->nconta + 1`) while every other box is empty. We type over that one.
    pub fn first_taken(&self) -> Option<usize> {
        let proposed = |i: usize| {
            let whole = self.plan.map.boxes[i].number.as_ref().is_some_and(|n| n.places == 0);
            let shown = self.cells(self.plan.map.boxes[i].at).into_iter().collect::<String>();
            self.plan.opens_by == Some(i) && whole && shown.trim().chars().all(|c| c.is_ascii_digit())
        };
        (0..self.plan.asked.len()).find(|&i| !self.empty(i) && !proposed(i))
    }

    /// A box that shows something before the record's key was typed into box `key`. What the map itself types on the way is
    /// fine: in Alankar a client code opens the list in which the name is looked up.
    pub fn left_over(&self, key: usize) -> Option<usize> {
        let typed = |i: usize| {
            let shown = self.shown(i);
            self.plan.map.open_row.keys.iter().any(|s| matches!(&s.press, Key::Text(text) if shown.as_ref() == Some(text)))
        };
        (0..self.plan.asked.len()).find(|&i| i != key && !self.empty(i) && !typed(i))
    }

    pub fn first_wrong(&self) -> Option<usize> {
        (0..self.plan.asked.len()).find(|&i| !self.holds(i))
    }

    /// The box in which the cursor stands.
    pub fn cursor_box(&self) -> Option<usize> {
        let (r, c) = self.now.cursor()?;
        self.plan.map.boxes.iter().position(|b| inside(b.at, r, c))
    }

    /// Does the cursor belong to this box? Behind the last letter of a full box it can, when no other box begins there.
    pub fn cursor_in(&self, i: usize) -> bool {
        let (row, col, len) = self.plan.map.boxes[i].at;
        self.cursor_box().map_or(self.now.cursor() == Some((row, col + len)), |b| b == i)
    }

    /// Boxes from `i` on that show something nobody typed: any of them, and one with words, which no program fills by itself.
    pub fn shows_another(&self, i: usize) -> (bool, bool) {
        let full: Vec<usize> = (i..self.plan.asked.len()).filter(|&b| !self.empty(b)).collect();
        let words = |b: &usize| {
            let rule = &self.plan.map.boxes[*b];
            let plain = rule.number.is_none() && rule.date.is_none() && rule.mask.is_none() && rule.choices.is_none();
            plain && self.cells(rule.at).iter().any(|c| c.is_alphabetic())
        };
        (!full.is_empty(), full.iter().any(words))
    }

    /// The program's own date or number, which we pass and never fill.
    pub fn cursor_on_its_own_box(&self) -> bool {
        self.now.cursor().is_some_and(|(r, c)| self.plan.map.masked_cells.iter().any(|&m| is_clock(m) && inside(m, r, c)))
    }

    pub fn cursor_line(&self) -> Option<u8> {
        self.now.cursor().map(|c| c.0)
    }

    /// Cells whose letters differ from the empty form, without boxes, clocks and dates.
    fn changed(&self) -> Vec<(u8, u8)> {
        let Some(form) = self.form() else { return Vec::new() };
        let map = &self.plan.map;
        let mut cells = form.changed_cells(self.now);
        cells.retain(|&(r, c)| {
            form.letter_at(r, c) != self.now.letter_at(r, c)
                && !map.boxes.iter().any(|b| inside(b.at, r, c))
                && !map.masked_cells.iter().any(|&m| inside(m, r, c))
        });
        cells
    }

    /// Every cell, compared with the last screen on which the form was right. A box that was typed and not read yet is no
    /// part of a window, whatever it shows.
    fn since_good(&self) -> Option<Vec<Cell>> {
        let (good, read) = self.memory.good.as_ref()?;
        let map = &self.plan.map;
        let mut cells = vec![Cell::Same; self.now.rows().count() * Rows::COLS];
        for (r, c) in good.changed_cells(self.now) {
            let same = good.letter_at(r, c) == self.now.letter_at(r, c);
            if let Some(cell) = cells.get_mut(usize::from(r) * Rows::COLS + usize::from(c)) {
                *cell = if same { Cell::Colour } else { Cell::Letter };
            }
        }
        let mut set = |(row, col, len): At, what: Cell, only_same: bool| {
            let from = usize::from(row) * Rows::COLS + usize::from(col);
            let part = cells.get_mut(from..from + usize::from(len)).into_iter().flatten();
            part.filter(|c| !only_same || **c == Cell::Same).for_each(|c| *c = what);
        };
        map.masked_cells.iter().filter(|&&m| is_clock(m)).for_each(|&m| set(m, Cell::Masked, true));
        (*read..self.typed).for_each(|i| set(map.boxes[i].at, Cell::Same, false));
        Some(cells)
    }

    /// A question of the map. With a `line` every word must stand in its own place, apart from extra spaces.
    /// Without one its words may stand anywhere, and the window that brought them may cover a part of the form.
    pub fn find(&self, cue: &str, line: Option<&QuestionLine>) -> Option<Question> {
        if let Some(line) = line {
            let words: String = self.line_text(line);
            let there = !words.starts_with(' ') && squeezed(&words) == line.text;
            let (row, col) = (usize::from(line.row), usize::from(line.col));
            let area = Area { rows: row..row + 1, cols: col..col + usize::from(line.width) };
            return there.then(|| Question { area: Some(area), words: squeezed(&words), framed: true });
        }
        let (row, text, words) = self.lines.iter().enumerate().find_map(|(r, l)| {
            let text: Vec<char> = l.chars().collect();
            locate(&text, cue).map(|at| (r, text, at))
        })?;
        if self.on_the_form(cue, Some(row)) {
            return Some(Question { area: None, words: squeezed(&self.lines[row]), framed: false });
        }
        let in_a_box = |c: usize| self.plan.map.boxes.iter().any(|b| inside(b.at, row as u8, c as u8));
        let area = self.since_good().and_then(|cells| window::around(&cells, row, &words));
        let framed = area.is_some();
        let area = area.unwrap_or_else(|| window::line(&text, row, &words, in_a_box));
        // Without the lines of its frame.
        let word = |c: char| if ('\u{2500}'..='\u{259f}').contains(&c) { ' ' } else { c };
        let part = |l: &String| l.chars().map(word).skip(area.cols.start).take(area.cols.len()).collect::<String>();
        let words = self.lines.iter().skip(area.rows.start).take(area.rows.len()).map(part).collect::<Vec<_>>().join(" ");
        Some(Question { words: squeezed(&words), area: Some(area), framed })
    }

    /// Do these words stand on the form all the time, in this row or in any?
    fn on_the_form(&self, cue: &str, row: Option<usize>) -> bool {
        let title = &self.plan.map.expect_title;
        let here = |r: u8| row.is_none_or(|row| row == usize::from(r));
        let in_row = |r: u8| self.form().and_then(|f| f.row_text(r)).is_some_and(|l| mentions(&l, cue));
        (here(title.row) && mentions(&title.text, cue)) || (0..Rows::R50.count() as u8).any(|r| here(r) && in_row(r))
    }

    /// No question comes before the save key of this map: its words are a part of the form itself.
    pub fn saves_at_once(&self) -> bool {
        let first = self.plan.map.end_keys.first();
        first.is_some_and(|s| s.line.is_none() && s.wait_for.as_deref().is_some_and(|cue| self.on_the_form(cue, None)))
    }

    fn line_text(&self, line: &QuestionLine) -> String {
        let clock = |c| self.plan.map.masked_cells.iter().any(|&m| inside(m, line.row, c));
        (line.col..line.col + line.width).map(|c| if clock(c) { ' ' } else { self.now.letter_at(line.row, c).unwrap_or(' ') }).collect()
    }

    /// The lines on which this program asks, as far as the map knows them.
    fn question_lines(&self) -> impl Iterator<Item = &QuestionLine> {
        let map = &self.plan.map;
        let of = |s: &'a KeyStep| s.line.as_ref();
        map.after_save_answers.iter().filter_map(|a| a.line.as_ref()).chain(map.end_keys.iter().filter_map(of))
    }

    /// Is this still the form we know? The typed boxes must hold what was asked, and no word around the boxes may differ.
    /// An open question may cover its own area. The later boxes are not looked at: some programs fill them by themselves,
    /// and each one is read when its turn comes and once more before the save key.
    pub fn check(&self, question: Option<&Area>) -> Result<(), Trouble> {
        self.words_around(question)?;
        let wrong = (0..self.typed).find(|&i| !self.holds(i) && !question.is_some_and(|q| self.only_covered(i, q)));
        wrong.map_or(Ok(()), |i| Err(Trouble::Box(i)))
    }

    /// The box was read right before the window came, and everything that changed in it since then is the window's.
    fn only_covered(&self, i: usize, window: &Area) -> bool {
        let (row, col, len) = self.plan.map.boxes[i].at;
        let read = self.memory.good.as_ref().filter(|(_, read)| i < *read);
        read.is_some_and(|(good, _)| (col..col + len).all(|c| good.letter_at(row, c) == self.now.letter_at(row, c) || window.holds(row, c)))
    }

    fn words_around(&self, question: Option<&Area>) -> Result<(), Trouble> {
        let mut says = None;
        if self.form().is_none() {
            // Without the form from before, only the title and the line with the cursor can tell.
            let asked = |l: &&QuestionLine| question.is_none() && Some(l.row) == self.cursor_line();
            says = self.question_lines().find(asked).filter(|l| !self.line_text(l).trim().is_empty()).map(|l| l.row);
            if says.is_none() && !self.has_title() {
                return Err(Trouble::NoForm);
            }
        }
        let changed: Vec<_> = self.changed().into_iter().filter(|&(r, c)| !question.is_some_and(|q| q.holds(r, c))).collect();
        for row in changed.chunk_by(|a, b| a.0 == b.0) {
            let r = row[0].0;
            // The program may wipe its line after a question. New words on it are a message.
            let wiped =
                |l: &QuestionLine| row.iter().all(|&(r, c)| inside((l.row, l.col, l.width), r, c)) && self.line_text(l).trim().is_empty();
            if self.question_lines().any(|l| l.row == r && wiped(l)) {
                continue;
            }
            if !self.question_lines().any(|l| l.row == r) {
                return Err(Trouble::Strange(r));
            }
            says = Some(r);
        }
        says.map_or(Ok(()), |r| Err(Trouble::Says(r)))
    }

    /// The words of the program on that line, letter by letter, without the ones that always stand there. No cell of a box
    /// counts, whatever it shows.
    pub fn quote(&self, row: u8) -> String {
        let of = |screen: &Screen| -> Vec<char> {
            let boxed = |c: u8| self.plan.map.boxes.iter().any(|b| inside(b.at, row, c));
            (0..Rows::COLS as u8).map(|c| screen.letter_at(row, c).filter(|_| !boxed(c)).unwrap_or(' ')).collect()
        };
        let (line, old) = (of(self.now), self.form().map(of).unwrap_or_default());
        let mut from = line.iter().zip(&old).take_while(|(a, b)| a == b).count();
        while from > 0 && line[from - 1].is_alphanumeric() {
            from -= 1;
        }
        self.told(line[from..].iter().collect::<String>().trim())
    }

    /// Words of the program for a reason. A reason goes into logs and on a phone, so what a person typed becomes "...", also
    /// a part of it with five letters or more.
    pub fn told(&self, words: &str) -> String {
        let small = |s: &str| s.chars().map(|c| c.to_lowercase().next().unwrap_or(c)).collect::<Vec<char>>();
        let ours: Vec<Vec<char>> =
            (0..self.plan.asked.len()).flat_map(|i| [small(&self.plan.asked[i]), small(&self.plan.as_shown(i))]).collect();
        let (words, mut out, mut at): (Vec<char>, _, _) = (words.chars().collect(), String::new(), 0);
        let low = small(&words.iter().collect::<String>());
        while at < low.len() {
            // The blanks around a word are nobody's.
            let same = |v: &[char]| {
                let n = v.iter().zip(&low[at..]).take_while(|(a, b)| a == b).count();
                if low[at] == ' ' { 0 } else { v[..n].iter().rposition(|c| *c != ' ').map_or(0, |last| last + 1) }
            };
            let part = |v: &Vec<char>| (0..v.len()).map(|from| same(&v[from..])).max().filter(|&n| n >= 5 || n == v.len() && n > 2);
            let alone =
                |n: &usize| *n >= 5 || !low.get(at + n).is_some_and(|c| c.is_alphanumeric()) && (at == 0 || !low[at - 1].is_alphanumeric());
            match ours.iter().filter_map(part).filter(alone).max() {
                Some(n) => (out, at) = (out + "...", at + n),
                None => (out, at) = (out + &words[at].to_string(), at + 1),
            }
        }
        out
    }

    /// What the program says now and did not say on the empty form.
    pub fn news(&self) -> String {
        self.all_news().next().unwrap_or_default()
    }

    /// A new question, on whichever line it stands.
    pub fn asks(&self) -> Option<String> {
        // Without the form from before nobody knows which words are new, so a question anywhere beside the boxes counts.
        let rows = if self.form().is_some() { 0 } else { self.lines.len() };
        self.all_news().chain((0..rows).map(|r| self.quote(r as u8))).find(|q| q.contains('?'))
    }

    fn all_news(&self) -> impl Iterator<Item = String> + '_ {
        let line = self.question_lines().map(|l| l.row).next().filter(|_| self.form().is_none());
        self.changed().into_iter().map(|c| c.0).chain(line).map(|r| self.quote(r)).filter(|q| !q.is_empty())
    }

    /// The typed form is not there any more, not its title and not its values, and the program stands where it began.
    /// Any other screen can be its next form, or a message about the save.
    pub fn form_is_gone(&self) -> bool {
        let map = &self.plan.map;
        let menu = self.is_back_at(map.path_keys.first(), self.memory.menu.as_ref());
        !self.has_title() && self.first_wrong().is_some() && (menu || self.is_back_at(map.start_keys.first(), self.memory.start.as_ref()))
    }

    /// A menu is known by its words. When the form shows the same words, like the menu bar of S.C.C.V., they prove nothing,
    /// and the whole menu must look as it did at the start.
    fn is_back_at(&self, step: Option<&KeyStep>, before: Option<&Screen>) -> bool {
        let Some((cue, line)) = step.and_then(|s| Some((s.wait_for.as_deref()?, s.line.as_ref()))) else { return false };
        if self.form().is_none() {
            return self.find(cue, line).is_some();
        }
        self.find(cue, line).is_some() && (!self.on_the_form(cue, None) || before.is_some_and(|b| self.same_words(b)))
    }

    /// The same words and lines. Numbers, marks and clocks may differ: a menu can count its records.
    fn same_words(&self, before: &Screen) -> bool {
        let counts = |s: &Screen, r, c| s.letter_at(r, c).is_some_and(|l| l.is_alphabetic() || !l.is_ascii());
        let clock = |r, c| self.plan.map.masked_cells.iter().any(|&m| is_clock(m) && inside(m, r, c));
        let differs = |&(r, c): &(u8, u8)| before.letter_at(r, c) != self.now.letter_at(r, c) && !clock(r, c);
        !before.changed_cells(self.now).iter().filter(|cell| differs(cell)).any(|&(r, c)| counts(before, r, c) || counts(self.now, r, c))
    }

    pub fn evidence(&self) -> ScreenEvidence {
        let boxes = self.plan.map.boxes.iter().enumerate();
        ScreenEvidence {
            title: title(&self.plan.map, self.now),
            boxes: boxes
                .map(|(i, b)| BoxSeen {
                    key: b.key.clone(),
                    shown: self.shown(i).unwrap_or_default(),
                    bytes: self.bytes(b.at),
                    // No map says yet that a box hides what is typed. Such a box never compares as equal, so it cannot come here.
                    hidden: false,
                })
                .collect(),
            raw: (0..self.now.rows().count() as u8).filter_map(|r| self.now.row_text(r)).collect(),
        }
    }

    /// The screen's own bytes of a box with every mark, without the spaces and fill signs around them.
    fn bytes(&self, at: At) -> String {
        let row = at.0;
        let bytes: Vec<u8> = self.cells_of_the_value(at).filter_map(|c| self.now.byte_at(row, c)).collect();
        text::raw_hex(bytes.trim_ascii())
    }
}

/// The bytes below 32 are pictures on the screen and no letters.
fn is_fill(screen: &Screen, row: u8, col: u8) -> bool {
    screen.byte_at(row, col).is_some_and(|b| b < 32)
}

fn title(map: &FormMap, screen: &Screen) -> String {
    let t = &map.expect_title;
    (usize::from(t.col)..).zip(t.text.chars()).filter_map(|(c, _)| screen.letter_at(t.row, u8::try_from(c).ok()?)).collect()
}

pub(crate) fn has_title(map: &FormMap, screen: &Screen) -> bool {
    title(map, screen) == map.expect_title.text
}

/// 1.234,56 is 1234,56. A mark in any other place stays, so a shifted number still differs.
fn without_groups(decimal: &str, shown: &str) -> String {
    let group = if decimal == "," { '.' } else { ',' };
    let whole = shown.split(decimal).next().unwrap_or_default().trim_start_matches('-');
    let mut parts = whole.split(group);
    let first = parts.next().unwrap_or_default().len();
    let rest: Vec<&str> = parts.collect();
    let right = !rest.is_empty() && (1..=3).contains(&first) && rest.iter().all(|p| p.len() == 3);
    if right { shown.replace(group, "") } else { shown.to_owned() }
}

#[cfg(test)]
mod tests {
    use super::without_groups;

    #[test]
    fn groups_come_off_only_in_their_own_places() {
        for (decimal, shown, value) in [
            (",", "1.234,56", "1234,56"),
            (",", "12.345.678,90", "12345678,90"),
            (",", "987,65", "987,65"),
            (",", "-1.234,56", "-1234,56"),
            (",", "12.34,56", "12.34,56"),
            (".", "4.50", "4.50"),
            (".", "1,234.50", "1234.50"),
            (".", "23", "23"),
        ] {
            assert_eq!(without_groups(decimal, shown), value);
        }
    }
}
