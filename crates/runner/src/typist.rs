//! Looks at the old screen, asks the driver for the next key and presses it. What a key is for, only the driver knows.

use crate::keyboard::{self, Frame, Memory, OldError};
use contract::{FormMap, Key, ScreenEvidence};
use driver::{Action, Driver};
use screen::ScreenError;
use std::time::{Duration, Instant};
use text::Table;

/// A program that takes no key for this long hangs.
const TAKES_KEYS: Duration = Duration::from_secs(8);
/// A whole entry takes about 10 seconds. After this long something goes round in circles.
const LONGEST: Duration = Duration::from_secs(180);
const LOOK: Duration = Duration::from_millis(15);

/// What the driver cannot do itself.
pub trait Steps {
    type Old: Memory;
    fn old(&mut self) -> &mut Self::Old;
    /// Every look at the old screen, for the pages that are open.
    fn shown(&mut self, frame: &Frame);
    /// Right after the save key.
    fn start_checking(&mut self) -> Result<(), Stopped>;
    /// The form is gone. Keep the files as they are now.
    fn freeze(&mut self) -> Result<(), Stopped>;
    /// Start the old program on a duplicate of the kept files.
    fn reopen(&mut self) -> Result<(), Stopped>;
}

/// Why the typing ended without a record on the screen. Nothing of it was published, so nothing is in the book of the shop.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Stopped {
    /// The old program said no, in its own words.
    Refused(String),
    Conflict(String),
    /// Another try ends the same way.
    NeedsPerson(String),
    /// The entry or the old program. Another try from the clean book can go well.
    Entry(String),
    /// Our side: the network, the disk, AWS.
    Ours(String),
    /// Another machine or runner has this shop now, or the entry is over. Nobody wants to hear more from this one.
    NotOurs,
}
impl From<OldError> for Stopped {
    fn from(e: OldError) -> Self {
        Self::Entry(e.to_string())
    }
}

struct Letters {
    screen: Table,
    input: Table,
}

pub fn drive(map: &FormMap, driver: &mut Driver, steps: &mut impl Steps) -> Result<ScreenEvidence, Stopped> {
    let table = |name: &str| Table::by_name(name).ok_or_else(|| Stopped::NeedsPerson("no such letter table".into()));
    let letters = Letters { screen: table(&map.text.screen.table)?, input: table(&map.text.input.table)? };
    let began = Instant::now();
    loop {
        if began.elapsed() > LONGEST {
            return Err(Stopped::Entry("the old program took too long".into()));
        }
        std::thread::sleep(LOOK);
        let frame = match keyboard::look(steps.old()) {
            Ok(frame) => frame,
            // A picture, or half a change of the mode. The driver gives up by itself when the text does not come.
            Err(OldError::Screen(ScreenError::UnknownMode { .. })) => continue,
            Err(e) => return Err(e.into()),
        };
        steps.shown(&frame);
        let screen = match frame.screen(&letters.screen) {
            Ok(screen) => screen,
            Err(e) => return Err(OldError::Screen(e).into()),
        };
        match driver.see(&screen, began.elapsed().as_millis() as u64) {
            Action::Wait => {}
            Action::Key(key) => press(steps.old(), &key, &letters.input)?,
            Action::StartChecking => steps.start_checking()?,
            Action::CheckFiles => steps.freeze()?,
            Action::Reopen => steps.reopen()?,
            Action::ScreenVerified(seen) => return Ok(seen),
            Action::Refuse(why) => return Err(Stopped::Refused(why)),
            Action::Conflict(why) => return Err(Stopped::Conflict(why)),
            Action::NeedsPerson(why) => return Err(Stopped::NeedsPerson(why)),
            Action::Unsure(why) => return Err(Stopped::Entry(why)),
        }
    }
}

/// One letter at a time, and the next one only when the program has taken the one before.
fn press(old: &mut impl Memory, key: &Key, table: &Table) -> Result<(), Stopped> {
    let codes = match key {
        Key::Key(name) => vec![keyboard::named(*name)],
        // All of them first: half a word is worse than none.
        Key::Text(text) => text.chars().map(|c| keyboard::letter(c, table)).collect::<Result<_, _>>()?,
    };
    for code in codes {
        keyboard::press(old, code)?;
        let began = Instant::now();
        while !keyboard::drained(old)? {
            if began.elapsed() > TAKES_KEYS {
                return Err(Stopped::Entry("the old program takes no keys".into()));
            }
            std::thread::sleep(Duration::from_millis(3));
        }
    }
    Ok(())
}
