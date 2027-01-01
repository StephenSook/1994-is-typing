//! The memory that `step` does not have: the last look, the empty form, and the screen on which the last key was pressed.
use crate::page::{self, Memory};
use crate::plan::{Plan, is_clock};
use crate::walk::{self, DONE, PATIENCE, SAME, decide};
use crate::{Action, BEGIN};
use contract::{FormMap, Job, Phase, Step};
use screen::Screen;

/// Screen and cursor must stand still for this long before a key. Some programs throw away a key that comes too early.
pub const STILL_MS: u64 = 120;
/// After this long without a change, or without a rest, nobody waits any more.
const PATIENCE_MS: u64 = PATIENCE as u64 * STILL_MS;
/// One look counts for no more than this. A machine that slept between two looks did not see the screen stand still.
const LONGEST_LOOK_MS: u64 = 50;

/// Drives one job. Give it the newest screen every 10 to 50 ms, and only while no key waits in the old computer's ring.
pub struct Driver {
    plan: Plan,
    phase: Phase,
    end: Option<Action>,
    memory: Memory,
    /// The last two looks since the last key.
    looks: Vec<Screen>,
    /// The screen on which the last key was pressed. The same screen never gets a second key.
    pressed: Option<Screen>,
    /// The screen of the last decision.
    seen: Option<Screen>,
    /// Milliseconds that somebody really looked.
    clock: u64,
    last_ms: Option<u64>,
    still_since: u64,
    decided: u64,
}

impl Driver {
    /// `row_key` is the number of the new record when the machine picks it, like the customer number of S.C.C.V.
    /// The job never holds it. An answer in `Err` means that not one key was pressed.
    pub fn new(map: &FormMap, job: &Job, row_key: Option<&str>) -> Result<Self, Action> {
        Ok(Self {
            plan: Plan::new(map, job, row_key)?,
            phase: BEGIN,
            end: None,
            memory: Memory::default(),
            looks: Vec::with_capacity(2),
            pressed: None,
            seen: None,
            clock: 0,
            last_ms: None,
            still_since: 0,
            decided: 0,
        })
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// One look. `ms` is any clock that goes up. After `Reopen` the screens may come from another computer.
    pub fn see(&mut self, screen: &Screen, ms: u64) -> Action {
        if let Some(end) = &self.end {
            return end.clone();
        }
        self.clock += ms.saturating_sub(self.last_ms.replace(ms).unwrap_or(ms)).min(LONGEST_LOOK_MS);
        if walk::only_tells(&self.plan, self.phase) {
            return self.decide(screen);
        }
        self.looks.truncate(1);
        self.looks.insert(0, screen.clone());
        if !screen::still(&self.looks) {
            self.still_since = self.clock;
        }
        let too_long = self.clock - self.decided >= PATIENCE_MS;
        if self.clock - self.still_since < STILL_MS {
            return if too_long { self.over(Action::Unsure("the old screen never stood still".into())) } else { Action::Wait };
        }
        let the_same = self.pressed.as_ref().is_some_and(|before| !self.moved(before, screen));
        if the_same && !walk::shows_the_text(&self.plan, &self.memory, screen, self.phase) {
            return if too_long { self.nothing_happened(screen) } else { Action::Wait };
        }
        self.pressed = None;
        self.decide(screen)
    }

    fn decide(&mut self, screen: &Screen) -> Action {
        if let Some(read) = walk::read_right(&self.plan, &self.memory, screen, self.phase) {
            self.memory.good = Some((screen.clone(), read));
        }
        // On another screen the program went on, so the looks at the wrong one begin again. The looks at the step go on.
        if self.seen.replace(screen.clone()).is_some_and(|before| self.moved(&before, screen)) {
            self.phase.tries %= SAME;
        }
        let (action, then) = decide(&self.plan, &self.memory, screen, self.phase);
        // The form was accepted in this very look.
        if then.step == Step::Fill && self.memory.form.is_none() {
            (self.memory.form, self.memory.good) = (Some(screen.clone()), Some((screen.clone(), 0)));
        }
        self.phase = then;
        // The next look at the same screen counts only after another rest.
        (self.still_since, self.decided) = (self.clock, self.clock);
        match &action {
            Action::Key(_) => {
                self.pressed = Some(screen.clone());
                match (then.step, then.at) {
                    (Step::Start, 1) => self.memory.start = self.pressed.clone(),
                    (Step::Path, 1) => self.memory.menu = self.pressed.clone(),
                    _ => {}
                }
                self.looks.clear();
            }
            Action::Reopen => {
                (self.memory, self.pressed) = (Memory::default(), None);
                self.looks.clear();
            }
            Action::Wait | Action::StartChecking | Action::CheckFiles => {}
            _ => return self.over(action),
        }
        action
    }

    /// The last key changed nothing. It is never pressed again: the program can still take it.
    fn nothing_happened(&mut self, screen: &Screen) -> Action {
        let last = Phase { tries: PATIENCE, ..self.phase };
        match decide(&self.plan, &self.memory, screen, last).0 {
            // A screen that did not change proves nothing either.
            Action::Key(_) | Action::Wait | Action::ScreenVerified(_) => {
                self.over(Action::Unsure("the old program did not react to the last key".into()))
            }
            // These are steps and no ends. The program was at its menu already, so nothing had to change.
            Action::StartChecking | Action::CheckFiles | Action::Reopen => self.decide(screen),
            end => self.over(end),
        }
    }

    fn over(&mut self, end: Action) -> Action {
        self.phase = DONE;
        self.end = Some(end.clone());
        end
    }

    /// Something else than a clock changed. A list can move by its colour alone.
    fn moved(&self, before: &Screen, now: &Screen) -> bool {
        before.cursor() != now.cursor() || before.changed_cells(now).into_iter().any(|cell| !self.says_nothing(before, now, cell))
    }

    /// A masked cell without a box. The cash register masks whole lines, and its menus stand on the same lines. So while it is
    /// not in its form, only the digits of a clock say nothing there.
    fn says_nothing(&self, before: &Screen, now: &Screen, (r, c): (u8, u8)) -> bool {
        let map = &self.plan.map;
        let holds = |&(row, col, len): &(u8, u8, u8)| r == row && c >= col && c - col < len;
        if map.boxes.iter().any(|b| holds(&b.at)) {
            return false;
        }
        let in_the_form = || [before, now].into_iter().all(|s| page::has_title(map, s));
        let digit = |s: &Screen| s.letter_at(r, c).is_some_and(|l| l.is_ascii_digit() || " :/.-".contains(l));
        let ticks = || digit(before) && digit(now) && before.colour_at(r, c) == now.colour_at(r, c);
        map.masked_cells.iter().filter(|m| holds(m)).any(|&m| is_clock(m) || ticks() || in_the_form())
    }
}
