//! Looks at the 80-column screen of an old program and picks the next key, for one job.
//!
//! It only tells what it saw. It has no word for "saved": the file decides that, and the machine publishes.
//!
//! The order: save key, [`Action::StartChecking`], the questions and keys that leave the form, [`Action::CheckFiles`],
//! [`Action::Reopen`], the keys to the record, [`Action::ScreenVerified`].

#![allow(dead_code)] // The steps that use these checks come next.
mod page;
mod plan;
mod words;

use contract::{Key, Phase, ScreenEvidence, Step};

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
