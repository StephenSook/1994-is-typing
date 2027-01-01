//! Whatever comes from outside gives an answer or an error. It never breaks, and never types or confirms by accident.
#![allow(clippy::unwrap_used)]
#[path = "../../../tests/eye/camera.rs"]
#[allow(dead_code)]
mod camera;
#[path = "../../../tests/eye/pages.rs"]
#[allow(dead_code)]
mod pages;
mod program;

use camera::Camera;
use contract::Rows;
use oldscreen::driver::{Action as Act, Look, Session as Driver};
use oldscreen::*;
use pages::{alphabet, page, random};
use program::{Program, file, job_json, pictures, pictures_json, table, values, with_words};
use screen::Screen;

fn drawn() -> ShopLetters {
    ShopLetters::Drawn { bytes: alphabet(table()) }
}
fn inks() -> Vec<InkLevels> {
    vec![InkLevels { attribute: 7, foreground: 177, background: 44 }]
}
fn reader() -> ScreenReader {
    ScreenReader::new("cp860", &table().sha_hex(), 25, drawn(), inks()).unwrap()
}
fn walk() -> WalkRules {
    WalkRules { full_box_moves_on: true, pass_after: vec![] }
}

#[test]
fn a_size_that_lies_is_an_error() {
    let eye = reader();
    let sizes = [0, 1, 399, 400, 639, 640, 641, 1440, 8192, 8193, 16_384, 65_536, 1 << 31, u32::MAX];
    let mut n = 0;
    for width in sizes {
        for height in sizes {
            for row_length in sizes {
                for len in [0, 1, 640 * 400 - 1, 640 * 400 + 1] {
                    n += 1;
                    let picture = GreyPicture { bytes: vec![0; len], width, height, row_length };
                    assert_eq!(eye.look(picture, n).err(), Some(CoreError::BadPicture), "{width} {height} {row_length} {len}");
                }
            }
        }
    }
    assert!(n > 10_000);
    // The two ends that are allowed: the last row whole, or cut where the picture ends.
    for len in [700 * 400, 700 * 399 + 640] {
        n += 1;
        let picture = GreyPicture { bytes: vec![0; len], width: 640, height: 400, row_length: 700 };
        assert!(matches!(eye.look(picture, n), Ok(Seen::NotSure { doubt: Doubt::NoScreen, .. })));
    }
}

#[test]
fn a_bad_setup_is_an_error() {
    let sha = table().sha_hex();
    let make = |name: &str, sha: &str, rows, letters, inks| ScreenReader::new(name, sha, rows, letters, inks).err();
    assert_eq!(make("cp999", &sha, 25, drawn(), inks()), Some(CoreError::UnknownTable));
    assert_eq!(make("cp860", "", 25, drawn(), inks()), Some(CoreError::UnknownTable));
    for rows in [0, 24, 60, u32::MAX] {
        assert_eq!(make("cp860", &sha, rows, drawn(), inks()), Some(CoreError::BadScreenSize));
    }
    assert_eq!(make("cp860", &sha, 25, drawn(), vec![]), Some(CoreError::BadColours));
    assert_eq!(make("cp860", &sha, 25, drawn(), vec![inks()[0]; 33]), Some(CoreError::BadColours));
    assert_eq!(make("cp860", &sha, 25, ShopLetters::Drawn { bytes: vec![] }, inks()), Some(CoreError::BadLetters));
    let photo = |len| GreyPicture { bytes: vec![90; len], width: 640, height: 400, row_length: 640 };
    let chart = |len, n| ShopLetters::Chart { photo: photo(len), bytes: vec![65; n], ink: inks()[0] };
    assert_eq!(make("cp860", &sha, 25, chart(10, 2000), inks()), Some(CoreError::BadPicture));
    assert_eq!(make("cp860", &sha, 25, chart(256_000, 1999), inks()), Some(CoreError::BadLetters));
    assert_eq!(make("cp860", &sha, 25, chart(256_000, 2000), inks()), Some(CoreError::BadPicture));
}

/// Real pages, broken in many ways: noise, holes, flat blocks, lines, other sizes. A cell may be unsure, never wrong.
#[test]
fn broken_pictures_never_break_the_reader() {
    let mut next = random(1994);
    let mut p = page(table(), Rows::R25, 3);
    p.attrs.fill(7);
    let good = Camera::default().shoot(&p);
    let truth: Vec<String> = Screen::from_vram(&p.bytes.iter().flat_map(|&b| [b, 7]).collect::<Vec<_>>(), Rows::R25, &table())
        .unwrap()
        .text()
        .replace('\u{a0}', " ")
        .split('\n')
        .map(str::to_owned)
        .collect();
    let eye = reader();
    let (mut clear, mut unsure) = (0, 0);
    for round in 0..160u64 {
        let mut photo = good.clone();
        let (w, h) = (photo.width, photo.height);
        for _ in 0..next() % 4 {
            let (x, y) = (next() as usize % w, next() as usize % h);
            let (dx, dy) = (1 + next() as usize % (w - x), 1 + next() as usize % (h - y));
            let (kind, value) = (next() % 3, next() as u8);
            for row in y..y + dy.min(400) {
                for v in &mut photo.pixels[row * w + x..row * w + x + dx.min(500)] {
                    *v = match kind {
                        0 => value,
                        1 => next() as u8,
                        _ => v.wrapping_add(value),
                    };
                }
            }
        }
        let cut = if next() % 5 == 0 { next() as usize % 300 } else { 0 };
        let picture = GreyPicture {
            bytes: photo.pixels[..w * (h - cut)].to_vec(),
            width: w as u32 - if next() % 7 == 0 { 9 } else { 0 },
            height: (h - cut) as u32,
            row_length: w as u32,
        };
        // Three equal pictures, so that a wrong reading would come out.
        for i in 0..3 {
            let copy = GreyPicture { bytes: picture.bytes.clone(), ..picture };
            match eye.look(copy, round * 3 + i) {
                Ok(Seen::Clear { screen }) => {
                    clear += 1;
                    assert_eq!(screen.lines(), truth);
                }
                Ok(Seen::NotSure { .. }) => unsure += 1,
                Err(why) => panic!("{why:?}"),
            }
        }
        eye.start_again().unwrap();
    }
    println!("{clear} clear, {unsure} not sure");
    assert!(clear > 5 && unsure > 100);
}

/// Pure noise and slanted lit areas that hold no text.
#[test]
fn nonsense_pictures_give_no_screen() {
    let mut next = random(77);
    let eye = reader();
    for taken in 0..60 {
        let (w, h) = (640 + next() as usize % 900, 400 + next() as usize % 700);
        let mut bytes = vec![5u8; w * h];
        let (slant, base) = (next() as usize % 60, next() as u8);
        for y in 40..h - 40 {
            for x in 60 + y * slant / h..w - 60 {
                bytes[y * w + x] = match taken % 3 {
                    0 => next() as u8,
                    1 => base.max(40),
                    _ => ((x * 7) ^ (y * 3)) as u8 | 32,
                };
            }
        }
        let seen = eye.look(GreyPicture { bytes, width: w as u32, height: h as u32, row_length: w as u32 }, taken).unwrap();
        assert!(!matches!(seen, Seen::Clear { .. }));
    }
}

/// A map or a job with any byte changed starts, or gives an error that quotes nothing from the job.
#[test]
fn broken_json_is_an_error() {
    let (map, job) = (file("programs/sccv/map.json"), job_json("old_pc", &values()));
    let screens = pictures_json();
    for broken in ["", "[]", "{", "[1]", &screens[..screens.len() - 9], &screens.replace("\"filling\"", "\"opened\""), &"[".repeat(100_000)]
    {
        let why = Session::start(&map, &job, WriteMode::OldPc, walk(), broken).err();
        assert!(matches!(why, Some(CoreError::BadMap { .. })), "{why:?}");
    }
    let mut next = random(5);
    let (mut started, mut refused) = (0, 0);
    for round in 0..3000 {
        let (mut m, mut j) = (map.clone().into_bytes(), job.clone().into_bytes());
        let which = if round % 2 == 0 { &mut m } else { &mut j };
        for _ in 0..1 + next() % 3 {
            if which.is_empty() {
                break;
            }
            let at = next() as usize % which.len();
            match next() % 3 {
                0 => which[at] = b" \"{}[]:,-019aE\\"[next() as usize % 15],
                1 => drop(which.remove(at)),
                _ => which.truncate(at.max(1)),
            }
        }
        let (m, j) = (String::from_utf8_lossy(&m), String::from_utf8_lossy(&j));
        match Session::start(&m, &j, WriteMode::OldPc, walk(), &screens) {
            Ok(_) => started += 1,
            Err(why) => {
                refused += 1;
                let words = format!("{why:?} {why}");
                assert!(!["MARIA", "SAMPLE", "EXEMPLO", "13010", "0199"].iter().any(|w| words.contains(w)), "{words}");
            }
        }
    }
    println!("{started} started, {refused} refused");
    assert!(started > 100 && refused > 1000);
    let long = " ".repeat(300_000);
    assert!(matches!(Session::start(&long, &job, WriteMode::OldPc, walk(), &screens), Err(CoreError::BadMap { .. })));
    let deep = "[".repeat(100_000);
    assert!(matches!(Session::start(&map, &deep, WriteMode::OldPc, walk(), &screens), Err(CoreError::BadJob { .. })));
    // A value of the wrong kind sits in the message of serde. It must not come out.
    let secret = job.replace("\"placeVersion\":1", "\"placeVersion\":\"MARIA\"");
    assert_ne!(secret, job);
    let why = Session::start(&map, &secret, WriteMode::OldPc, walk(), &screens).err().unwrap();
    assert!(!format!("{why:?} {why}").contains("MARIA"));
}

/// Screens that change on their own, any order of looks. The session keeps its promises:
/// no key after an unsure look, no key after the end, and "read back" only with every value on that very screen.
#[test]
fn any_order_of_looks_keeps_the_promises() {
    let mut next = random(41);
    let (mut ends, mut backs) = (0, 0);
    for round in 0..160 {
        let mut old = Program::new();
        let mut s = Driver::start(program::map(), program::job(&values()), contract::Mode::OldPc, program::walk(), &pictures()).unwrap();
        let mut over: Option<Act> = None;
        // Some rounds are quiet, so that a few reach the end.
        let wild = round % 4;
        let mut after = 0;
        while after < 20 {
            after += usize::from(over.is_some());
            let strange = wild > 0 && next().is_multiple_of(400 / wild);
            let mut screen = old.screen();
            if strange {
                for _ in 0..1 + next() % 40 {
                    let letter = char::from(32 + (next() % 90) as u8).to_string();
                    screen = with_words(&screen, (next() % 25) as u8, (next() % 80) as u8, &letter);
                }
            }
            let look = match next() % 40 {
                0 => Look::NotSure,
                1 => Look::Counting,
                _ => Look::Clear(&screen),
            };
            let clear = matches!(look, Look::Clear(_));
            // Sometimes the strange screen stays for a while.
            let times = if strange && next() % 2 == 0 { 8 } else { 1 };
            for _ in 0..times {
                let action = s.see(look);
                if let Some(end) = &over {
                    assert_eq!(&action, end);
                    continue;
                }
                match action {
                    Act::Press(key) => {
                        let key = key.key();
                        assert!(clear);
                        old.press(key);
                        break;
                    }
                    Act::ReadBack { ref fields, .. } => {
                        assert!(clear);
                        let asked = values();
                        assert_eq!(fields.len(), asked.len());
                        assert!(fields.iter().all(|f| f.shown == asked[&f.key]));
                        assert!(screen.text().contains("SAMPLE, MARIA MACIEIRA"));
                        backs += 1;
                        over = Some(action);
                    }
                    Act::NeedsPerson(_) => {
                        ends += 1;
                        over = Some(action);
                    }
                    Act::Wait | Act::Unsure => {}
                }
            }
        }
    }
    println!("{backs} read back, {ends} stopped");
    assert!(backs > 40 && ends > 20);
}
