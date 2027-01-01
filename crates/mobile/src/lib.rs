//! The part that both phone apps share. Swift and Kotlin see only what this file exports.
//!
//! Pictures and screens stay in memory. Nothing here writes a file, a log or a network message, and no error
//! carries a word that a person typed. Every call that takes something from outside answers with an error, never a crash.
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

pub mod driver;
pub mod form;
mod gate;
mod prompt;
pub mod reader;

use contract::{FormMap, Key, Mode, OldPcJob, Rows};
use driver::{Look, Walk};
use reader::{BadPicture, Eye};
use std::cell::Cell;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, Once};

uniffi::setup_scaffolding!("OldScreen");

const LONGEST_TEXT: usize = 256 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, uniffi::Error)]
pub enum CoreError {
    /// The size, the row length and the number of bytes do not belong together.
    BadPicture,
    /// This picture was looked at before.
    OldPicture,
    UnknownTable,
    /// The letters or the chart cannot be used with this table.
    BadLetters,
    BadColours,
    BadScreenSize,
    /// Only a job for an old computer is typed here.
    NotForAnOldPc,
    BadMap {
        why: String,
    },
    BadJob {
        why: String,
    },
    LettersNotProven {
        fields: Vec<String>,
    },
    /// The screen was read with another letter table.
    OtherTable,
    /// Something broke inside. Make a new reader or a new session.
    Broken,
}

impl std::fmt::Display for CoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::BadPicture => f.write_str("this picture has a wrong size"),
            Self::OldPicture => f.write_str("this picture was looked at before"),
            Self::UnknownTable => f.write_str("this letter table is not known, or its hash is different"),
            Self::BadLetters => f.write_str("these letters cannot be used with this table"),
            Self::BadColours => f.write_str("two colours are too close, or there are too many"),
            Self::BadScreenSize => f.write_str("an old screen has 25, 43 or 50 lines"),
            Self::NotForAnOldPc => f.write_str("this job is not for an old computer"),
            Self::BadMap { why } => write!(f, "the map cannot be used: {why}"),
            Self::BadJob { why } => write!(f, "the job cannot be typed: {why}"),
            Self::LettersNotProven { fields } => write!(f, "a letter is not proven for this program, in: {}", fields.join(", ")),
            Self::OtherTable => f.write_str("the screen was read with another letter table"),
            Self::Broken => f.write_str("something broke inside"),
        }
    }
}
impl std::error::Error for CoreError {}

thread_local! {
    static INSIDE: Cell<bool> = const { Cell::new(false) };
}

/// A panic becomes an error and stays silent, because its message could hold a part of a screen.
fn guard<T>(work: impl FnOnce() -> Result<T, CoreError>) -> Result<T, CoreError> {
    static HOOK: Once = Once::new();
    HOOK.call_once(|| {
        let before = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |info| {
            if !INSIDE.try_with(Cell::get).unwrap_or(false) {
                before(info);
            }
        }));
    });
    let outer = INSIDE.replace(true);
    let answer = catch_unwind(AssertUnwindSafe(work));
    INSIDE.set(outer);
    answer.unwrap_or(Err(CoreError::Broken))
}

/// Grey dots, one byte each, first row first. The phone turns the picture upright before.
#[derive(uniffi::Record)]
pub struct GreyPicture {
    pub bytes: Vec<u8>,
    pub width: u32,
    pub height: u32,
    /// Bytes from the start of one row to the start of the next.
    pub row_length: u32,
}

impl GreyPicture {
    fn checked(self) -> Result<contract::GrayImage, CoreError> {
        reader::picture(self.bytes, self.width, self.height, self.row_length).map_err(CoreError::from)
    }
}

impl From<BadPicture> for CoreError {
    fn from(bad: BadPicture) -> Self {
        match bad {
            BadPicture::Size => Self::BadPicture,
            BadPicture::Old => Self::OldPicture,
        }
    }
}

/// One colour pair of the old screen, and how bright the camera sees both, from 0 to 255.
#[derive(Clone, Copy, uniffi::Record)]
pub struct InkLevels {
    pub attribute: u8,
    pub foreground: u8,
    pub background: u8,
}

#[derive(uniffi::Enum)]
pub enum ShopLetters {
    /// Our own drawn letters, for an emulator with that font.
    Drawn { bytes: Vec<u8> },
    /// A picture of a known page on the shop's own screen: 80 bytes for each line, in one colour.
    Chart { photo: GreyPicture, bytes: Vec<u8>, ink: InkLevels },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Record)]
pub struct Place {
    pub row: u8,
    pub col: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum Doubt {
    /// Fewer than three equal pictures so far.
    Counting,
    /// No whole screen with a dark edge around it.
    NoScreen,
    Moved,
    /// Some cells are not sure. They are listed.
    Cells,
}

#[derive(uniffi::Enum)]
pub enum Seen {
    Clear { screen: Arc<OldScreen> },
    NotSure { doubt: Doubt, cells: Vec<Place> },
}

/// A screen that was read the same way three times. Only the reader makes one.
#[derive(uniffi::Object)]
pub struct OldScreen {
    screen: screen::Screen,
    table: &'static str,
    taken: u64,
    reader: u64,
    run: u64,
}

#[uniffi::export]
impl OldScreen {
    /// The lines, 80 letters each.
    pub fn lines(&self) -> Vec<String> {
        (0..self.screen.rows().count() as u8).filter_map(|row| self.screen.row_text(row)).collect()
    }
}

struct Watching {
    eye: Eye,
    run: u64,
}

/// Reads one old screen, and keeps what it saw before.
///
/// Until the first `start_again` the camera may move: the reader says `Moved` once and finds the screen again.
/// After that the position stays fixed. If the camera moves then, only a new reader can read again, and a session
/// that has sent a key does not take one: it stops with `CameraMoved`.
#[derive(uniffi::Object)]
pub struct ScreenReader {
    /// No two readers have the same number, because another reader can have another position of the camera.
    id: u64,
    inside: Mutex<Watching>,
}

#[uniffi::export]
impl ScreenReader {
    /// The table comes from the shop's own map, by name and hash.
    #[uniffi::constructor]
    pub fn new(table: &str, table_sha: &str, rows: u32, letters: ShopLetters, inks: Vec<InkLevels>) -> Result<Self, CoreError> {
        guard(|| {
            let table = reader::table(table, table_sha).ok_or(CoreError::UnknownTable)?;
            let rows = usize::try_from(rows).ok().and_then(Rows::from_count).ok_or(CoreError::BadScreenSize)?;
            let ink = |i: InkLevels| eye::Ink::new(i.attribute, i.foreground, i.background);
            let letters = match letters {
                ShopLetters::Drawn { bytes } => reader::Letters::Spleen(bytes),
                ShopLetters::Chart { photo, bytes, ink: one } => reader::Letters::Chart { photo: photo.checked()?, bytes, ink: ink(one) },
            };
            let inks: Vec<_> = inks.into_iter().map(ink).collect();
            let eye = Eye::new(table, rows, &letters, &inks).map_err(|why| match why {
                eye::Reason::Palette => CoreError::BadColours,
                eye::Reason::Geometry => CoreError::BadPicture,
                _ => CoreError::BadLetters,
            })?;
            static NEXT: AtomicU64 = AtomicU64::new(0);
            Ok(Self { id: NEXT.fetch_add(1, Ordering::Relaxed), inside: Mutex::new(Watching { eye, run: 0 }) })
        })
    }

    /// One new picture. `taken` is the time of the camera in any unit, and must grow.
    pub fn look(&self, picture: GreyPicture, taken: u64) -> Result<Seen, CoreError> {
        guard(|| {
            let photo = picture.checked()?;
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            let (table, run) = (inside.eye.table.name(), inside.run);
            Ok(match inside.eye.look(&photo, taken)? {
                Ok(screen) => Seen::Clear { screen: Arc::new(OldScreen { screen, table, run, taken, reader: self.id }) },
                Err(doubt) => Seen::NotSure {
                    doubt: match doubt.reason {
                        eye::Reason::Waiting => Doubt::Counting,
                        eye::Reason::Moved => Doubt::Moved,
                        eye::Reason::Geometry => Doubt::NoScreen,
                        eye::Reason::Uncertain | eye::Reason::Font | eye::Reason::Palette => Doubt::Cells,
                    },
                    cells: doubt.cells.into_iter().map(|(row, col)| Place { row, col }).collect(),
                },
            })
        })
    }

    /// Forget the pictures before, but keep the position of the camera. Call it after every key and after a break.
    /// The session does not take an older screen.
    pub fn start_again(&self) -> Result<(), CoreError> {
        guard(|| {
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            inside.eye.forget();
            inside.run = inside.run.checked_add(1).ok_or(CoreError::Broken)?;
            Ok(())
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, uniffi::Enum)]
pub enum Press {
    /// The name of a key, like in the contract: Enter, Esc, F10.
    Named {
        key: String,
    },
    Text {
        text: String,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum WhyStopped {
    FormAlreadyOpen,
    NotTheForm,
    BoxNotEmpty,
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
    /// The old program shows every value, but on a screen that we do not know.
    /// The record may already be there. Look for it before anybody types it again.
    MayAlreadyBeThere,
    /// The keyboard could not send a key, see `key_failed`.
    KeyNotSent,
}

#[derive(Debug, Clone, PartialEq, Eq, uniffi::Record)]
pub struct FieldShown {
    pub key: String,
    pub asked: String,
    pub shown: String,
}

/// There is no word for a file here, because a phone in front of an old computer cannot look into one.
#[derive(Debug, Clone, PartialEq, Eq, uniffi::Enum)]
pub enum Action {
    /// Send this, then call `start_again` on the reader. If it did not go out in full, call `key_failed` on the session.
    Send {
        press: Press,
    },
    Wait,
    /// The picture was not clear. No key.
    Unsure,
    /// The end. A person looks at the old screen.
    NeedsPerson {
        why: WhyStopped,
        field: Option<String>,
        says: Option<String>,
        save_was_pressed: bool,
    },
    /// The end. The words are "Read back on the screen", never Saved.
    ReadBack {
        says: String,
        fields: Vec<FieldShown>,
    },
}

/// Only a key that passed the gate comes here.
fn press(cleared: driver::Cleared) -> Result<Press, CoreError> {
    Ok(match cleared.key() {
        Key::Text(text) => Press::Text { text: text.clone() },
        Key::Key(key) => {
            let Ok(serde_json::Value::String(key)) = serde_json::to_value(key) else { return Err(CoreError::Broken) };
            Press::Named { key }
        }
    })
}

fn action(inner: driver::Action) -> Result<Action, CoreError> {
    use driver::{Action as A, Why as W};
    Ok(match inner {
        A::Press(cleared) => Action::Send { press: press(cleared)? },
        A::Wait => Action::Wait,
        A::Unsure => Action::Unsure,
        A::ReadBack { says, fields } => Action::ReadBack {
            says: says.to_owned(),
            fields: fields.into_iter().map(|f| FieldShown { key: f.key, asked: f.asked, shown: f.shown }).collect(),
        },
        A::NeedsPerson(stop) => Action::NeedsPerson {
            why: match stop.why {
                W::FormAlreadyOpen => WhyStopped::FormAlreadyOpen,
                W::NotTheForm => WhyStopped::NotTheForm,
                W::BoxNotEmpty => WhyStopped::BoxNotEmpty,
                W::WrongPlace => WhyStopped::WrongPlace,
                W::ShowsSomethingElse => WhyStopped::ShowsSomethingElse,
                W::UnknownQuestion => WhyStopped::UnknownQuestion,
                W::UnknownScreen => WhyStopped::UnknownScreen,
                W::DangerKey => WhyStopped::DangerKey,
                W::NothingHappened => WhyStopped::NothingHappened,
                W::CameraMoved => WhyStopped::CameraMoved,
                W::CannotRead => WhyStopped::CannotRead,
                W::NotThere => WhyStopped::NotThere,
                W::MayAlreadyBeThere => WhyStopped::MayAlreadyBeThere,
                W::KeyNotSent => WhyStopped::KeyNotSent,
            },
            field: stop.field,
            says: stop.says,
            save_was_pressed: stop.save_was_pressed,
        },
    })
}

/// Where the job is typed. This core has only one answer that works.
#[derive(Debug, Clone, Copy, PartialEq, Eq, uniffi::Enum)]
pub enum WriteMode {
    Cloud,
    OldPc,
    Practice,
}

/// What the map of a program cannot say yet. A camera sees no cursor.
#[derive(Debug, Clone, uniffi::Record)]
pub struct WalkRules {
    /// A full box moves on without Enter.
    pub full_box_moves_on: bool,
    /// After these boxes Enter passes a box that is not ours.
    pub pass_after: Vec<String>,
}

struct Typing {
    driver: driver::Session,
    /// The reader and its run at the last key. A screen of that run or an older one shows the time before the key.
    last_key: Option<(u64, u64)>,
    last_taken: Option<u64>,
}

/// One job on one old computer. It remembers where it is.
#[derive(uniffi::Object)]
pub struct Session {
    inside: Mutex<Typing>,
}

/// Read JSON from outside. The reasons of serde can quote a value, so only the place of the mistake is kept.
fn json<T: serde::de::DeserializeOwned>(text: &str) -> Result<T, String> {
    if text.len() > LONGEST_TEXT {
        return Err("it is too long".into());
    }
    serde_json::from_str(text).map_err(|e| format!("it cannot be read, line {} column {}", e.line(), e.column()))
}

#[uniffi::export]
impl Session {
    /// The map and the job are JSON of the contract.
    #[uniffi::constructor]
    pub fn start(map: &str, job: &str, mode: WriteMode, walk: WalkRules) -> Result<Self, CoreError> {
        guard(|| {
            let mode = match mode {
                WriteMode::Cloud => Mode::Cloud,
                WriteMode::OldPc => Mode::OldPc,
                WriteMode::Practice => Mode::Practice,
            };
            let map: FormMap = json(map).map_err(|why| CoreError::BadMap { why })?;
            let job: OldPcJob = json(job).map_err(|why| CoreError::BadJob { why })?;
            let walk = Walk { full_box_moves_on: walk.full_box_moves_on, pass_after: walk.pass_after };
            let driver = driver::Session::start(map, job, mode, walk).map_err(|e| match e {
                form::Refused::NotForAnOldPc => CoreError::NotForAnOldPc,
                form::Refused::Map(why) => CoreError::BadMap { why },
                form::Refused::Job(why) => CoreError::BadJob { why },
                form::Refused::Letters(fields) => CoreError::LettersNotProven { fields },
            })?;
            Ok(Self { inside: Mutex::new(Typing { driver, last_key: None, last_taken: None }) })
        })
    }

    /// The keyboard did not send the last key, or only a part of it. This session is over and types nothing more.
    pub fn key_failed(&self) -> Result<Action, CoreError> {
        guard(|| action(self.inside.lock().map_err(|_| CoreError::Broken)?.driver.key_failed()))
    }

    /// Give every answer of the reader, also the ones that are not sure.
    pub fn see(&self, seen: Seen) -> Result<Action, CoreError> {
        guard(|| {
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            let answer = match &seen {
                Seen::Clear { screen } if screen.table != inside.driver.table() => return Err(CoreError::OtherTable),
                Seen::Clear { screen } if inside.last_key.is_some_and(|(reader, _)| screen.reader != reader) => {
                    inside.driver.see(Look::Moved)
                }
                Seen::Clear { screen } => {
                    if inside.last_taken.is_some_and(|last| screen.taken <= last) {
                        return Err(CoreError::OldPicture);
                    }
                    inside.last_taken = Some(screen.taken);
                    if inside.last_key.is_some_and(|(_, run)| screen.run <= run) {
                        return action(inside.driver.see(Look::Counting));
                    }
                    let answer = inside.driver.see(Look::Clear(&screen.screen));
                    if matches!(answer, driver::Action::Press(_)) {
                        inside.last_key = Some((screen.reader, screen.run));
                    }
                    answer
                }
                Seen::NotSure { doubt: Doubt::Counting, .. } => inside.driver.see(Look::Counting),
                Seen::NotSure { doubt: Doubt::Moved, .. } => inside.driver.see(Look::Moved),
                Seen::NotSure { .. } => inside.driver.see(Look::NotSure),
            };
            action(answer)
        })
    }
}

/// The hash of a table as this core knows it. The app compares it with the shop's map.
#[uniffi::export]
pub fn table_hash(name: &str) -> Option<String> {
    guard(|| Ok(text::Table::by_name(name).map(|t| t.sha_hex()))).unwrap_or(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The phones build with the normal unwinding. A crash inside must come out as an error, also after the lock broke.
    #[test]
    #[allow(clippy::panic, clippy::unwrap_used)]
    fn a_crash_inside_is_an_error() {
        assert_eq!(guard::<()>(|| panic!("a word of a screen")), Err(CoreError::Broken));
        let hashes = text::Table::by_name("cp860").unwrap().sha_hex();
        let ink = InkLevels { attribute: 7, foreground: 200, background: 40 };
        let reader = ScreenReader::new("cp860", &hashes, 25, ShopLetters::Drawn { bytes: vec![65, 66] }, vec![ink]).unwrap();
        let broke = guard::<()>(|| {
            let _held = reader.inside.lock();
            panic!("in the middle")
        });
        assert_eq!((broke, reader.start_again()), (Err(CoreError::Broken), Err(CoreError::Broken)));
    }
}
