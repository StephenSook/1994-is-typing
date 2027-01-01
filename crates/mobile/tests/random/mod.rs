//! An old computer, a camera and a keyboard that misbehave at random, in front of the session that the phones use.
//! The screens are recorded ones, the faults are drawn. It is no proof for a real old computer.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod api;
mod order;
#[path = "../program/mod.rs"]
mod program;

use crate::{Action, Doubt, Press, Seen};
use api::From;
use contract::{Key, Rows};
use program::{At, Fault, Program, attribute, values, with_words};
use screen::Screen;
use std::collections::{BTreeMap, BTreeSet, VecDeque};

const PICTURE: u64 = 33;

fn random(seed: u32) -> impl FnMut(u64) -> u64 {
    let mut state = seed.wrapping_mul(2_654_435_769) | 1;
    move |n| {
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        u64::from(state) % n.max(1)
    }
}

fn key(press: Press) -> Key {
    match press {
        Press::Text { text } => Key::Text(text),
        Press::Named { key } => Key::Key(serde_json::from_value(key.into()).unwrap()),
    }
}

/// The program's own date changes by itself.
fn same(a: &Screen, b: &Screen) -> bool {
    a.changed_cells(b).iter().all(|&(r, c)| r == 13 && (56..64).contains(&c))
}

/// What a good job does: each screen, and the key for it.
fn good_way() -> Vec<(Screen, Key)> {
    let (session, mut old, mut out) = (api::start(), Program::new(), Vec::new());
    for taken in 1..5_000 {
        let at = From { reader: 1, run: out.len() as u64, since: taken, taken };
        match session.see(api::clear(&old.screen(), &at)).unwrap() {
            Action::Send { press } => {
                let key = key(press);
                out.push((old.screen(), key.clone()));
                old.press(&key);
                api::key_sent(&session, taken);
            }
            Action::ReadBack { .. } => return out,
            Action::Wait => {}
            other => panic!("{other:?}"),
        }
    }
    panic!("the good job never ended");
}

/// Three equal pictures, as the real reader counts them.
struct Reader {
    id: u64,
    run: u64,
    last: Option<Screen>,
    times: VecDeque<u64>,
}

impl Reader {
    fn look(&mut self, frame: &Frame) -> Seen {
        let at = |since| From { reader: self.id, run: self.run, since, taken: frame.taken };
        if frame.glare {
            let seen = api::unsure(Doubt::Cells, &at(frame.taken));
            self.forget();
            return seen;
        }
        if self.last.as_ref().is_none_or(|old| *old != frame.screen) {
            self.times.clear();
        }
        self.times.push_back(frame.taken);
        self.last = Some(frame.screen.clone());
        if self.times.len() < 3 {
            return api::unsure(Doubt::Counting, &at(frame.taken));
        }
        if self.times.len() > 3 {
            self.times.pop_front();
        }
        api::clear(&frame.screen, &at(self.times[0]))
    }

    fn forget(&mut self) {
        self.last = None;
        self.times.clear();
    }
}

#[derive(Clone)]
struct Frame {
    taken: u64,
    screen: Screen,
    glare: bool,
}

/// The computer with what goes wrong around its program.
struct Computer {
    program: Program,
    /// Letters and keys on their way.
    coming: Vec<(u64, Key)>,
    /// The bar of the menu stands on the line below.
    moved: bool,
    /// Another part of the program was opened.
    lost: bool,
    before: Screen,
    /// Until this time only these lines are drawn.
    half: Option<(u64, u8, bool)>,
    /// The last whole screen, and the state that it belongs to.
    drawn: Option<((usize, bool, bool), Screen)>,
}

impl Computer {
    fn whole(&mut self) -> Screen {
        let state = (self.program.keys.len(), self.moved, self.lost);
        if let Some((drawn, screen)) = &self.drawn
            && *drawn == state
        {
            return screen.clone();
        }
        let screen = self.draw();
        self.drawn = Some((state, screen.clone()));
        screen
    }

    fn draw(&self) -> Screen {
        let screen = self.program.screen();
        if self.lost {
            return with_words(&screen, 4, 3, "Consulta  ");
        }
        if !self.moved || self.program.at != At::Menu {
            return screen;
        }
        let mut pairs = Vec::new();
        for r in 0..25 {
            for c in 0..80 {
                let other = if (2..14).contains(&c) { [4, 5].into_iter().find(|&o| o != r && (4..6).contains(&r)).unwrap_or(r) } else { r };
                pairs.extend([screen.byte_at(r, c).unwrap(), attribute(&screen, other, c)]);
            }
        }
        Screen::from_vram(&pairs, Rows::R25, &program::table()).unwrap()
    }

    fn shown(&mut self, now: u64) -> Screen {
        let whole = self.whole();
        let Some((_, lines, blank)) = self.half.filter(|h| now < h.0) else { return whole };
        let mut pairs = Vec::new();
        for r in 0..25 {
            for c in 0..80 {
                if r < lines {
                    pairs.extend([whole.byte_at(r, c).unwrap(), attribute(&whole, r, c)]);
                } else if blank {
                    pairs.extend([32, 7]);
                } else {
                    pairs.extend([self.before.byte_at(r, c).unwrap(), attribute(&self.before, r, c)]);
                }
            }
        }
        Screen::from_vram(&pairs, Rows::R25, &program::table()).unwrap()
    }

    fn take(&mut self, now: u64) {
        self.coming.sort_by_key(|k| k.0);
        while self.coming.first().is_some_and(|k| k.0 <= now) {
            let (_, key) = self.coming.remove(0);
            self.before = self.whole();
            if self.lost {
                continue;
            }
            if self.moved && self.program.at == At::Menu && key == Key::Key(contract::NamedKey::Enter) {
                self.lost = true;
                continue;
            }
            self.program.press(&key);
        }
    }
}

const TROUBLE: [&str; 15] = [
    "late key",
    "double key",
    "lost key",
    "selection moves",
    "half drawn",
    "glare",
    "another reader",
    "wrong order",
    "old pictures",
    "host changes",
    "asks again after the save",
    "asks again after the no",
    "commands erased",
    "other heading",
    "the file is wrong",
];

fn one_run(seed: u32, way: &[(Screen, Key)], count: &mut BTreeMap<String, u32>) {
    let mut next = random(seed);
    let trouble: Vec<&str> = (0..next(4)).map(|_| TROUBLE[next(TROUBLE.len() as u64) as usize]).collect();
    let has = |what: &str| trouble.contains(&what);
    let mut found = BTreeSet::new();
    let mut bad = |what: &'static str| {
        // Runs are counted, not keys.
        if found.insert(what) {
            *count.entry(format!("BAD {what}")).or_insert(0) += 1;
            for t in &trouble {
                *count.entry(format!("    {what} / {t}")).or_insert(0) += 1;
            }
        }
        if found.len() == 1 && found.insert("any") {
            *count.entry("BAD runs with any of these".into()).or_insert(0) += 1;
        }
    };
    let mut program = Program::new();
    program.fault = match &trouble[..] {
        t if t.contains(&TROUBLE[10]) => Fault::AsksAgain,
        t if t.contains(&TROUBLE[11]) => Fault::AsksAfterNo,
        t if t.contains(&TROUBLE[12]) => Fault::ErasesTheCommands,
        t if t.contains(&TROUBLE[13]) => Fault::OtherHeading,
        t if t.contains(&TROUBLE[14]) => [Fault::ForgetsTheRow, Fault::ChangesTheName, Fault::LosesALetter][next(3) as usize],
        _ => Fault::None,
    };
    let before = program.screen();
    let mut old = Computer { program, coming: Vec::new(), moved: false, lost: false, before, half: None, drawn: None };
    let mut reader = Reader { id: 1, run: 0, last: None, times: VecDeque::new() };
    let session = api::start();
    let slow = if has("old pictures") { 100 + next(500) } else { 0 };
    let (mut frames, mut results) = (VecDeque::new(), Vec::new());
    let (mut glare_until, mut newest, mut last_sent, mut keys) = (0, None::<Frame>, 0, 0);
    let save = way.iter().rposition(|(_, k)| *k == Key::Text("S".into())).unwrap();
    let mut now = 1_000;
    for _ in 0..20_000 {
        now += PICTURE;
        old.take(now);
        if has("selection moves") && next(40) == 0 {
            old.moved = !old.moved;
        }
        if has("half drawn") && next(60) == 0 {
            old.half = Some((now + next(1_500), next(25) as u8, next(2) == 0));
        }
        if has("glare") && next(50) == 0 {
            glare_until = now + next(300);
        }
        if has("another reader") && next(150) == 0 {
            reader = Reader { id: 3 - reader.id, run: reader.run, last: None, times: VecDeque::new() };
        }
        frames.push_back(Frame { taken: now, screen: old.shown(now), glare: now < glare_until });
        while frames.front().is_some_and(|f: &Frame| f.taken + slow <= now) {
            let frame = frames.pop_front().unwrap();
            let seen = reader.look(&frame);
            let wait = if has("wrong order") { next(400) } else { 0 };
            results.push((now + wait, frame, seen));
        }
        results.sort_by_key(|r| r.0);
        while results.first().is_some_and(|r| r.0 <= now) {
            let (_, frame, seen) = results.remove(0);
            if newest.as_ref().is_none_or(|n| n.taken < frame.taken) {
                newest = Some(frame);
            }
            let Ok(action) = session.see(seen) else { continue };
            match action {
                Action::Wait | Action::Unsure => {}
                Action::Send { press } => {
                    let key = key(press);
                    let screen = newest.as_ref().unwrap();
                    let due = way.get(keys);
                    if keys > save && due.is_none_or(|d| d.1 != key) {
                        bad("key after the save that is not in the table");
                    } else if screen.glare || screen.taken <= last_sent || due.is_none_or(|d| !same(&d.0, &screen.screen)) {
                        bad("key into a screen that does not fit");
                    } else if due.is_none_or(|d| d.1 != key) {
                        bad("another key than the one of this step");
                    }
                    keys += 1;
                    now += 1 + next(30);
                    last_sent = now;
                    reader.run += 1;
                    reader.forget();
                    if has("host changes") && next(20) == 0 {
                        assert!(matches!(session.key_failed(), Ok(Action::NeedsPerson { .. })));
                        continue;
                    }
                    api::key_sent(&session, now);
                    let arrives = now + if has("late key") && next(4) == 0 { next(3_000) } else { next(60) };
                    if !(has("lost key") && next(12) == 0) {
                        old.coming.push((arrives, key.clone()));
                        if has("double key") && next(12) == 0 {
                            old.coming.push((arrives + next(200), key));
                        }
                    }
                }
                Action::ReadBack { .. } => {
                    let asked = values();
                    let row: Vec<String> = program::map().boxes.iter().map(|b| asked[&b.key].clone()).collect();
                    if old.program.book != [row] {
                        bad("read back without exactly this record in the file");
                    } else if !newest.as_ref().is_some_and(|n| n.screen.text().contains("<A>ltera; <R>etorna; <E>xclui")) {
                        bad("read back from a screen that is not the whole record");
                    }
                    *count.entry("end: read back".into()).or_insert(0) += 1;
                    return;
                }
                Action::NeedsPerson { why, save_was_pressed, .. } => {
                    if why == crate::WhyStopped::NotThere && !old.program.book.is_empty() {
                        bad("said that the record is not there, but it is");
                    }
                    if save_was_pressed && !matches!(why, crate::WhyStopped::NotThere | crate::WhyStopped::MayAlreadyBeThere) {
                        bad("a doubt after the save without the word that it may be there");
                    }
                    *count.entry("end: a person looks".into()).or_insert(0) += 1;
                    return;
                }
            }
        }
    }
    *count.entry("end: none".into()).or_insert(0) += 1;
}

#[test]
fn a_computer_that_misbehaves_at_random() {
    let way = good_way();
    assert!(way.len() > 15);
    let runs: u32 = std::env::var("RUNS").ok().and_then(|v| v.parse().ok()).unwrap_or(4_000);
    let mut count = BTreeMap::new();
    for seed in 1..=runs {
        one_run(seed, &way, &mut count);
    }
    for (what, n) in &count {
        println!("{n:>6} {what}");
    }
    let of = |what: &str| count.get(what).copied().unwrap_or(0);
    assert!(!count.keys().any(|k| k.starts_with("BAD")), "{runs} runs, see the list above");
    assert_eq!(of("end: read back") + of("end: a person looks"), runs);
    assert!(of("end: read back") > runs / 5 && of("end: a person looks") > runs / 5);
}
