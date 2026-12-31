//! The only way out for a key.
//!
//! `Cleared` can be made nowhere else, and the driver has no other word for a key. One is made from one `Settled` screen,
//! and that screen is used up by it. So every key, also the second one of a step, has its own look at the newest screen.
use crate::driver::Why;
use crate::form::Plan;
use contract::Key;
use screen::Screen;
use std::ops::{Deref, Range};

/// Equal looks in a row before a key. A question can come a moment after the letters.
pub const QUIET: u32 = 5;

/// A key that passed every check. It cannot be made or copied outside this file.
#[derive(Debug, PartialEq, Eq)]
pub struct Cleared(Key);

impl Cleared {
    pub fn key(&self) -> &Key {
        &self.0
    }
}

/// The newest whole screen, after it stood still. Good for one key.
pub(crate) struct Settled<'a>(&'a Screen);

impl Deref for Settled<'_> {
    type Target = Screen;
    fn deref(&self) -> &Screen {
        self.0
    }
}

pub(crate) enum Watch<'a> {
    Settled(Settled<'a>),
    StillChanging,
    /// The last key had to change something, and nothing changed.
    NothingHappened,
}

/// What must be true on the screen for one key.
#[derive(Clone, Default)]
pub(crate) struct Rules {
    /// The words of the map that this key belongs to. They must be there.
    pub own: Option<String>,
    /// These words are a question of the program.
    pub question: bool,
    /// The form is shown, and these boxes hold what was asked.
    pub form: Option<Range<usize>>,
    /// The screen we know. Only those boxes and the line of the own words may differ from it.
    pub known: Option<Screen>,
}

pub(crate) struct Refusal {
    pub why: Why,
    pub field: Option<String>,
    pub says: Option<String>,
}

#[derive(Default)]
pub(crate) struct Gate {
    last: Option<Screen>,
    quiet: u32,
    must_change: Option<Screen>,
}

impl Gate {
    pub fn look<'a>(&mut self, plan: &Plan, screen: &'a Screen) -> Watch<'a> {
        let same = self.last.as_ref().is_some_and(|old| plan.changed(old, screen, true).is_empty());
        self.quiet = if same { self.quiet + 1 } else { 1 };
        self.last = Some(screen.clone());
        if self.quiet < QUIET {
            return Watch::StillChanging;
        }
        if self.must_change.as_ref().is_some_and(|old| plan.changed(old, screen, true).is_empty()) {
            return Watch::NothingHappened;
        }
        self.must_change = None;
        Watch::Settled(Settled(screen))
    }

    /// A look that was not clear. The count starts again.
    pub fn forget(&mut self) {
        (self.quiet, self.last) = (0, None);
    }

    /// `visible`: the key must change the screen before the next one.
    pub fn clear(&mut self, plan: &Plan, now: Settled, rules: &Rules, key: Key, visible: bool) -> Result<Cleared, Refusal> {
        check(plan, &now, rules)?;
        self.must_change = visible.then(|| now.0.clone());
        self.forget();
        Ok(Cleared(key))
    }
}

fn check(plan: &Plan, now: &Screen, rules: &Rules) -> Result<(), Refusal> {
    let no = |why, field: Option<&str>, says: Option<&str>| {
        Err(Refusal { why, field: field.map(str::to_owned), says: says.map(|s| s.trim().to_owned()) })
    };
    // The danger words are searched on the whole screen, also in the boxes. A false match only stops.
    let lines = plan.lines(now);
    if let Some(row) = plan.danger_line(now) {
        return no(Why::DangerKey, None, lines.get(row).map(String::as_str));
    }
    let is_own = |line: &str| rules.own.as_ref().is_some_and(|own| line.contains(own));
    if rules.own.is_some() && !lines.iter().any(|l| is_own(l)) {
        return no(Why::UnknownScreen, None, None);
    }
    // One line, one question, and it is the one this key answers. Another question of the map is a stop too.
    let foreign = |l: &&String| {
        let asks = l.matches('?').count();
        if is_own(l) { asks > usize::from(rules.question) } else { asks > 0 || plan.is_known(l) }
    };
    if let Some(line) = lines.iter().find(foreign) {
        return no(Why::UnknownQuestion, None, Some(line));
    }
    // The same question twice is no screen we know.
    if rules.question
        && let Some(line) = lines.iter().filter(|l| is_own(l)).nth(1)
    {
        return no(Why::UnknownQuestion, None, Some(line));
    }
    let held = match &rules.form {
        Some(_) if !plan.has_title(now) => return no(Why::NotTheForm, None, None),
        Some(range) => plan.boxes.get(range.clone()).unwrap_or_default(),
        None => &[],
    };
    if let Some(b) = held.iter().find(|b| !b.holds(now)) {
        return no(Why::WrongPlace, Some(&b.key), None);
    }
    let Some(known) = &rules.known else { return Ok(()) };
    for (row, col) in plan.changed(known, now, false) {
        if held.iter().any(|b| b.covers(row, col)) {
            continue;
        }
        let line = lines.get(usize::from(row)).map_or("", String::as_str);
        if plan.is_box(row, col) {
            return no(Why::WrongPlace, None, None);
        }
        if !is_own(line) {
            return no(Why::UnknownScreen, None, Some(line));
        }
    }
    Ok(())
}
