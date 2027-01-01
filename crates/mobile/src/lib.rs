//! The part that both phone apps share. Swift and Kotlin see only what this file exports.
//!
//! Pictures and screens stay in memory. Nothing here writes a file, a log or a network message, and no error
//! carries a word that a person typed. Every call that takes something from outside answers with an error, never a crash.
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

pub mod driver;
pub mod form;
mod gate;
mod pictures;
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
/// Some ten pictures of 4,000 small numbers each.
const LONGEST_PICTURES: usize = 2 << 20;

#[derive(Debug, Clone, PartialEq, Eq, uniffi::Error)]
pub enum CoreError {
    /// The size, the row length and the number of bytes do not belong together.
    BadPicture,
    /// This picture was looked at before.
    OldPicture,
    /// The time of a key does not fit: no key was asked for, or the picture that asked for it is newer.
    KeyTime,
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
            Self::KeyTime => f.write_str("no key was sent at this time"),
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
    Clear {
        screen: Arc<OldScreen>,
    },
    /// It says where it comes from too, because a newer doubt cancels an older clear screen.
    NotSure {
        doubt: Doubt,
        cells: Vec<Place>,
        reader: u64,
        run: u64,
        taken: u64,
    },
}

/// A screen that was read the same way three times. Only the reader makes one.
#[derive(uniffi::Object)]
pub struct OldScreen {
    screen: screen::Screen,
    table: &'static str,
    /// The time of the oldest of the equal pictures, and of the newest.
    since: u64,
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
    /// The times of the last pictures, the newest last.
    times: [u64; eye::EQUAL as usize],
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
            Ok(Self {
                id: NEXT.fetch_add(1, Ordering::Relaxed),
                inside: Mutex::new(Watching { eye, run: 0, times: [0; eye::EQUAL as usize] }),
            })
        })
    }

    /// One new picture. `taken` is the time of the camera in any unit, and must grow.
    pub fn look(&self, picture: GreyPicture, taken: u64) -> Result<Seen, CoreError> {
        guard(|| {
            let photo = picture.checked()?;
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            let (table, run) = (inside.eye.table.name(), inside.run);
            let read = inside.eye.look(&photo, taken)?;
            inside.times.rotate_left(1);
            if let Some(last) = inside.times.last_mut() {
                *last = taken;
            }
            let (reader, since) = (self.id, inside.times[0]);
            Ok(match read {
                Ok(screen) => Seen::Clear { screen: Arc::new(OldScreen { screen, table, run, since, taken, reader }) },
                Err(doubt) => Seen::NotSure {
                    doubt: match doubt.reason {
                        eye::Reason::Waiting => Doubt::Counting,
                        eye::Reason::Moved => Doubt::Moved,
                        eye::Reason::Geometry => Doubt::NoScreen,
                        eye::Reason::Uncertain | eye::Reason::Font | eye::Reason::Palette => Doubt::Cells,
                    },
                    cells: doubt.cells.into_iter().map(|(row, col)| Place { row, col }).collect(),
                    reader,
                    run,
                    taken,
                },
            })
        })
    }

    /// Forget the pictures before, but keep the position of the camera. Call it after every key and after a break.
    /// The session does not take an older screen.
    pub fn start_again(&self) -> Result<(), CoreError> {
        self.next_run(Eye::forget)
    }

    /// Only the count starts again, after a break of a preview that types nothing. The camera may still move.
    pub fn count_again(&self) -> Result<(), CoreError> {
        self.next_run(Eye::recount)
    }
}

impl ScreenReader {
    fn next_run(&self, change: fn(&mut Eye)) -> Result<(), CoreError> {
        guard(|| {
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            change(&mut inside.eye);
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
    /// The old program itself says that it has no record with this number.
    NotThere,
    /// Something was not as expected after the save key, whatever it was.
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
    /// Send this. Then tell the session the time with `key_sent`, and call `start_again` on the reader.
    /// If it did not go out in full, call `key_failed` on the session.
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

/// Where one answer of the reader comes from, and when its pictures were taken.
#[derive(Clone, Copy)]
struct Mark {
    reader: u64,
    run: u64,
    since: u64,
    taken: u64,
}

impl From<&Seen> for Mark {
    fn from(seen: &Seen) -> Self {
        match seen {
            Seen::Clear { screen: s } => Self { reader: s.reader, run: s.run, since: s.since, taken: s.taken },
            Seen::NotSure { reader, run, taken, .. } => Self { reader: *reader, run: *run, since: *taken, taken: *taken },
        }
    }
}

enum LastKey {
    None,
    /// The session asked for a key. Nobody said yet that it went out.
    Asked,
    /// The caller said when it went out. Only pictures after that count.
    Sent(u64),
}

struct Typing {
    driver: driver::Session,
    /// The newest answer that counted. An older one changes nothing any more.
    last: Option<Mark>,
    key: LastKey,
    /// The run of the reader at the last key. Only a later one counts.
    key_run: Option<u64>,
}

/// One job on one old computer. It remembers where it is.
#[derive(uniffi::Object)]
pub struct Session {
    inside: Mutex<Typing>,
}

/// Read JSON from outside. The reasons of serde can quote a value, so only the place of the mistake is kept.
fn json<T: serde::de::DeserializeOwned>(text: &str, longest: usize) -> Result<T, String> {
    if text.len() > longest {
        return Err("it is too long".into());
    }
    serde_json::from_str(text).map_err(|e| format!("it cannot be read, line {} column {}", e.line(), e.column()))
}

#[uniffi::export]
impl Session {
    /// The map and the job are JSON of the contract.
    /// `pictures` are the exact screens of this program, recorded before: a list of `at`, `cells` and `colours`.
    /// The session holds every screen against them, so without the whole set it does not start.
    #[uniffi::constructor]
    pub fn start(map: &str, job: &str, mode: WriteMode, walk: WalkRules, pictures: &str) -> Result<Self, CoreError> {
        guard(|| {
            let mode = match mode {
                WriteMode::Cloud => Mode::Cloud,
                WriteMode::OldPc => Mode::OldPc,
                WriteMode::Practice => Mode::Practice,
            };
            let map: FormMap = json(map, LONGEST_TEXT).map_err(|why| CoreError::BadMap { why })?;
            let job: OldPcJob = json(job, LONGEST_TEXT).map_err(|why| CoreError::BadJob { why })?;
            let pictures: Vec<driver::Picture> =
                json(pictures, LONGEST_PICTURES).map_err(|why| CoreError::BadMap { why: format!("the pictures: {why}") })?;
            let walk = Walk { full_box_moves_on: walk.full_box_moves_on, pass_after: walk.pass_after };
            let driver = driver::Session::start(map, job, mode, walk, &pictures).map_err(|e| match e {
                form::Refused::NotForAnOldPc => CoreError::NotForAnOldPc,
                form::Refused::Map(why) => CoreError::BadMap { why },
                form::Refused::Job(why) => CoreError::BadJob { why },
                form::Refused::Letters(fields) => CoreError::LettersNotProven { fields },
            })?;
            Ok(Self { inside: Mutex::new(Typing { driver, last: None, key: LastKey::None, key_run: None }) })
        })
    }

    /// The keyboard did not send the last key, or only a part of it. This session is over and types nothing more.
    pub fn key_failed(&self) -> Result<Action, CoreError> {
        guard(|| action(self.inside.lock().map_err(|_| CoreError::Broken)?.driver.key_failed()))
    }

    /// The last key went out in full at this time, by the same clock as the pictures. Take the time after the keyboard
    /// said that the key is up again. Before this call no screen counts.
    pub fn key_sent(&self, at: u64) -> Result<(), CoreError> {
        guard(|| {
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            if !matches!(inside.key, LastKey::Asked) || inside.last.is_some_and(|last| at < last.taken) {
                return Err(CoreError::KeyTime);
            }
            inside.key = LastKey::Sent(at);
            Ok(())
        })
    }

    /// Give every answer of the reader, also the ones that are not sure, in the order of the pictures.
    /// `OldPicture` means that this one came too late. It changed nothing: go on with the next one.
    pub fn see(&self, seen: Seen) -> Result<Action, CoreError> {
        guard(|| {
            let mut inside = self.inside.lock().map_err(|_| CoreError::Broken)?;
            let inside = &mut *inside;
            let mark = Mark::from(&seen);
            if matches!(&seen, Seen::Clear { screen } if screen.table != inside.driver.table()) {
                return Err(CoreError::OtherTable);
            }
            if let Some(last) = inside.last {
                let other_reader = mark.reader != last.reader;
                // Another reader can have another position. In the middle of the job nobody can compare the two.
                if other_reader && inside.key_run.is_some() {
                    return action(inside.driver.see(Look::Moved));
                }
                if mark.taken <= last.taken || (!other_reader && mark.run < last.run) {
                    return Err(CoreError::OldPicture);
                }
                if other_reader || mark.run != last.run {
                    inside.driver.restart_count();
                }
            }
            inside.last = Some(mark);
            let too_early = match inside.key {
                LastKey::None => false,
                LastKey::Asked => true,
                LastKey::Sent(at) => mark.since <= at,
            };
            let answer = match &seen {
                // It can show the time before the key.
                _ if too_early || inside.key_run.is_some_and(|run| mark.run <= run) => inside.driver.see(Look::Counting),
                Seen::Clear { screen } => inside.driver.see(Look::Clear(&screen.screen)),
                Seen::NotSure { doubt: Doubt::Counting, .. } => inside.driver.see(Look::Counting),
                Seen::NotSure { doubt: Doubt::Moved, .. } => inside.driver.see(Look::Moved),
                Seen::NotSure { .. } => inside.driver.see(Look::NotSure),
            };
            if matches!(answer, driver::Action::Press(_)) {
                (inside.key, inside.key_run) = (LastKey::Asked, Some(mark.run));
            }
            action(answer)
        })
    }
}

/// The hash of a table as this core knows it. The app compares it with the shop's map.
#[uniffi::export]
pub fn table_hash(name: &str) -> Option<String> {
    guard(|| Ok(text::Table::by_name(name).map(|t| t.sha_hex()))).unwrap_or(None)
}

/// An app that uses this core must show these words before the camera starts. The reader sees a second screen in the
/// picture only when it is lit and stands apart, so the person has to keep it out.
#[uniffi::export]
pub fn setup_words() -> String {
    "Put the whole screen in the picture, with a dark edge on all sides. Only one screen may be in the picture. \
     Turn other screens and lamps away. Then do not move the phone."
        .into()
}

/// The helpers of the tests name this crate from outside.
#[cfg(test)]
extern crate self as oldscreen;

#[cfg(test)]
#[path = "../tests/random/mod.rs"]
mod random;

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
