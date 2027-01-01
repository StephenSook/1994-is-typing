//! Looks at the 80-column screen of an old program and picks the next key, for one job.
//!
//! It only tells what it saw. It has no word for "saved": the file decides that, and the machine publishes.
//!
//! - [`Driver`] is what the machine uses. It remembers what one screen cannot tell: whether the screen stands still, how the
//!   empty form looked, and on which screen the last key was pressed.
//! - [`step`] is one decision without a memory, for a screen that stands still and came after the last key.
//!
//! The order: save key, [`Action::StartChecking`], the questions and keys that leave the form, [`Action::CheckFiles`],
//! [`Action::Reopen`], the keys to the record, [`Action::ScreenVerified`].

mod driver;
mod page;
mod plan;
mod walk;
mod window;
mod words;

pub use driver::{Driver, STILL_MS};

use contract::{FormMap, Job, Key, Phase, ScreenEvidence, Step};
use screen::Screen;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// One key, or one text letter by letter. Look again when the old program has taken all of it.
    Key(Key),
    /// No key. Look again.
    Wait,
    /// The save key was pressed. The job goes to `checking` before the form is left.
    StartChecking,
    /// The form is gone, so the record is in the file now or never. Freeze a copy and compare it.
    CheckFiles,
    /// Start the old program on a copy of the frozen files, or stay at its menu. The next look is that screen.
    Reopen,
    /// The end. The program found the record again and every box shows what was asked.
    ScreenVerified(ScreenEvidence),
    /// The end. The record is not the one the person saw. Only an edit can end so, and no map can edit yet.
    Conflict(String),
    /// The end, before any save. The old program, its letters or its boxes do not take this. The program's own words when it said some.
    Refuse(String),
    /// The end. The screen is not what it should be. Another try can go well.
    Unsure(String),
    /// The end. The map or the job does not fit this program, or the question is dangerous. Another try ends the same way.
    NeedsPerson(String),
}

/// Where every job begins.
pub const BEGIN: Phase = Phase { step: Step::Start, at: 0, tries: 0 };

/// One decision. Give back the phase of the answer with the next screen.
///
/// The screen must stand still, and it must not be the one that the last key was pressed on. [`Driver`] sees to both.
/// Without the form from before, new words around the boxes are not noticed here. The job must hold the record's key.
pub fn step(map: &FormMap, job: &Job, screen: &Screen, phase: Phase) -> (Action, Phase) {
    match plan::Plan::new(map, job, None) {
        Ok(plan) => walk::decide(&plan, &page::Memory::default(), screen, phase),
        Err(end) => (end, walk::DONE),
    }
}
