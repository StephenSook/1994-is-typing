//! Types one job on a real old computer that only a camera can see.
//!
//! It is small on purpose and apart from the driver of the server. A camera sees no cursor and no file.
//! A last letter can close the form. Only the reopened record can show that value again.
//! So the whole way is fixed before the first key: one exact picture for each key, in one order. A screen that does not
//! fit its picture in every letter and every colour gets no key, and there is no other way to go on.
use crate::form::{Plan, Refused};
pub use crate::gate::{Cleared, QUIET};
use crate::gate::{Gate, Refusal, Settled};
pub use crate::pictures::{Moment, Picture};
use crate::pictures::{Page, Script};
use contract::{FormMap, Key, Mode, OldPcJob};
use screen::Screen;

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
    /// The old program itself says that it has no record with this number.
    NotThere,
    /// Something was not as expected after the save key, whatever it was.
    /// The record may already be there. Look for it before anybody types it again.
    MayAlreadyBeThere,
    /// The keyboard could not send the key that this session asked for.
    KeyNotSent,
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

pub struct Session {
    plan: Plan,
    script: Script,
    /// The step that is next. After the last one the record must be on the screen.
    at: usize,
    over: Option<End>,
    gate: Gate,
    looks: u32,
}

impl Session {
    /// The program is already running, so the map's own start keys are not used here.
    /// Every picture was recorded from the real program before. Without the whole set nothing starts.
    pub fn start(map: FormMap, job: OldPcJob, mode: Mode, walk: Walk, pictures: &[Picture]) -> Result<Self, Refused> {
        if mode != Mode::OldPc {
            return Err(Refused::NotForAnOldPc);
        }
        let plan = Plan::new(map, job)?;
        if walk.pass_after.iter().any(|k| !plan.boxes.iter().any(|b| b.key == *k)) {
            return Err(Refused::Map("a box to pass after is not in this form".into()));
        }
        let script = Script::new(&plan, &walk, pictures)?;
        Ok(Self { plan, script, at: 0, over: None, gate: Gate::default(), looks: 0 })
    }

    /// The table that the screens must have been read with.
    pub fn table(&self) -> &str {
        &self.plan.map.text.screen.table
    }

    /// Every key that can go out after the one that saves, in order, with its name in the map. There are no others.
    pub fn keys_after_save(&self) -> Vec<(String, Key)> {
        let later = self.script.steps.iter().skip_while(|s| !s.saves).skip(1);
        later.map(|s| (s.name.clone(), s.key.clone())).collect()
    }

    /// One look, one answer. Give every look, also the ones that were not clear.
    pub fn see(&mut self, look: Look) -> Action {
        if let Some(end) = &self.over {
            return end.clone().into();
        }
        self.looks += 1;
        let screen = match look {
            Look::Clear(screen) => screen,
            // A stand that moved in the middle of a word can hide what was typed.
            Look::Moved if self.at > 0 => return self.stop(Why::CameraMoved, None, None),
            Look::Moved | Look::NotSure | Look::Counting => {
                self.gate.forget();
                return match look {
                    _ if self.looks > PATIENCE => self.stop(Why::CannotRead, None, None),
                    Look::Counting => Action::Wait,
                    _ => Action::Unsure,
                };
            }
        };
        let Some(now) = self.gate.look(&self.plan, screen) else {
            return if self.looks > PATIENCE { self.stop(Why::UnknownScreen, None, None) } else { Action::Wait };
        };
        let Some(step) = self.script.steps.get(self.at) else { return self.read_back(now) };
        match self.gate.clear(&self.plan, now, step) {
            Ok(cleared) => {
                self.looks = 0;
                self.at += 1;
                Action::Press(cleared)
            }
            Err(Refusal::Danger(row)) => {
                let says = self.plan.lines(screen).get(row).map(|l| l.trim().to_owned());
                self.stop(Why::DangerKey, None, says)
            }
            Err(Refusal::Differs(cells)) => {
                let (why, field, says) = self.what_is_wrong(screen, &cells);
                // In these cases more looks cannot make it right again. After the save a message may still go away.
                let for_good = matches!(why, Why::FormAlreadyOpen | Why::UnknownQuestion | Why::WrongPlace | Why::ShowsSomethingElse);
                if self.looks > PATIENCE || (for_good && !self.save_pressed()) { self.stop(why, field, says) } else { Action::Wait }
            }
        }
    }

    /// The looks before this one do not count any more, because they come from another reader or another run of it.
    pub fn restart_count(&mut self) {
        self.gate.forget();
    }

    /// The last key did not go out, or not in full. The screen cannot always show that, so nothing more is typed.
    pub fn key_failed(&mut self) -> Action {
        match &self.over {
            Some(end) => end.clone().into(),
            None => self.stop(Why::KeyNotSent, None, None),
        }
    }

    /// A key that can save went out.
    fn save_pressed(&self) -> bool {
        self.script.steps[..self.at].iter().any(|s| s.saves)
    }

    /// The one end for everything that is not as it should be.
    fn stop(&mut self, why: Why, field: Option<String>, says: Option<String>) -> Action {
        let save_was_pressed = self.save_pressed();
        // Only the program's own answer about this number can say that the record is not there.
        let why = if save_was_pressed && why != Why::NotThere { Why::MayAlreadyBeThere } else { why };
        self.end(End::NeedsPerson(Stop { why, field, says, save_was_pressed }))
    }

    fn end(&mut self, end: End) -> Action {
        self.over = Some(end.clone());
        end.into()
    }

    /// The whole opened record, every letter and every colour of the screen.
    fn read_back(&mut self, now: Settled) -> Action {
        let fits = |page: &Page| page.differs(&self.plan, &now).is_empty();
        if fits(&self.script.shown) {
            let fields: Option<Vec<Shown>> = self
                .plan
                .boxes
                .iter()
                .filter(|b| b.holds(&now))
                .map(|b| Some(Shown { key: b.key.clone(), asked: b.asked.clone(), shown: b.shown(&now)? }))
                .collect();
            return match fields {
                Some(fields) if fields.len() == self.plan.boxes.len() => self.end(End::ReadBack(fields)),
                _ => self.stop(Why::MayAlreadyBeThere, None, None),
            };
        }
        if self.script.missing.as_ref().is_some_and(fits) {
            return self.stop(Why::NotThere, None, None);
        }
        if self.looks <= PATIENCE {
            return Action::Wait;
        }
        let cells = self.script.shown.differs(&self.plan, &now);
        let field = self.plan.boxes.iter().find(|b| !b.holds(&now)).map(|b| b.key.clone());
        let says = self.odd_line(&now, &cells);
        self.stop(Why::MayAlreadyBeThere, field, says)
    }

    /// The first line that is not as expected, without the boxes, because a person could have typed there.
    fn odd_line(&self, screen: &Screen, cells: &[(u8, u8)]) -> Option<String> {
        let &(row, _) = cells.iter().find(|&&(r, c)| !self.plan.is_box(r, c))?;
        let free = |col: u8| if self.plan.is_box(row, col) { ' ' } else { screen.letter_at(row, col).unwrap_or(' ') };
        let line: String = (0..contract::Rows::COLS as u8).map(free).collect();
        Some(line.trim().to_owned()).filter(|l| !l.is_empty() && self.plan.has_title(screen))
    }

    /// Words for the person. They never send a key.
    fn what_is_wrong(&self, screen: &Screen, cells: &[(u8, u8)]) -> (Why, Option<String>, Option<String>) {
        let (steps, boxes) = (&self.script.steps, &self.plan.boxes);
        let typed = steps[..self.at].iter().rev().find_map(|s| s.fills);
        let name = |i: usize| boxes.get(i).map(|b| b.key.clone());
        if self.at == 0 && self.plan.has_title(screen) {
            return (Why::FormAlreadyOpen, None, None);
        }
        if self.at > 0 && steps[self.at - 1].page.differs(&self.plan, screen).is_empty() {
            return (Why::NothingHappened, typed.and_then(name), None);
        }
        let lines = self.plan.lines(screen);
        let odd = |row: usize| cells.iter().any(|&(r, _)| usize::from(r) == row);
        if let Some((_, line)) = lines.iter().enumerate().find(|(i, l)| odd(*i) && (l.contains('?') || self.plan.is_known(l))) {
            return (Why::UnknownQuestion, None, Some(line.trim().to_owned()));
        }
        let says = self.odd_line(screen, cells);
        if !steps[self.at].form {
            return (Why::UnknownScreen, None, says);
        }
        if !self.plan.has_title(screen) {
            return (Why::NotTheForm, None, None);
        }
        let wrong = |i: &usize| cells.iter().any(|&(r, c)| boxes[*i].covers(r, c));
        match (typed, (0..boxes.len()).filter(|i| Some(*i) != typed).find(wrong)) {
            (None, Some(other)) => (Why::BoxNotEmpty, name(other), None),
            (None, None) => (Why::NotTheForm, None, says),
            (Some(own), Some(_)) => (Why::WrongPlace, name(own), None),
            (Some(own), None) if wrong(&own) => (Why::ShowsSomethingElse, name(own), None),
            (Some(own), None) => (Why::WrongPlace, name(own), says),
        }
    }
}
