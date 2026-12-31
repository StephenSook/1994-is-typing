//! Types one job on a real old computer that only a camera can see.
//!
//! It is small on purpose and apart from the driver of the server. A camera sees no cursor and no file.
//! So every text is read back before the next key, and the last word is what the screen shows, never Saved.
use crate::form::{Plan, Refused, is_danger};
use contract::{FormMap, Key, KeyStep, Mode, NamedKey, OldPcJob};
use screen::Screen;
use std::collections::VecDeque;

/// The words for the end of a job on an old computer.
pub const READ_BACK: &str = "Read back on the screen";
/// Equal looks in a row before a key. A question can come a moment after the letters.
pub const QUIET: u32 = 5;
/// Looks without progress before a person is asked.
pub const PATIENCE: u32 = 150;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Why {
    FormAlreadyOpen,
    NotTheForm,
    BoxNotEmpty,
    /// Letters showed up where nobody asked for them.
    WrongPlace,
    ShowsSomethingElse,
    UnknownQuestion,
    UnknownScreen,
    DangerKey,
    NothingHappened,
    CameraMoved,
    CannotRead,
    /// The program does not show the record again.
    NotThere,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stop {
    pub why: Why,
    /// The box it was about.
    pub field: Option<String>,
    /// The line of the old program, without anything a person typed.
    pub says: Option<String>,
    /// After the save key the record can be there, whatever went wrong later.
    pub save_was_pressed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shown {
    pub key: String,
    pub asked: String,
    pub shown: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// One key or one text. Then read the screen again, from the start.
    Press(Key),
    /// Look again. No key.
    Wait,
    /// The picture was not clear. Look again. No key.
    Unsure,
    /// Nothing more is typed. A person looks at the old screen.
    NeedsPerson(Stop),
    /// The end: the old program showed every value again.
    ReadBack { says: &'static str, fields: Vec<Shown> },
}

/// What the camera gave.
#[derive(Clone, Copy)]
pub enum Look<'a> {
    Clear(&'a Screen),
    /// The reader still wants more equal pictures.
    Counting,
    NotSure,
    Moved,
}

/// What a map cannot say yet, and a camera cannot see, because it sees no cursor.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Walk {
    /// A box that is full moves on without Enter.
    pub full_box_moves_on: bool,
    /// After these boxes the program stands in a box that is not ours, like its own date. Enter passes it.
    pub pass_after: Vec<String>,
}

impl Default for Walk {
    fn default() -> Self {
        Self { full_box_moves_on: true, pass_after: Vec::new() }
    }
}

#[derive(Debug, Clone)]
enum Phase {
    Path(usize),
    FormOpens,
    Fill(usize),
    Typed(usize),
    End(usize),
    AfterSave,
    Leave(usize),
    Open(usize),
    AskForRow,
    RowTyped,
    ReadBack,
    Over(Action),
}

enum Next {
    Wait(Why, Option<String>),
    Go(Phase),
    /// The keys, the phase after them, and whether each one must change the screen.
    Press(Vec<Key>, Phase, bool),
    Stop(Why, Option<String>, Option<String>),
}

pub struct Session {
    plan: Plan,
    walk: Walk,
    phase: Phase,
    /// More keys of the same step, and whether each must change the screen. Each one waits for its own quiet screen.
    queue: VecDeque<(Key, bool)>,
    /// The screen when the last key went out, if that key must change it.
    must_change: Option<Screen>,
    last: Option<Screen>,
    quiet: u32,
    looks: u32,
    /// The screen that was accepted before the last key.
    base: Option<Screen>,
    answered: bool,
    pressed: bool,
    save_pressed: bool,
    /// After the save, a screen was seen without the record.
    gone: bool,
}

const ENTER: Key = Key::Key(NamedKey::Enter);

impl Session {
    /// The program is already running, so the map's own start keys are not used here.
    pub fn start(map: FormMap, job: OldPcJob, mode: Mode, walk: Walk) -> Result<Self, Refused> {
        if mode != Mode::OldPc {
            return Err(Refused::NotForAnOldPc);
        }
        let plan = Plan::new(map, job)?;
        if walk.pass_after.iter().any(|k| !plan.boxes.iter().any(|b| b.key == *k)) {
            return Err(Refused::Map("a box to pass after is not in this form".into()));
        }
        Ok(Self {
            plan,
            walk,
            phase: Phase::Path(0),
            queue: VecDeque::new(),
            must_change: None,
            last: None,
            quiet: 0,
            looks: 0,
            base: None,
            answered: false,
            pressed: false,
            save_pressed: false,
            gone: false,
        })
    }

    /// The table that the screens must have been read with.
    pub fn table(&self) -> &str {
        &self.plan.map.text.screen.table
    }

    /// One look, one answer. Give every look, also the ones that were not clear.
    pub fn see(&mut self, look: Look) -> Action {
        if let Phase::Over(end) = &self.phase {
            return end.clone();
        }
        self.looks += 1;
        let screen = match look {
            Look::Clear(screen) => screen,
            // A stand that moved in the middle of a word can hide what was typed.
            Look::Moved if self.pressed => return self.stop(Why::CameraMoved, None, None),
            Look::Moved | Look::NotSure | Look::Counting => {
                self.quiet = 0;
                self.last = None;
                return match look {
                    _ if self.looks > PATIENCE => self.stop(Why::CannotRead, None, None),
                    Look::Counting => Action::Wait,
                    _ => Action::Unsure,
                };
            }
        };
        let same = self.last.as_ref().is_some_and(|old| self.changed(old, screen, true).is_empty());
        self.quiet = if same { self.quiet + 1 } else { 1 };
        self.last = Some(screen.clone());
        if self.quiet < QUIET {
            return self.wait(Why::UnknownScreen, None);
        }
        if self.must_change.as_ref().is_some_and(|old| self.changed(old, screen, true).is_empty()) {
            return self.wait(Why::NothingHappened, None);
        }
        self.must_change = None;
        if let Some((key, visible)) = self.queue.pop_front() {
            return self.press(key, screen, visible);
        }
        // Each turn moves one phase on, so this ends.
        for _ in 0..8 {
            match self.next(screen) {
                Next::Go(phase) => self.phase = phase,
                Next::Wait(why, field) => return self.wait(why, field),
                Next::Stop(why, field, says) => return self.stop(why, field, says),
                Next::Press(keys, phase, visible) => {
                    self.queue = keys.into_iter().map(|k| (k, visible)).collect();
                    let Some((first, _)) = self.queue.pop_front() else { return self.stop(Why::UnknownScreen, None, None) };
                    self.phase = phase;
                    return self.press(first, screen, visible);
                }
            }
            if let Phase::Over(end) = &self.phase {
                return end.clone();
            }
        }
        self.stop(Why::UnknownScreen, None, None)
    }

    fn wait(&mut self, why: Why, field: Option<String>) -> Action {
        if self.looks > PATIENCE { self.stop(why, field, None) } else { Action::Wait }
    }

    fn stop(&mut self, why: Why, field: Option<String>, says: Option<String>) -> Action {
        let end = Action::NeedsPerson(Stop { why, field, says, save_was_pressed: self.save_pressed });
        self.queue.clear();
        self.phase = Phase::Over(end.clone());
        end
    }

    fn press(&mut self, key: Key, screen: &Screen, visible: bool) -> Action {
        if is_danger(&self.plan.map, &self.plan.lines(screen), &key) {
            return self.stop(Why::DangerKey, None, None);
        }
        self.must_change = visible.then(|| screen.clone());
        (self.quiet, self.looks, self.last) = (0, 0, None);
        self.pressed = true;
        // Any key of the ending can be the one that saves.
        self.save_pressed |= matches!(self.phase, Phase::End(_) | Phase::AfterSave);
        Action::Press(key)
    }

    /// Cells that differ, without the clocks. A menu can move by its colour alone.
    fn changed(&self, old: &Screen, new: &Screen, colours: bool) -> Vec<(u8, u8)> {
        let mut cells = old.changed_cells(new);
        cells.retain(|&(r, c)| !self.plan.is_masked(r, c) && (colours || old.letter_at(r, c) != new.letter_at(r, c)));
        cells
    }

    /// The first line that changed outside every box, apart from the lines of a question we know.
    fn strange_line(&self, old: &Screen, new: &Screen) -> Option<(u8, String)> {
        let lines = self.plan.lines(new);
        self.changed(old, new, false)
            .into_iter()
            .filter(|&(r, c)| !self.plan.is_box(r, c))
            .find(|&(r, _)| !lines.get(usize::from(r)).is_some_and(|l| self.is_known(l)))
            .map(|(r, _)| (r, lines.get(usize::from(r)).map_or_else(String::new, |l| l.trim().to_owned())))
    }

    fn is_known(&self, line: &str) -> bool {
        let map = &self.plan.map;
        map.after_save_answers.iter().any(|a| line.contains(&a.when_shown))
            || map.end_keys.iter().filter_map(|s| s.wait_for.as_ref()).any(|w| line.contains(w))
    }

    /// The keys for a question of the map that is on the screen. The save question has its own step.
    fn answer(&self, lines: &[String]) -> Option<Vec<Key>> {
        let map = &self.plan.map;
        let ends = |words: &String| map.end_keys.iter().any(|s| s.wait_for.as_ref() == Some(words));
        map.after_save_answers
            .iter()
            .find(|a| !ends(&a.when_shown) && lines.iter().any(|l| l.contains(&a.when_shown)))
            .map(|a| a.press.clone())
    }

    fn unknown_question(&self, lines: &[String]) -> Option<String> {
        lines.iter().find(|l| l.contains('?') && !self.is_known(l)).map(|l| l.trim().to_owned())
    }

    fn step(&self, steps: &[KeyStep], i: usize, lines: &[String], phase: Phase) -> Next {
        let step = &steps[i];
        if step.wait_for.as_ref().is_some_and(|w| !lines.iter().any(|l| l.contains(w))) {
            return Next::Wait(Why::UnknownScreen, None);
        }
        Next::Press(vec![step.press.clone()], phase, true)
    }

    fn next(&mut self, screen: &Screen) -> Next {
        let lines = self.plan.lines(screen);
        let titled = self.plan.has_title(screen);
        if self.save_pressed && !(titled && self.plan.all_there(screen)) {
            self.gone = true;
        }
        match self.phase.clone() {
            Phase::Path(0) if titled => Next::Stop(Why::FormAlreadyOpen, None, None),
            Phase::Path(i) => {
                let steps = &self.plan.map.path_keys;
                let then = if i + 1 == steps.len() { Phase::FormOpens } else { Phase::Path(i + 1) };
                self.step(steps, i, &lines, then)
            }
            Phase::FormOpens => {
                if !self.plan.is_form(screen) {
                    return Next::Wait(Why::NotTheForm, None);
                }
                if let Some(b) = self.plan.boxes.iter().find(|b| !b.is_empty(screen)) {
                    return Next::Stop(Why::BoxNotEmpty, Some(b.key.clone()), None);
                }
                self.base = Some(screen.clone());
                Next::Go(Phase::Fill(0))
            }
            Phase::Fill(i) => self.fill(i, screen, &lines),
            Phase::Typed(i) => self.typed(i, screen, &lines),
            Phase::End(i) => self.end(i, screen, &lines),
            Phase::AfterSave => {
                if let Some(keys) = self.answer(&lines) {
                    return Next::Press(keys, Phase::AfterSave, true);
                }
                if let Some(line) = self.unknown_question(&lines) {
                    return Next::Stop(Why::UnknownQuestion, None, Some(line));
                }
                Next::Go(if self.plan.map.leave_keys.is_empty() { Phase::Open(0) } else { Phase::Leave(0) })
            }
            Phase::Leave(i) => {
                let steps = &self.plan.map.leave_keys;
                let then = if i + 1 == steps.len() { Phase::Open(0) } else { Phase::Leave(i + 1) };
                self.step(steps, i, &lines, then)
            }
            // A question can be late. While the old form stands there, its keys would go into the form.
            Phase::Open(0) if self.answer(&lines).is_some() => Next::Go(Phase::AfterSave),
            Phase::Open(0) if titled => Next::Wait(Why::UnknownScreen, None),
            Phase::Open(i) => {
                let steps = &self.plan.map.open_row.keys;
                let last = if self.plan.open_by.is_some() { Phase::AskForRow } else { Phase::ReadBack };
                self.step(steps, i, &lines, if i + 1 == steps.len() { last } else { Phase::Open(i + 1) })
            }
            Phase::AskForRow => {
                let Some(b) = self.plan.open_by.map(|i| &self.plan.boxes[i]) else { return Next::Go(Phase::ReadBack) };
                if !self.plan.is_form(screen) || !self.plan.boxes.iter().all(|b| b.is_empty(screen)) {
                    return Next::Wait(Why::NotTheForm, None);
                }
                let text = Key::Text(b.asked.clone());
                self.base = Some(screen.clone());
                Next::Press(vec![text], Phase::RowTyped, true)
            }
            Phase::RowTyped => {
                let Some(b) = self.plan.open_by.map(|i| &self.plan.boxes[i]) else { return Next::Go(Phase::ReadBack) };
                if !b.holds(screen) {
                    return Next::Wait(Why::ShowsSomethingElse, Some(b.key.clone()));
                }
                // A full number box can open the record at once.
                if b.is_full() && self.walk.full_box_moves_on {
                    Next::Go(Phase::ReadBack)
                } else {
                    Next::Press(vec![ENTER], Phase::ReadBack, true)
                }
            }
            Phase::ReadBack => self.read_back(screen, &lines, titled),
            Phase::Over(end) => Next::Go(Phase::Over(end)),
        }
    }

    /// The boxes before this one still show what was asked.
    fn moved_box(&self, before: usize, screen: &Screen) -> Option<String> {
        self.plan.boxes[..before].iter().find(|b| !b.holds(screen)).map(|b| b.key.clone())
    }

    fn fill(&mut self, i: usize, screen: &Screen, lines: &[String]) -> Next {
        if let Some(key) = self.moved_box(i, screen) {
            return Next::Stop(Why::WrongPlace, Some(key), None);
        }
        // Only an answered question may change the words around the boxes.
        if !self.answered
            && let Some((_, line)) = self.base.as_ref().and_then(|base| self.strange_line(base, screen))
        {
            return Next::Stop(Why::UnknownScreen, None, Some(line));
        }
        if let Some(line) = self.unknown_question(lines) {
            return Next::Stop(Why::UnknownQuestion, None, Some(line));
        }
        if let Some(keys) = self.answer(lines) {
            self.answered = true;
            return Next::Press(keys, Phase::Fill(i), true);
        }
        if !self.plan.has_title(screen) {
            return Next::Wait(Why::NotTheForm, None);
        }
        let Some(b) = self.plan.boxes.get(i) else { return Next::Go(Phase::End(0)) };
        if !b.is_empty(screen) {
            return Next::Stop(Why::BoxNotEmpty, Some(b.key.clone()), None);
        }
        let (value, key) = (b.asked.clone(), b.key.clone());
        self.answered = false;
        self.base = Some(screen.clone());
        if value.is_empty() {
            // The camera cannot see the cursor go on. The next text shows where it is.
            let passes = usize::from(self.walk.pass_after.contains(&key));
            return Next::Press(vec![ENTER; 1 + passes], Phase::Fill(i + 1), false);
        }
        Next::Press(vec![Key::Text(value)], Phase::Typed(i), true)
    }

    fn typed(&mut self, i: usize, screen: &Screen, lines: &[String]) -> Next {
        let Some(base) = &self.base else { return Next::Stop(Why::UnknownScreen, None, None) };
        let b = &self.plan.boxes[i];
        let elsewhere = self.changed(base, screen, false).into_iter().any(|(r, c)| self.plan.is_box(r, c) && !b.covers(r, c));
        let strange = self.strange_line(base, screen);
        if elsewhere || strange.is_some() {
            return Next::Stop(Why::WrongPlace, Some(b.key.clone()), strange.map(|s| s.1));
        }
        if !b.holds(screen) {
            return Next::Wait(Why::ShowsSomethingElse, Some(b.key.clone()));
        }
        let mut keys = Vec::new();
        let asks = lines.iter().any(|l| self.is_known(l));
        if !(asks || b.is_full() && self.walk.full_box_moves_on) {
            keys.push(ENTER);
        }
        if !asks && self.walk.pass_after.contains(&b.key) {
            keys.push(ENTER);
        }
        self.base = Some(screen.clone());
        let then = Phase::Fill(i + 1);
        if keys.is_empty() { Next::Go(then) } else { Next::Press(keys, then, false) }
    }

    fn end(&self, i: usize, screen: &Screen, lines: &[String]) -> Next {
        // The last look before the save: every box, on this very screen.
        if i == 0
            && let Some(key) = self.moved_box(self.plan.boxes.len(), screen)
        {
            return Next::Stop(Why::ShowsSomethingElse, Some(key), None);
        }
        let steps = &self.plan.map.end_keys;
        let last = i + 1 == steps.len();
        self.step(steps, i, lines, if last { Phase::AfterSave } else { Phase::End(i + 1) })
    }

    fn read_back(&self, screen: &Screen, lines: &[String], titled: bool) -> Next {
        if titled && self.gone && self.plan.all_there(screen) {
            let fields = self
                .plan
                .boxes
                .iter()
                .map(|b| Shown { key: b.key.clone(), asked: b.asked.clone(), shown: b.shown(screen).unwrap_or_default() })
                .collect();
            return Next::Go(Phase::Over(Action::ReadBack { says: READ_BACK, fields }));
        }
        // "New number! Shall I add it?" here means that the record is not in the book.
        if let Some(line) = lines.iter().find(|l| l.contains('?')) {
            return Next::Stop(Why::NotThere, None, Some(line.trim().to_owned()));
        }
        let field = self.plan.boxes.iter().find(|b| !b.holds(screen)).map(|b| b.key.clone());
        Next::Wait(Why::NotThere, field)
    }
}
