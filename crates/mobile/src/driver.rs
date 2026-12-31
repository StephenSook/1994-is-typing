//! Types one job on a real old computer that only a camera can see.
//!
//! It is small on purpose and apart from the driver of the server. A camera sees no cursor and no file.
//! So every text is read back before the next key, and the last word is what the screen shows, never Saved.
use crate::form::{Plan, Refused};
use crate::gate::{self, Gate, Known, Others, Refusal, Rules, Settled, Watch};
pub use crate::gate::{Cleared, QUIET};
use contract::{FormMap, Key, KeyStep, Mode, NamedKey, OldPcJob};
use screen::Screen;
use std::collections::{BTreeSet, VecDeque};

/// The words for the end of a job on an old computer.
pub const READ_BACK: &str = "Read back on the screen";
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

#[derive(Debug, PartialEq, Eq)]
pub enum Action {
    /// One key or one text. Then read the screen again, from the start.
    Press(Cleared),
    /// Look again. No key.
    Wait,
    /// The picture was not clear. Look again. No key.
    Unsure,
    /// Nothing more is typed. A person looks at the old screen.
    NeedsPerson(Stop),
    /// The end: the old program showed every value again.
    ReadBack { says: &'static str, fields: Vec<Shown> },
}

/// The end of a session. It holds no key, so it can be said again and again.
#[derive(Debug, Clone)]
enum End {
    NeedsPerson(Stop),
    ReadBack(Vec<Shown>),
}

impl From<End> for Action {
    fn from(end: End) -> Self {
        match end {
            End::NeedsPerson(stop) => Self::NeedsPerson(stop),
            End::ReadBack(fields) => Self::ReadBack { says: READ_BACK, fields },
        }
    }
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
    Over(End),
}

enum Next {
    Wait(Why, Option<String>),
    Go(Phase),
    /// The keys, the phase after them, whether each one must change the screen, and what must be true for it.
    Press(Vec<Key>, Phase, bool, Rules),
    Stop(Why, Option<String>, Option<String>),
}

pub struct Session {
    plan: Plan,
    walk: Walk,
    phase: Phase,
    gate: Gate,
    /// More keys of the same step. Each one passes the gate on its own quiet screen.
    queue: VecDeque<(Key, bool, Rules)>,
    looks: u32,
    /// The newest form that was accepted without a question on it.
    base: Option<Screen>,
    /// The lines of the questions that were answered since then.
    gone: BTreeSet<u8>,
    /// The screens on the way to the form. After the save the program comes back to them.
    path: Vec<Screen>,
    pressed: bool,
    save_pressed: bool,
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
            gate: Gate::default(),
            queue: VecDeque::new(),
            looks: 0,
            base: None,
            gone: BTreeSet::new(),
            path: Vec::new(),
            pressed: false,
            save_pressed: false,
        })
    }

    /// The table that the screens must have been read with.
    pub fn table(&self) -> &str {
        &self.plan.map.text.screen.table
    }

    /// One look, one answer. Give every look, also the ones that were not clear.
    pub fn see(&mut self, look: Look) -> Action {
        if let Phase::Over(end) = &self.phase {
            return end.clone().into();
        }
        self.looks += 1;
        let screen = match look {
            Look::Clear(screen) => screen,
            // A stand that moved in the middle of a word can hide what was typed.
            Look::Moved if self.pressed => return self.stop(Why::CameraMoved, None, None),
            Look::Moved | Look::NotSure | Look::Counting => {
                self.gate.forget();
                return match look {
                    _ if self.looks > PATIENCE => self.stop(Why::CannotRead, None, None),
                    Look::Counting => Action::Wait,
                    _ => Action::Unsure,
                };
            }
        };
        let now = match self.gate.look(&self.plan, screen) {
            Watch::Settled(now) => now,
            Watch::StillChanging => return self.wait(Why::UnknownScreen, None),
            Watch::NothingHappened => return self.wait(Why::NothingHappened, None),
        };
        if let Some((key, visible, rules)) = self.queue.pop_front() {
            return self.press(now, key, visible, &rules);
        }
        // Each turn moves one phase on, so this ends.
        for _ in 0..8 {
            match self.next(&now) {
                Next::Go(phase) => self.phase = phase,
                Next::Wait(why, field) => return self.wait(why, field),
                Next::Stop(why, field, says) => return self.stop(why, field, says),
                Next::Press(keys, phase, visible, rules) => {
                    // The later keys of a step know the screen from before the first one.
                    let later = Rules { known: Known::Form(screen.clone(), Others::Same), ..rules.clone() };
                    if matches!(self.phase, Phase::Path(_)) {
                        self.path.push(screen.clone());
                    }
                    self.queue = keys.into_iter().map(|k| (k, visible, later.clone())).collect();
                    let Some((first, ..)) = self.queue.pop_front() else { return self.stop(Why::UnknownScreen, None, None) };
                    self.phase = phase;
                    return self.press(now, first, visible, &rules);
                }
            }
            if let Phase::Over(end) = &self.phase {
                return end.clone().into();
            }
        }
        self.stop(Why::UnknownScreen, None, None)
    }

    fn wait(&mut self, why: Why, field: Option<String>) -> Action {
        if self.looks > PATIENCE { self.stop(why, field, None) } else { Action::Wait }
    }

    fn stop(&mut self, why: Why, field: Option<String>, says: Option<String>) -> Action {
        let end = End::NeedsPerson(Stop { why, field, says, save_was_pressed: self.save_pressed });
        self.queue.clear();
        self.phase = Phase::Over(end.clone());
        end.into()
    }

    fn press(&mut self, now: Settled, key: Key, visible: bool, rules: &Rules) -> Action {
        let lines = self.plan.lines(&now);
        match self.gate.clear(&self.plan, now, rules, key, visible) {
            Err(Refusal { why, field, says }) => self.stop(why, field, says),
            Ok(cleared) => {
                self.looks = 0;
                self.pressed = true;
                if let Some(own) = rules.own.as_ref().filter(|_| rules.question) {
                    self.gone.extend((0u8..).zip(&lines).filter(|(_, l)| l.contains(own)).map(|(row, _)| row));
                }
                // Any key of the ending can be the one that saves.
                self.save_pressed |= matches!(self.phase, Phase::End(_) | Phase::AfterSave);
                Action::Press(cleared)
            }
        }
    }

    /// The first line that changed outside every box, apart from the lines of a question we know.
    fn strange_line(&self, old: &Screen, new: &Screen) -> Option<(u8, String)> {
        let lines = self.plan.lines(new);
        self.plan
            .changed(old, new, false)
            .into_iter()
            .filter(|&(r, c)| !self.plan.is_box(r, c))
            .find(|&(r, _)| !lines.get(usize::from(r)).is_some_and(|l| self.plan.is_known(l)))
            .map(|(r, _)| (r, lines.get(usize::from(r)).map_or_else(String::new, |l| l.trim().to_owned())))
    }

    /// The keys for a question of the map that is on the screen, and its words. The save question has its own step.
    fn answer(&self, lines: &[String]) -> Option<(Vec<Key>, String)> {
        let map = &self.plan.map;
        let ends = |words: &String| map.end_keys.iter().any(|s| s.wait_for.as_ref() == Some(words));
        map.after_save_answers
            .iter()
            .find(|a| !ends(&a.when_shown) && lines.iter().any(|l| l.contains(&a.when_shown)))
            .map(|a| (a.press.clone(), a.when_shown.clone()))
    }

    /// The words of a step are there. A step without words is always due.
    fn due(step: &KeyStep, lines: &[String]) -> bool {
        step.wait_for.as_ref().is_none_or(|w| lines.iter().any(|l| l.contains(w)))
    }

    /// A step after the save. A map with no words for it was refused at the start.
    fn step_back(&self, step: &KeyStep, phase: Phase, screen: &Screen, lines: &[String]) -> Next {
        match &step.wait_for {
            Some(own) if Self::due(step, lines) => self.later(vec![step.press.clone()], own, own.contains('?'), phase, screen),
            _ => Next::Wait(Why::UnknownScreen, None),
        }
    }

    fn next(&mut self, screen: &Screen) -> Next {
        let lines = self.plan.lines(screen);
        let titled = self.plan.has_title(screen);
        match self.phase.clone() {
            Phase::Path(0) if titled => Next::Stop(Why::FormAlreadyOpen, None, None),
            Phase::Path(i) => {
                let steps = &self.plan.map.path_keys;
                let then = if i + 1 == steps.len() { Phase::FormOpens } else { Phase::Path(i + 1) };
                if !Self::due(&steps[i], &lines) {
                    return Next::Wait(Why::UnknownScreen, None);
                }
                // Words that are no question in the map do not make a question ours.
                let own = steps[i].wait_for.clone();
                let question = own.as_ref().is_some_and(|w| w.contains('?'));
                let rules = Rules { own, question, form: None, known: Known::FirstTime, gone: BTreeSet::new() };
                Next::Press(vec![steps[i].press.clone()], then, true, rules)
            }
            Phase::FormOpens => {
                if !self.plan.is_form(screen) {
                    return Next::Wait(Why::NotTheForm, None);
                }
                if let Some(b) = self.plan.boxes.iter().find(|b| !b.is_empty(screen)) {
                    return Next::Stop(Why::BoxNotEmpty, Some(b.key.clone()), None);
                }
                // The map has a print of this screen, so here every fixed word of it is known.
                self.accept(screen);
                Next::Go(Phase::Fill(0))
            }
            Phase::Fill(i) => self.fill(i, screen, &lines),
            Phase::Typed(i) => self.typed(i, screen, &lines),
            Phase::End(i) => self.end(i, &lines),
            Phase::AfterSave => {
                if let Some((keys, own)) = self.answer(&lines) {
                    return self.later(keys, &own, true, Phase::AfterSave, screen);
                }
                if let Some(line) = self.plan.unknown_question(&lines) {
                    return Next::Stop(Why::UnknownQuestion, None, Some(line));
                }
                Next::Go(if self.plan.map.leave_keys.is_empty() { Phase::Open(0) } else { Phase::Leave(0) })
            }
            // A question can be late. While the old form stands there, its keys would go into the form.
            Phase::Leave(0) | Phase::Open(0) if self.answer(&lines).is_some() => Next::Go(Phase::AfterSave),
            Phase::Leave(i) => {
                let steps = &self.plan.map.leave_keys;
                let then = if i + 1 == steps.len() { Phase::Open(0) } else { Phase::Leave(i + 1) };
                self.step_back(&steps[i], then, screen, &lines)
            }
            // The typed form must be gone, its title and its values. Else the read-back would only show what we typed.
            Phase::Open(0) if titled || self.plan.all_there(screen) => Next::Wait(Why::UnknownScreen, None),
            Phase::Open(i) => {
                let steps = &self.plan.map.open_row.keys;
                let last = if self.plan.open_by.is_some() { Phase::AskForRow } else { Phase::ReadBack };
                self.step_back(&steps[i], if i + 1 == steps.len() { last } else { Phase::Open(i + 1) }, screen, &lines)
            }
            Phase::AskForRow => {
                let Some(b) = self.plan.open_by.map(|i| &self.plan.boxes[i]) else { return Next::Go(Phase::ReadBack) };
                if !self.plan.is_form(screen) || !self.plan.boxes.iter().all(|b| b.is_empty(screen)) {
                    return Next::Wait(Why::NotTheForm, None);
                }
                let text = Key::Text(b.asked.clone());
                self.accept(screen);
                Next::Press(vec![text], Phase::RowTyped, true, self.on_form(0))
            }
            Phase::RowTyped => {
                let Some((i, b)) = self.plan.open_by.map(|i| (i, &self.plan.boxes[i])) else { return Next::Go(Phase::ReadBack) };
                if !b.holds(screen) {
                    return Next::Wait(Why::ShowsSomethingElse, Some(b.key.clone()));
                }
                // A full number box can open the record at once.
                if b.is_full() && self.walk.full_box_moves_on {
                    Next::Go(Phase::ReadBack)
                } else {
                    Next::Press(vec![ENTER], Phase::ReadBack, true, Rules { form: Some(i..i + 1), ..self.on_form(0) })
                }
            }
            Phase::ReadBack => self.read_back(screen, &lines, titled),
            Phase::Over(end) => Next::Go(Phase::Over(end)),
        }
    }

    /// The form became the known one, with nothing left over from a question.
    fn accept(&mut self, screen: &Screen) {
        self.base = Some(screen.clone());
        self.gone.clear();
    }

    /// What must be true before a key of the form: the title, the first boxes, and no new words around them.
    /// An answered question may have changed its own line, and the program may have drawn the patterns of the empty boxes.
    fn on_form(&self, boxes: usize) -> Rules {
        let others = if self.gone.is_empty() { Others::Same } else { Others::Empty };
        // No form seen yet: then nothing is known, and an empty list lets no key out.
        let known = self.base.clone().map_or(Known::Before(Vec::new()), |form| Known::Form(form, others));
        Rules { own: None, question: false, form: Some(0..boxes), known, gone: self.gone.clone() }
    }

    /// After the save the screen is the form that we filled, or one from the way in, or one that nobody has seen yet.
    /// A question gets its answer only on a screen of the first two kinds.
    fn after_save(&self, own: &str, question: bool, screen: &Screen) -> Known {
        let shows = |s: &Screen| self.plan.lines(s).iter().any(|l| l.contains(own));
        if let Some(form) = self.base.as_ref().filter(|form| self.plan.has_title(screen) && (question || shows(form))) {
            return Known::Form(form.clone(), Others::EmptyOrOurs);
        }
        let seen: Vec<_> = self.path.iter().filter(|s| question || shows(s)).cloned().collect();
        if seen.is_empty() && !question { Known::FirstTime } else { Known::Before(seen) }
    }

    /// A key after the save. The program can still say that it writes, so a strange line gets some time to go away.
    fn later(&self, keys: Vec<Key>, own: &str, question: bool, phase: Phase, screen: &Screen) -> Next {
        let known = self.after_save(own, question, screen);
        let rules = Rules { own: Some(own.to_owned()), question, form: None, known, gone: self.gone.clone() };
        match gate::check(&self.plan, screen, &rules) {
            Err(Refusal { why: Why::UnknownScreen, .. }) => Next::Wait(Why::UnknownScreen, None),
            _ => Next::Press(keys, phase, true, rules),
        }
    }

    fn fill(&mut self, i: usize, screen: &Screen, lines: &[String]) -> Next {
        // The gate would find these too. Here they are told before a box that is not empty.
        if let Some(row) = self.plan.danger_line(screen) {
            return Next::Stop(Why::DangerKey, None, lines.get(row).map(|l| l.trim().to_owned()));
        }
        if let Some(line) = self.plan.unknown_question(lines) {
            return Next::Stop(Why::UnknownQuestion, None, Some(line));
        }
        if let Some((keys, own)) = self.answer(lines) {
            let rules = Rules { own: Some(own), question: true, ..self.on_form(i) };
            return Next::Press(keys, Phase::Fill(i), true, rules);
        }
        if !self.plan.has_title(screen) {
            return Next::Wait(Why::NotTheForm, None);
        }
        let Some(b) = self.plan.boxes.get(i) else { return Next::Go(Phase::End(0)) };
        if !b.is_empty(screen) {
            return Next::Stop(Why::BoxNotEmpty, Some(b.key.clone()), None);
        }
        let (value, key) = (b.asked.clone(), b.key.clone());
        let rules = self.on_form(i);
        self.accept(screen);
        if value.is_empty() {
            // The camera cannot see the cursor go on. The next text shows where it is.
            let passes = usize::from(self.walk.pass_after.contains(&key));
            return Next::Press(vec![ENTER; 1 + passes], Phase::Fill(i + 1), false, rules);
        }
        Next::Press(vec![Key::Text(value)], Phase::Typed(i), true, rules)
    }

    fn typed(&mut self, i: usize, screen: &Screen, lines: &[String]) -> Next {
        let Some(base) = &self.base else { return Next::Stop(Why::UnknownScreen, None, None) };
        let b = &self.plan.boxes[i];
        let elsewhere = self.plan.changed(base, screen, false).into_iter().any(|(r, c)| self.plan.is_box(r, c) && !b.covers(r, c));
        let strange = self.strange_line(base, screen);
        if elsewhere || strange.is_some() {
            return Next::Stop(Why::WrongPlace, Some(b.key.clone()), strange.map(|s| s.1));
        }
        if !b.holds(screen) {
            return Next::Wait(Why::ShowsSomethingElse, Some(b.key.clone()));
        }
        let mut keys = Vec::new();
        let asks = lines.iter().any(|l| self.plan.is_known(l));
        if !(asks || b.is_full() && self.walk.full_box_moves_on) {
            keys.push(ENTER);
        }
        if !asks && self.walk.pass_after.contains(&b.key) {
            keys.push(ENTER);
        }
        let rules = self.on_form(i + 1);
        // With a question on it this is not the form that must come back after the answer. The box is checked by its value.
        if !asks {
            self.accept(screen);
        }
        let then = Phase::Fill(i + 1);
        if keys.is_empty() { Next::Go(then) } else { Next::Press(keys, then, false, rules) }
    }

    fn end(&self, i: usize, lines: &[String]) -> Next {
        let steps = &self.plan.map.end_keys;
        if !Self::due(&steps[i], lines) {
            return Next::Wait(Why::UnknownScreen, None);
        }
        let then = if i + 1 == steps.len() { Phase::AfterSave } else { Phase::End(i + 1) };
        // Every box, on this very screen. The words of this step may be new, and the words of the step before may be gone.
        let rules = Rules { own: steps[i].wait_for.clone(), question: true, ..self.on_form(self.plan.boxes.len()) };
        Next::Press(vec![steps[i].press.clone()], then, true, rules)
    }

    fn read_back(&self, screen: &Screen, lines: &[String], titled: bool) -> Next {
        if titled && self.plan.all_there(screen) {
            let fields = self
                .plan
                .boxes
                .iter()
                .map(|b| Shown { key: b.key.clone(), asked: b.asked.clone(), shown: b.shown(screen).unwrap_or_default() })
                .collect();
            return Next::Go(Phase::Over(End::ReadBack(fields)));
        }
        // "New number! Shall I add it?" here means that the record is not in the book.
        if let Some(line) = lines.iter().find(|l| l.contains('?')) {
            return Next::Stop(Why::NotThere, None, Some(line.trim().to_owned()));
        }
        let field = self.plan.boxes.iter().find(|b| !b.holds(screen)).map(|b| b.key.clone());
        Next::Wait(Why::NotThere, field)
    }
}
