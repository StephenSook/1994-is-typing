//! The only way out for a key.
//!
//! `Cleared` can be made nowhere else, and the driver has no other word for a key. One is made from one `Settled` screen,
//! and that screen is used up by it. So every key, also the second one of a step, has its own look at the newest screen.
use crate::driver::Why;
use crate::form::{Plan, Target};
use crate::prompt::{self, Prompt};
use contract::{Key, QuestionLine};
use screen::Screen;
use std::collections::BTreeMap;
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

/// What a box may show when it is not one of the boxes that must hold their value.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Others {
    /// The same as on the screen we know.
    Same,
    /// The program may draw its pattern or its 0 there. Nothing that somebody typed.
    Empty,
    /// After the save a box shows what we typed, or it is cleared.
    EmptyOrOurs,
}

/// The screen that the rest of this one is compared with. A key cannot be asked for without saying which one.
#[derive(Clone)]
pub(crate) enum Known {
    Form(Screen, Others),
    /// Screens on which this session pressed a key before. This one must be one of them.
    Before(Vec<Screen>),
    /// The program shows this screen for the first time and no map has a print of it. That is so on the way to the form
    /// and on a new screen of the way back to the record. No value is typed on such a screen, only a key of the map:
    /// the form has a print that is checked before the first value, and the way back ends at a record that must match.
    /// The words of the step must be there, and no question and no danger word may be.
    FirstTime,
}

/// What must be true on the screen for one key.
#[derive(Clone)]
pub(crate) struct Rules {
    /// The words of the map that this key belongs to. They must be there.
    pub own: Option<String>,
    /// Only this step can say which words may replace the help text.
    pub line: Option<QuestionLine>,
    /// The form is shown, and these boxes hold what was asked.
    pub form: Option<Range<usize>>,
    /// Only checked boxes and the verified prompt may differ from it.
    pub known: Known,
    /// Only the area where the question stood may be cleared after its answer.
    pub gone: BTreeMap<u8, Prompt>,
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
    pub fn clear(
        &mut self,
        plan: &Plan,
        now: Settled,
        rules: &Rules,
        key: Key,
        visible: bool,
    ) -> Result<(Cleared, Option<Prompt>), Refusal> {
        let answered = check(plan, &now, rules)?;
        self.must_change = visible.then(|| now.0.clone());
        self.forget();
        Ok((Cleared(key), answered))
    }
}

/// Everything that must be true for one key, on this one screen.
pub(crate) fn check(plan: &Plan, now: &Screen, rules: &Rules) -> Result<Option<Prompt>, Refusal> {
    let no = |why, field: Option<&str>, says: Option<&str>| {
        Err(Refusal { why, field: field.map(str::to_owned), says: says.map(|s| s.trim().to_owned()) })
    };
    // The danger words are searched on the whole screen, also in the boxes. A false match only stops.
    let lines = plan.lines(now);
    if let Some(row) = plan.danger_line(now) {
        return no(Why::DangerKey, None, lines.get(row).map(String::as_str));
    }
    let is_own = |line: &str| rules.own.as_ref().is_some_and(|own| prompt::mentions(line, own));
    if rules.own.is_some() && !lines.iter().any(|l| is_own(l)) {
        return no(Why::UnknownScreen, None, None);
    }
    // One line, one question, and it is the one this key answers. Another question of the map is a stop too.
    let foreign = |l: &&String| {
        let asks = l.matches('?').count();
        if is_own(l) { asks > usize::from(rules.line.is_some()) } else { asks > 0 || plan.is_known(l) }
    };
    if let Some(line) = lines.iter().find(foreign) {
        return no(Why::UnknownQuestion, None, Some(line));
    }
    let heading = rules.form.is_some() && rules.own.as_ref() == Some(&plan.map.expect_title.text);
    let prompt = if rules.line.is_some() || heading {
        let mut candidates = (0u8..).zip(&lines).filter(|(_, line)| is_own(line));
        let Some((row, line)) = candidates.next() else { return no(Why::UnknownScreen, None, None) };
        if candidates.next().is_some() {
            return no(Why::UnknownQuestion, None, Some(line));
        }
        if let Some(expected) = &rules.line {
            let Some(prompt) = Prompt::read(plan, expected, row, line) else {
                return no(Why::UnknownQuestion, None, Some(line));
            };
            // A heading grants no cells that may change. The whole form is checked below.
            (!heading).then_some(prompt)
        } else {
            None
        }
    } else {
        None
    };
    let held = match &rules.form {
        Some(_) if !plan.has_title(now) => return no(Why::NotTheForm, None, None),
        Some(range) => plan.boxes.get(range.clone()).unwrap_or_default(),
        None => &[],
    };
    if let Some(b) = held.iter().find(|b| !b.holds(now)) {
        return no(Why::WrongPlace, Some(&b.key), None);
    }
    let strange = |seen: &Screen, others: Option<Others>| strange(plan, (seen, now), rules, held, others, &lines, prompt.as_ref());
    match &rules.known {
        Known::FirstTime if rules.own.as_ref().is_none_or(|cue| cue.trim().is_empty()) => no(Why::UnknownScreen, None, None),
        Known::FirstTime => Ok(prompt),
        Known::Form(seen, others) => strange(seen, Some(*others)).map_or(Ok(prompt), Err),
        Known::Before(all) => {
            let mut first = None;
            for seen in all {
                match strange(seen, None) {
                    None => return Ok(prompt),
                    refusal => first = first.or(refusal),
                }
            }
            Err(first.unwrap_or(Refusal { why: Why::UnknownScreen, field: None, says: None }))
        }
    }
}

/// The first cell that may not differ from the screen we know. A menu has no boxes, so `others` is None there.
fn strange(
    plan: &Plan,
    (seen, now): (&Screen, &Screen),
    rules: &Rules,
    held: &[Target],
    others: Option<Others>,
    lines: &[String],
    prompt: Option<&Prompt>,
) -> Option<Refusal> {
    for (row, col) in plan.changed(seen, now, false) {
        let line = lines.get(usize::from(row)).map_or("", String::as_str);
        if let Some(others) = others {
            if held.iter().any(|b| b.covers(row, col)) {
                continue;
            }
            if let Some(b) = plan.boxes.iter().find(|b| b.covers(row, col)) {
                let fine = match others {
                    Others::Same => false,
                    Others::Empty => b.is_empty(now),
                    Others::EmptyOrOurs => b.is_empty(now) || b.holds(now),
                };
                if fine {
                    continue;
                }
                return Some(Refusal { why: Why::WrongPlace, field: None, says: None });
            }
        }
        let wiped = rules.gone.get(&row).is_some_and(|p| p.covers(row, col)) && now.letter_at(row, col) == Some(' ');
        if !wiped && !prompt.is_some_and(|p| p.covers(row, col)) {
            return Some(Refusal { why: Why::UnknownScreen, field: None, says: Some(line.trim().to_owned()) });
        }
    }
    None
}
