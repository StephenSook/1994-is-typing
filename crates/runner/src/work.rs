//! One shop, one line, one entry at a time. The order of a save:
//! type, save key, `start_checking`, leave the form, freeze, open a duplicate, store, check, `publish`.
//! Nothing is in the book of the shop before the last of these. So every other end throws the files away and begins at the head.

use crate::book::{self, BookError};
use crate::cloud::{Cloud, Fail, again};
use crate::draft::{self, Saved};
use crate::emulator::{Emulator, Starter, Web};
use crate::keyboard::{self, Frame};
use crate::live::Show;
use crate::typist::{Steps, Stopped, drive};
use check::Files;
use contract::{FormMap, Job, ProgramManifest, ReceiptDraft, ScreenEvidence};
use driver::{Action, Driver};
use jiff::{Timestamp, tz::TimeZone};
use serde::Deserialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

/// A lost answer is asked for again this long. The entry stays held, and the next machine goes on if this one never hears more.
const PATIENCE: Duration = Duration::from_secs(60);

impl From<Fail> for Stopped {
    fn from(e: Fail) -> Self {
        match e {
            e if e.not_ours() => Self::NotOurs,
            Fail::Said(status, word) => Self::Ours(format!("{word} {status}")),
            Fail::Silent => Self::Ours("no_answer".into()),
        }
    }
}
impl From<BookError> for Stopped {
    fn from(e: BookError) -> Self {
        match e {
            BookError::Disk(_) | BookError::Damaged(_) => Self::Ours(e.to_string()),
            BookError::OwnFile(_) | BookError::Strange => Self::Entry(e.to_string()),
        }
    }
}

/// `read_head`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Head {
    rev: u32,
    sha: String,
    object: String,
    program_id: String,
    manifest_version: u32,
    time_zone: String,
}

/// `claim_next`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Claim {
    job_id: String,
    attempt: u32,
    parent_rev: u32,
    parent_sha: String,
    request: Value,
    map: Option<Value>,
    take_over: Option<TakeOver>,
}
/// The last machine got as far as a good check. Nothing is typed again.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TakeOver {
    proof: Value,
    evidence: Value,
    machine_days: Value,
}

/// Where the files of this machine are, and how it starts an emulator.
#[derive(Debug, Clone)]
pub struct Place {
    /// One folder for each program: `manifest.json` and `files/`.
    pub programs: PathBuf,
    /// Only for the working copies. It is emptied before each start.
    pub work: PathBuf,
    pub starter: Starter,
}

/// The program and the book as they were when the emulator started.
struct Loaded {
    head: Head,
    manifest: ProgramManifest,
    fixed: Files,
    book: Files,
    /// The table that the screen is written in, for somebody who draws it.
    letters: String,
    old: Emulator,
}

pub struct Machine<C> {
    cloud: C,
    place: Place,
    show: Arc<Show>,
    reservation_id: String,
    /// Nothing was typed into it yet.
    clean: Option<Loaded>,
}

/// How a line ended.
#[derive(Debug, PartialEq, Eq)]
pub enum Line {
    Empty,
    /// Another machine or runner has this shop, or the shop is over.
    NotOurs,
}

impl<C: Cloud> Machine<C> {
    pub fn new(cloud: C, place: Place, show: Arc<Show>, reservation_id: String) -> Self {
        Self { cloud, place, show, reservation_id, clean: None }
    }

    /// Loads the book, starts the old program and says so. The database gives out no entry before that.
    pub fn ready(&mut self) -> Result<(), Stopped> {
        loop {
            self.load()?;
            let Some(l) = &self.clean else { continue };
            let args = json!({ "reservation_id": self.reservation_id, "loaded_rev": l.head.rev, "loaded_sha": l.head.sha, "manifest_version": l.manifest.version });
            match again(PATIENCE, || self.cloud.ask("machine_ready", args.clone())) {
                // The head moved while we were loading.
                Err(Fail::Said(409, word)) if word == "wrong_book" => self.clean = None,
                Err(e) => return Err(e.into()),
                Ok(_) => return Ok(()),
            }
        }
    }

    /// One look at the program that waits at its menu, for the pages that are open.
    pub fn glance(&mut self) {
        if let Some(l) = &mut self.clean
            && let Ok(frame) = keyboard::look(&mut l.old.web)
        {
            self.show.screen(&frame, &l.letters);
        }
    }

    /// The program that runs is of no use any more, for example because its clock stood still.
    pub fn forget(&mut self) {
        self.clean = None;
    }

    /// Takes one entry after the other until nobody waits.
    pub fn line(&mut self) -> Line {
        loop {
            let claim = match again(PATIENCE, || self.cloud.ask("claim_next", json!({ "here": [] }))) {
                Ok(Value::Null) => break,
                Ok(claim) => claim,
                Err(e) if e.shop_gone() => return Line::NotOurs,
                // The sweep or the next bell finds what waits.
                Err(_) => break,
            };
            let Ok(claim) = serde_json::from_value::<Claim>(claim) else {
                eprintln!("claim: not read");
                break;
            };
            self.show.changed();
            if let Err(why) = self.entry(&claim) {
                self.end(&claim, &why);
            }
            self.show.changed();
            // The next one waits for this start, and a person sees the screen of a program that is ready.
            self.clean = None;
            if self.load() == Err(Stopped::NotOurs) {
                return Line::NotOurs;
            }
        }
        Line::Empty
    }

    /// The book of the head, and the old program freshly started on it.
    fn load(&mut self) -> Result<(), Stopped> {
        let head: Head = serde_json::from_value(again(PATIENCE, || self.cloud.ask("read_head", json!({})))?)
            .map_err(|_| Stopped::Ours("bad_head".into()))?;
        if self.clean.as_mut().is_some_and(|l| l.head.sha == head.sha && l.head.rev == head.rev && l.old.runs()) {
            return Ok(());
        }
        self.clean = None;
        let (manifest, fixed) = program(&self.place.programs, &head)?;
        let object = again(PATIENCE, || self.cloud.read(&head.object))?;
        let book = book::unpack_known(&object, &head.sha)?;
        let old = open(&self.place, &self.place.work.join("book"), &manifest, &fixed, &book, &head.time_zone)?;
        let letters = letters(&manifest);
        self.clean = Some(Loaded { head, manifest, fixed, book, letters, old });
        Ok(())
    }

    fn entry(&mut self, claim: &Claim) -> Result<(), Stopped> {
        if let Some(t) = &claim.take_over {
            let sha = t.proof["sha"].as_str().unwrap_or_default().to_owned();
            return finish(&self.cloud, claim, &sha, json!({ "draft": t.proof, "evidence": t.evidence, "machineDays": t.machine_days }));
        }
        let job: Job = serde_json::from_value(claim.request.clone()).map_err(|_| Stopped::NeedsPerson("not_an_entry".into()))?;
        let map: FormMap =
            serde_json::from_value(claim.map.clone().unwrap_or_default()).map_err(|_| Stopped::NeedsPerson("no_map".into()))?;
        if !matches!(job, Job::Add { .. }) {
            // Rows 11a and 17 bring the others.
            return Err(Stopped::NeedsPerson("not_built_yet".into()));
        }
        // Somebody else can have moved the head since this program started. And it may have died in its sleep.
        self.load()?;
        let Some(loaded) = self.clean.take().filter(|l| l.head.rev == claim.parent_rev && l.head.sha == claim.parent_sha) else {
            return Err(Stopped::Ours("another_head".into()));
        };
        let picked = draft::next_number(&loaded.book, &loaded.manifest, &map, &job)?;
        let mut driver = Driver::new(&map, &job, picked.as_deref()).map_err(|end| match end {
            Action::Refuse(why) => Stopped::Refused(why),
            Action::Conflict(why) => Stopped::Conflict(why),
            Action::NeedsPerson(why) => Stopped::NeedsPerson(why),
            _ => Stopped::Entry("the driver did not begin".into()),
        })?;
        let (began, start) = (Instant::now(), day(&loaded.head.time_zone)?);
        let mut a_try = Try { cloud: &self.cloud, place: &self.place, show: &self.show, claim, loaded, kept: None };
        let seen = drive(&map, &mut driver, &mut a_try)?;
        let (l, Some((files, end))) = (a_try.loaded, a_try.kept) else { return Err(Stopped::Entry("the files were never kept".into())) };
        // The second program is not needed any more, and it gives its memory back.
        drop(l.old);
        let draft = draft::add(&Saved {
            job: &job,
            map: &map,
            manifest: &l.manifest,
            parent_rev: claim.parent_rev,
            before: &l.book,
            after: &files,
            seen: &seen,
            picked: picked.as_deref(),
            ms: began.elapsed().as_millis().try_into().unwrap_or(u32::MAX),
        })?;
        again(PATIENCE, || self.cloud.write(&draft.sha, &book::pack(&files)))?;
        finish(&self.cloud, claim, &draft.sha, asked(&draft, &seen, &start, &end))
    }

    /// Says how a try ended. Nothing of it is in the book.
    fn end(&self, claim: &Claim, why: &Stopped) {
        let (name, more) = match why {
            Stopped::NotOurs => return,
            Stopped::Refused(why) => ("give_up", json!({ "state": "refused", "reason": why })),
            Stopped::Conflict(why) => ("give_up", json!({ "state": "conflict", "reason": why })),
            Stopped::NeedsPerson(why) => ("give_up", json!({ "state": "unsure", "reason": why })),
            Stopped::Entry(why) => ("report_failure", json!({ "cause": "job", "reason": why })),
            Stopped::Ours(why) => ("report_failure", json!({ "cause": "machine", "reason": why })),
        };
        // The reason can quote the old screen, so it goes to the database and not to the log.
        let told = again(PATIENCE, || self.cloud.ask(name, with(&more, claim)));
        eprintln!("try {} ended: {name} {}", claim.attempt, if told.is_ok() { "told" } else { "not told" });
    }
}

fn with(more: &Value, claim: &Claim) -> Value {
    let mut all = more.clone();
    all["job_id"] = json!(claim.job_id);
    all["attempt"] = json!(claim.attempt);
    all
}

fn asked(draft: &ReceiptDraft, seen: &ScreenEvidence, start: &str, end: &str) -> Value {
    json!({ "draft": draft, "evidence": seen, "machineDays": { "start": start, "end": end } })
}

/// From a stored copy to Saved. The receipt that `publish` gets is the one of the checker.
fn finish(cloud: &impl Cloud, claim: &Claim, sha: &str, mut body: Value) -> Result<(), Stopped> {
    body["jobId"] = json!(claim.job_id);
    body["attempt"] = json!(claim.attempt);
    let said = again(PATIENCE, || cloud.check(body.clone()))?;
    if said["ok"] != json!(true) {
        let codes: Vec<&str> = said["reasons"].as_array().into_iter().flatten().filter_map(|r| r["code"].as_str()).collect();
        eprintln!("the checker refused: {}", codes.join(" "));
        return Err(Stopped::Entry("check_refused".into()));
    }
    let publish = json!({ "parent_rev": claim.parent_rev, "sha": sha, "receipt_draft": said["receipt"] });
    // When the answer gets lost, the second call gets the same one. It never saves twice.
    again(PATIENCE, || cloud.ask("publish", with(&publish, claim)))?;
    Ok(())
}

/// The day on the old computer. It starts with the clock of this machine, in the time zone of the shop.
fn day(zone: &str) -> Result<String, Stopped> {
    let zone = TimeZone::get(zone).map_err(|_| Stopped::Ours("no_such_time_zone".into()))?;
    Ok(Timestamp::now().to_zoned(zone).strftime("%Y%m%d").to_string())
}

/// A keyboard setting names the letters too: `po 860` is the Portuguese keyboard with table 860.
fn letters(manifest: &ProgramManifest) -> String {
    let number = manifest.start.keyboard.split_whitespace().find(|w| w.bytes().all(|b| b.is_ascii_digit()));
    format!("cp{}", number.unwrap_or("437"))
}

fn program(programs: &Path, head: &Head) -> Result<(ProgramManifest, Files), Stopped> {
    let missing = || Stopped::Ours("no_such_program".into());
    let folder = programs.join(&head.program_id);
    let manifest: ProgramManifest =
        std::fs::read(folder.join("manifest.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or_else(missing)?;
    let fixed = book::read_folder(&folder.join("files"))?;
    let known = fixed.len() == manifest.fixed_files.len()
        && fixed.iter().all(|(n, b)| manifest.fixed_files.get(n).is_some_and(|sha| *sha == sha_of(b)));
    if manifest.id != head.program_id || manifest.version != head.manifest_version || !known {
        return Err(missing());
    }
    Ok((manifest, fixed))
}
fn sha_of(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    text::raw_hex(&Sha256::digest(bytes))
}

fn open(place: &Place, folder: &Path, manifest: &ProgramManifest, fixed: &Files, book: &Files, zone: &str) -> Result<Emulator, Stopped> {
    book::lay_out(folder, fixed, book)?;
    if let Some(user) = place.starter.owner {
        book::give_to(folder, user).map_err(BookError::Disk)?;
    }
    Emulator::start(&place.starter, manifest, folder, zone).map_err(|e| Stopped::Ours(format!("no emulator: {}", e.kind())))
}

/// One try of one entry.
struct Try<'a, C> {
    cloud: &'a C,
    place: &'a Place,
    show: &'a Show,
    claim: &'a Claim,
    loaded: Loaded,
    /// The files that go to the checker, and the day on which they were taken.
    kept: Option<(Files, String)>,
}
impl<C: Cloud> Steps for Try<'_, C> {
    type Old = Web;
    fn old(&mut self) -> &mut Web {
        &mut self.loaded.old.web
    }
    fn shown(&mut self, frame: &Frame) {
        self.show.screen(frame, &self.loaded.letters);
    }
    fn start_checking(&mut self) -> Result<(), Stopped> {
        let steps = with(&json!({ "steps": ["open", "fill", "save"] }), self.claim);
        again(PATIENCE, || self.cloud.ask("start_checking", steps.clone()))?;
        self.show.changed();
        Ok(())
    }
    fn freeze(&mut self) -> Result<(), Stopped> {
        self.loaded.old.closed().map_err(|e| Stopped::Entry(e.to_string()))?;
        let files = book::freeze(&self.place.work.join("book"), &self.loaded.fixed)?;
        self.kept = Some((files, day(&self.loaded.head.time_zone)?));
        Ok(())
    }
    fn reopen(&mut self) -> Result<(), Stopped> {
        let Some((files, _)) = &self.kept else { return Err(Stopped::Entry("nothing was kept".into())) };
        // The first emulator has to be gone before the second one starts: both answer at the same address.
        self.loaded.old.stop();
        let l = &self.loaded;
        // A duplicate. Whatever the program writes while somebody looks is thrown away.
        self.loaded.old = open(self.place, &self.place.work.join("again"), &l.manifest, &l.fixed, files, &l.head.time_zone)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    type Answers = Vec<Result<Value, Fail>>;
    /// Gives each call the next of its answers, and remembers the order.
    #[derive(Default)]
    struct Told {
        said: RefCell<Vec<(String, Value)>>,
        check: RefCell<Answers>,
        publish: RefCell<Answers>,
    }
    impl Cloud for Told {
        fn ask(&self, name: &str, args: Value) -> Result<Value, Fail> {
            self.said.borrow_mut().push((name.into(), args));
            if name == "publish" { self.publish.borrow_mut().remove(0) } else { Ok(json!({})) }
        }
        fn read(&self, _: &str) -> Result<Vec<u8>, Fail> {
            unreachable!()
        }
        fn write(&self, _: &str, _: &[u8]) -> Result<(), Fail> {
            unreachable!()
        }
        fn check(&self, body: Value) -> Result<Value, Fail> {
            self.said.borrow_mut().push(("check".into(), body));
            self.check.borrow_mut().remove(0)
        }
    }
    fn claim() -> Claim {
        serde_json::from_value(json!({ "jobId": "j", "attempt": 2, "parentRev": 4, "parentSha": "p", "request": {}, "map": null, "state": "checking",
            "takeOver": { "sha": "s", "proof": { "sha": "s", "jobId": "j" }, "evidence": null, "machineDays": { "start": "20270101", "end": "20270102" }, "object": "o" } }))
        .unwrap()
    }
    fn machine(told: Told) -> Machine<Told> {
        let starter = Starter { command: vec![], owner: None, log: PathBuf::new() };
        Machine::new(told, Place { programs: PathBuf::new(), work: PathBuf::new(), starter }, Arc::default(), "r".into())
    }
    fn names(m: &Machine<Told>) -> Vec<String> {
        m.cloud.said.borrow().iter().map(|(n, _)| n.clone()).collect()
    }

    /// Also `reply_lost_after_publish_makes_one_row`, for the part that is here: the same call goes out again, word for word.
    #[test]
    fn what_another_machine_had_checked_is_checked_again_and_published() {
        let told = Told::default();
        *told.check.borrow_mut() = vec![Err(Fail::Silent), Ok(json!({ "ok": true, "receipt": { "sha": "s", "from": "the checker" } }))];
        *told.publish.borrow_mut() = vec![Err(Fail::Silent), Ok(json!({ "state": "saved" }))];
        let mut m = machine(told);
        assert_eq!(m.entry(&claim()), Ok(()));
        assert_eq!(names(&m), ["check", "check", "publish", "publish"]);
        let said = m.cloud.said.borrow();
        assert_eq!(
            said[0].1,
            json!({ "jobId": "j", "attempt": 2, "draft": { "sha": "s", "jobId": "j" }, "evidence": null, "machineDays": { "start": "20270101", "end": "20270102" } })
        );
        assert_eq!(
            said[2].1,
            json!({ "job_id": "j", "attempt": 2, "parent_rev": 4, "sha": "s", "receipt_draft": { "sha": "s", "from": "the checker" } })
        );
        assert_eq!(said[2], said[3]);
    }

    #[test]
    fn a_refused_check_is_never_published() {
        let told = Told::default();
        *told.check.borrow_mut() = vec![Ok(json!({ "ok": false, "reasons": [{ "code": "found" }] }))];
        let mut m = machine(told);
        let why = m.entry(&claim()).unwrap_err();
        m.end(&claim(), &why);
        assert_eq!(names(&m), ["check", "report_failure"]);
        assert_eq!(m.cloud.said.borrow()[1].1, json!({ "job_id": "j", "attempt": 2, "cause": "job", "reason": "check_refused" }));
    }

    #[test]
    fn a_machine_that_lost_the_shop_says_nothing_more() {
        for fail in [Fail::Said(403, "old_fence".into()), Fail::Said(409, "not_held".into()), Fail::Said(410, "gone".into())] {
            let told = Told::default();
            *told.check.borrow_mut() = vec![Ok(json!({ "ok": true, "receipt": {} }))];
            *told.publish.borrow_mut() = vec![Err(fail)];
            let mut m = machine(told);
            let why = m.entry(&claim()).unwrap_err();
            m.end(&claim(), &why);
            assert_eq!(why, Stopped::NotOurs);
            assert_eq!(names(&m), ["check", "publish"]);
        }
    }

    #[test]
    fn the_day_is_the_one_of_the_shop() {
        let (west, east) = (day("Pacific/Pago_Pago").unwrap(), day("Pacific/Kiritimati").unwrap());
        assert!(west < east && west.len() == 8, "25 hours lie between {west} and {east}");
        assert_eq!(day("Nowhere/Town"), Err(Stopped::Ours("no_such_time_zone".into())));
    }

    #[test]
    fn only_the_program_that_the_manifest_names_is_started() {
        let root = PathBuf::from(format!("{}/../../programs", env!("CARGO_MANIFEST_DIR")));
        let head = |id: &str, version| Head {
            rev: 0,
            sha: String::new(),
            object: String::new(),
            program_id: id.into(),
            manifest_version: version,
            time_zone: "UTC".into(),
        };
        let (manifest, files) = program(&root, &head("sccv", 1)).unwrap();
        assert_eq!((manifest.id.as_str(), files.len()), ("sccv", 1));
        for (id, version) in [("sccv", 2), ("nobody", 1)] {
            assert!(program(&root, &head(id, version)).is_err(), "{id} {version}");
        }
    }
}
