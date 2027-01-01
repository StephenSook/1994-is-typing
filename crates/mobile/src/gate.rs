//! The only way out for a key.
//!
//! `Cleared` can be made nowhere else, and the driver has no other word for a key. One is made from one `Settled` screen,
//! and that screen is used up by it. So every key has its own look at the newest screen, and it goes out only if that
//! screen is the one picture that belongs to it.
use crate::form::Plan;
use crate::pictures::Step;
use contract::Key;
use screen::Screen;
use std::ops::Deref;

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

pub(crate) enum Refusal {
    /// The number of the line that names a danger key.
    Danger(usize),
    /// Cells that are not as in the picture of this key.
    Differs(Vec<(u8, u8)>),
}

#[derive(Default)]
pub(crate) struct Gate {
    last: Option<Screen>,
    quiet: u32,
}

impl Gate {
    /// None while the screen still changes.
    pub fn look<'a>(&mut self, plan: &Plan, screen: &'a Screen) -> Option<Settled<'a>> {
        let same = self.last.as_ref().is_some_and(|old| plan.changed(old, screen).is_empty());
        self.quiet = if same { self.quiet + 1 } else { 1 };
        self.last = Some(screen.clone());
        (self.quiet >= QUIET).then_some(Settled(screen))
    }

    /// A look that was not clear, or one from another reader. The count starts again.
    pub fn forget(&mut self) {
        (self.quiet, self.last) = (0, None);
    }

    pub fn clear(&mut self, plan: &Plan, now: Settled, step: &Step) -> Result<Cleared, Refusal> {
        // The danger words are searched on the whole screen, also in the boxes. A false match only stops.
        if let Some(row) = plan.danger_line(&now) {
            return Err(Refusal::Danger(row));
        }
        let differs = step.page.differs(plan, &now);
        if !differs.is_empty() {
            return Err(Refusal::Differs(differs));
        }
        self.forget();
        Ok(Cleared(step.key.clone()))
    }
}
