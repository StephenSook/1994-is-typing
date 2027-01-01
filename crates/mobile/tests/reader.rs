//! The two halves together, through the same calls that Swift and Kotlin use. All pictures are drawn, none is from a camera.
#![allow(clippy::unwrap_used)]
#[path = "../../../tests/eye/camera.rs"]
#[allow(dead_code)]
mod camera;
#[path = "../../../tests/eye/pages.rs"]
#[allow(dead_code)]
mod pages;
mod program;

use camera::{Camera, face};
use contract::{GrayImage, Rows};
use oldscreen::*;
use pages::{Page, alphabet, apart, page};
use program::{Program, file, job_json, pictures_json, values};
use text::Table;

const INKS: [(u8, u8, u8); 7] =
    [(7, 177, 44), (0x4f, 244, 84), (0x31, 60, 137), (8, 110, 44), (23, 177, 60), (31, 244, 60), (55, 177, 137)];

fn inks() -> Vec<InkLevels> {
    INKS.iter().map(|&(attribute, foreground, background)| InkLevels { attribute, foreground, background }).collect()
}

fn letters(table: Table) -> Vec<u8> {
    // A full block in blue has the same dots as a blue space.
    alphabet(table).into_iter().filter(|&b| table.picture(b) != Some('█')).collect()
}

fn reader(table: Table) -> ScreenReader {
    ScreenReader::new(table.name(), &table.sha_hex(), 25, ShopLetters::Drawn { bytes: letters(table) }, inks()).unwrap()
}

fn grey(photo: &GrayImage) -> GreyPicture {
    // Rows of a phone are longer than its picture. What lies behind the picture must not matter.
    let row = photo.width + 32;
    let mut bytes = Vec::with_capacity(row * photo.height);
    for line in photo.pixels.chunks(photo.width) {
        bytes.extend_from_slice(line);
        bytes.extend([255; 32]);
    }
    GreyPicture { bytes, width: photo.width as u32, height: photo.height as u32, row_length: row as u32 }
}

fn sccv() -> Session {
    Session::start(
        &file("programs/sccv/map.json"),
        &job_json("old_pc", &values()),
        WriteMode::OldPc,
        WalkRules { full_box_moves_on: true, pass_after: vec!["birthday".into()] },
        &pictures_json(),
    )
    .unwrap()
}

fn key(press: Press) -> contract::Key {
    match press {
        Press::Text { text } => contract::Key::Text(text),
        Press::Named { key } => contract::Key::Key(serde_json::from_value(key.into()).unwrap()),
    }
}

fn photo(old: &Program, seed: u32) -> GrayImage {
    let (bytes, attrs) = old.page();
    let p = Page { name: String::new(), rows: Rows::R25, table: program::table(), bytes, attrs };
    Camera { seed, noise: 2., tilt: 0.4, blur: 0.08, ..Default::default() }.shoot(&p)
}

/// One whole job: picture, reader, session, key, the program, and again.
#[test]
fn one_job_with_only_pictures_in_between() {
    let (eye, session, mut old) = (reader(program::table()), sccv(), Program::new());
    let (mut taken, mut keys, mut unsure) = (0, 0, 0);
    let mut shots: Vec<_> = (0..3).map(|seed| photo(&old, seed)).collect();
    let end = loop {
        taken += 1;
        assert!(taken < 2_000);
        let seen = eye.look(grey(&shots[taken as usize % 3]), taken).unwrap();
        match session.see(seen).unwrap() {
            Action::Send { press } => {
                keys += 1;
                old.press(&key(press));
                session.key_sent(taken).unwrap();
                eye.start_again().unwrap();
                shots = (0..3).map(|seed| photo(&old, seed)).collect();
            }
            Action::Wait => {}
            Action::Unsure => unsure += 1,
            end => break end,
        }
    };
    println!("{taken} pictures, {keys} keys, {unsure} not sure");
    let Action::ReadBack { says, fields } = end else { panic!("{end:?}") };
    assert_eq!((says.as_str(), fields.len(), old.book.len()), ("Read back on the screen", 11, 1));
    assert!(fields.iter().all(|f| f.asked == f.shown));
}

/// Without `start_again` the screens are from before the key. The session must not take them.
#[test]
fn a_screen_from_before_the_key_is_not_used() {
    let (eye, session, mut old) = (reader(program::table()), sccv(), Program::new());
    // Until the Enter after the name. Nobody can see that one work, so the picture may stay the same.
    let mut taken = 1_000;
    while old.keys.len() < 6 {
        taken += 1;
        assert!(taken < 2_000, "it never came there");
        if let Action::Send { press } = session.see(eye.look(grey(&photo(&old, taken as u32 % 3)), taken).unwrap()).unwrap() {
            old.press(&key(press));
            session.key_sent(taken).unwrap();
            if old.keys.len() < 6 {
                eye.start_again().unwrap();
            }
        }
    }
    assert_eq!(old.keys.last(), Some(&contract::Key::Key(contract::NamedKey::Enter)));
    let mut sent = 0;
    for taken in 2_000..2_060 {
        let seen = eye.look(grey(&photo(&old, taken as u32 % 3)), taken).unwrap();
        match session.see(seen).unwrap() {
            Action::Send { .. } => sent += 1,
            other => assert_eq!(other, Action::Wait),
        }
    }
    assert_eq!(sent, 0);
    eye.start_again().unwrap();
    let next = (3_000..3_020).find_map(|taken| match session.see(eye.look(grey(&photo(&old, 1)), taken).unwrap()).unwrap() {
        Action::Send { press } => Some(key(press)),
        _ => None,
    });
    assert_eq!(next, Some(contract::Key::Text(values()["address"].clone())));
}

fn chart(table: Table) -> (Page, Vec<u8>) {
    let mut p = page(table, Rows::R25, 91);
    p.attrs.fill(7);
    let all: Vec<u8> = letters(table).into_iter().filter(|b| apart(table).contains(b)).collect();
    for (i, b) in p.bytes.iter_mut().enumerate() {
        *b = all[i % all.len()];
    }
    let bytes = p.bytes.clone();
    (p, bytes)
}

/// The shop's letters are learned from its own screen. The table of its map gives them their names.
#[test]
fn eye_uses_the_shop_table() {
    let old = program::table();
    let (p, bytes) = chart(old);
    let picture = |seed| Camera { seed, noise: 2., ..Default::default() }.shoot(&p);
    let mut lines = Vec::new();
    for name in ["cp860", "cp850"] {
        let table = Table::by_name(name).unwrap();
        // The same picture of the same bytes. Only the table is another one.
        let setup = ShopLetters::Chart { photo: grey(&picture(9)), bytes: bytes.clone(), ink: inks()[0] };
        let eye = ScreenReader::new(name, &table.sha_hex(), 25, setup, inks()[..1].to_vec()).unwrap();
        let mut last = None;
        for seed in 0..3 {
            last = Some(eye.look(grey(&picture(seed)), u64::from(seed)).unwrap());
        }
        let Some(Seen::Clear { screen }) = last else { panic!("{name}") };
        lines.push(screen.lines().concat());
        for (at, letter) in screen.lines().concat().chars().enumerate() {
            // An empty cell always reads as a plain space.
            assert!(table.picture(bytes[at]) == Some(letter) || (letter == ' ' && bytes[at] == 255), "{name} {at}");
        }
        let answer = sccv().see(Seen::Clear { screen });
        // A session of one shop refuses a screen that was read with the table of another one.
        assert_eq!(answer, if name == "cp860" { Ok(Action::Wait) } else { Err(CoreError::OtherTable) });
    }
    let at = bytes.iter().position(|&b| b == 0x84).unwrap();
    assert_eq!(lines.iter().map(|l| l.chars().nth(at).unwrap()).collect::<String>(), "ãä");
    // A name alone is not enough, and a wrong hash stops here.
    let wrong =
        ScreenReader::new("cp860", &Table::by_name("cp850").unwrap().sha_hex(), 25, ShopLetters::Drawn { bytes: vec![65, 66] }, inks());
    assert_eq!(wrong.err(), Some(CoreError::UnknownTable));
}

/// This shop's machine draws O and 0 with the same dots. Its chart is refused, so nothing is typed there.
#[test]
fn a_chart_with_look_alikes_is_refused() {
    let old = program::table();
    let (known, bytes) = chart(old);
    let mut font = face(&known);
    font[usize::from(b'0')] = font[usize::from(b'O')];
    let photo = grey(&Camera { seed: 1, noise: 1., ..Default::default() }.draw(&known, &font));
    let setup = ShopLetters::Chart { photo, bytes, ink: inks()[0] };
    assert_eq!(ScreenReader::new("cp860", &old.sha_hex(), 25, setup, inks()[..1].to_vec()).err(), Some(CoreError::BadLetters));
}

/// In our drawn letters a Russian and a Latin A have the same dots. Both cells come back as not sure, and no key goes out.
#[test]
fn look_alikes_are_listed_and_give_no_key() {
    let table = Table::by_name("cp866").unwrap();
    let eye = ScreenReader::new("cp866", &table.sha_hex(), 25, ShopLetters::Drawn { bytes: letters(table) }, inks()[..1].to_vec()).unwrap();
    let mut p = page(table, Rows::R25, 5);
    p.attrs.fill(7);
    p.bytes.fill(b'F');
    (p.bytes[81], p.bytes[162]) = (b'A', table.byte('\u{410}').unwrap());
    let session = sccv();
    for seed in 0..8 {
        let shot = Camera { seed, noise: 1., ..Default::default() }.shoot(&p);
        let seen = eye.look(grey(&shot), u64::from(seed)).unwrap();
        let Seen::NotSure { doubt, cells, .. } = &seen else { panic!("a look-alike was read") };
        assert_eq!((*doubt, cells.as_slice()), (Doubt::Cells, [Place { row: 1, col: 1 }, Place { row: 2, col: 2 }].as_slice()));
        assert_eq!(session.see(seen), Ok(Action::Unsure));
    }
}

#[test]
fn the_same_picture_twice_is_one_look() {
    let eye = reader(program::table());
    let old = Program::new();
    let shot = photo(&old, 1);
    assert!(matches!(eye.look(grey(&shot), 7), Ok(Seen::NotSure { doubt: Doubt::Counting, .. })));
    for taken in [7, 6, 0] {
        assert_eq!(eye.look(grey(&shot), taken).err(), Some(CoreError::OldPicture));
    }
    assert!(matches!(eye.look(grey(&shot), 8), Ok(Seen::NotSure { doubt: Doubt::Counting, .. })));
    assert!(matches!(eye.look(grey(&shot), 9), Ok(Seen::Clear { .. })));
}

/// A lamp in the glass, over the middle. They are listed, and no key goes out.
#[test]
fn glare_gives_no_key() {
    let (eye, session, old) = (reader(program::table()), sccv(), Program::new());
    let (bytes, attrs) = old.page();
    let p = Page { name: String::new(), rows: Rows::R25, table: program::table(), bytes, attrs };
    for taken in 0..8 {
        let seen = eye.look(grey(&Camera { glare: Some(255), ..Default::default() }.shoot(&p)), taken).unwrap();
        let Seen::NotSure { doubt: Doubt::Cells, cells, .. } = &seen else { panic!("glare was read") };
        assert!(cells.contains(&Place { row: 12, col: 41 }) && cells.len() < 200);
        assert_eq!(session.see(seen), Ok(Action::Unsure));
    }
}

#[test]
fn regression_replayed_screen() {
    let (eye, session) = (reader(program::table()), sccv());
    let shot = photo(&Program::new(), 1);
    let look = |taken| eye.look(grey(&shot), taken).unwrap();
    look(1);
    look(2);
    let Seen::Clear { screen: older } = look(3) else { panic!() };
    let Seen::Clear { screen } = look(4) else { panic!() };
    assert_eq!(session.see(Seen::Clear { screen: screen.clone() }), Ok(Action::Wait));
    let repeated: Vec<_> = (0..5).map(|_| session.see(Seen::Clear { screen: screen.clone() })).collect();
    assert_eq!(repeated, vec![Err(CoreError::OldPicture); 5]);
    assert_eq!(session.see(Seen::Clear { screen: older }), Err(CoreError::OldPicture));
}

#[test]
fn regression_movement_after_key() {
    let (eye, session, old) = (reader(program::table()), sccv(), Program::new());
    let (bytes, attrs) = old.page();
    let p = Page { name: String::new(), rows: Rows::R25, table: program::table(), bytes, attrs };
    let shot = Camera::default().shoot(&p);
    let mut action = Action::Wait;
    for taken in 1..=7 {
        action = session.see(eye.look(grey(&shot), taken).unwrap()).unwrap();
    }
    assert!(matches!(action, Action::Send { .. }));
    session.key_sent(7).unwrap();
    eye.start_again().unwrap();
    let moved = Camera { shift: 8, ..Default::default() }.shoot(&p);
    let seen = eye.look(grey(&moved), 8).unwrap();
    assert!(matches!(seen, Seen::NotSure { doubt: Doubt::Moved, .. }));
    assert!(matches!(session.see(seen), Ok(Action::NeedsPerson { why: WhyStopped::CameraMoved, .. })));
    eye.start_again().unwrap();
    assert!(matches!(eye.look(grey(&moved), 9), Ok(Seen::NotSure { doubt: Doubt::Moved, .. })));
    assert!(matches!(eye.look(grey(&shot), 10), Ok(Seen::NotSure { doubt: Doubt::Counting, .. })));
}

#[test]
fn regression_blank_letter() {
    let table = program::table();
    let (p, bytes) = chart(table);
    let mut font = face(&p);
    font[b'A' as usize] = Some([0; 16]);
    let photo = grey(&Camera::default().draw(&p, &font));
    let setup = ShopLetters::Chart { photo, bytes, ink: inks()[0] };
    assert_eq!(ScreenReader::new(table.name(), &table.sha_hex(), 25, setup, inks()).err(), Some(CoreError::BadLetters));
}

/// A person aims the phone first. Until the first key the reader finds the screen again after a move.
#[test]
fn a_move_before_the_first_key_is_forgiven() {
    let (eye, session, old) = (reader(program::table()), sccv(), Program::new());
    let (bytes, attrs) = old.page();
    let p = Page { name: String::new(), rows: Rows::R25, table: program::table(), bytes, attrs };
    let shots = [8, 0].map(|shift| Camera { shift, ..Default::default() }.shoot(&p));
    let mut answers = Vec::new();
    for taken in 1..=9 {
        answers.push(session.see(eye.look(grey(&shots[usize::from(taken > 1)]), taken).unwrap()).unwrap());
    }
    // One doubt for the move, three equal pictures, then five quiet looks.
    assert_eq!(answers[..8], [vec![Action::Wait, Action::Unsure], vec![Action::Wait; 6]].concat());
    assert!(matches!(answers[8], Action::Send { .. }), "{answers:?}");
}

/// A new reader has a new position of the camera. After the first key that is a moved camera.
#[test]
fn another_reader_after_a_key_is_a_moved_camera() {
    let shot = photo(&Program::new(), 1);
    for keyed in [false, true] {
        let (first, other, session) = (reader(program::table()), reader(program::table()), sccv());
        let looks = if keyed { 7 } else { 5 };
        let before = (1..=looks).map(|taken| session.see(first.look(grey(&shot), taken).unwrap()).unwrap()).last();
        assert_eq!(matches!(before, Some(Action::Send { .. })), keyed);
        other.start_again().unwrap();
        let after: Vec<_> = (11..=20).map(|taken| session.see(other.look(grey(&shot), taken).unwrap()).unwrap()).collect();
        let stopped = |a: &Action| matches!(a, Action::NeedsPerson { why: WhyStopped::CameraMoved, .. });
        assert_eq!(after.last().is_some_and(stopped), keyed, "{after:?}");
        assert_eq!(after.iter().any(|a| matches!(a, Action::Send { .. })), !keyed, "{after:?}");
    }
}

/// Bytes 0 and 255 are empty cells on a DOS screen, like the space. Their picture has no dots.
#[test]
fn a_chart_may_hold_every_empty_byte() {
    let table = program::table();
    let (mut p, _) = chart(table);
    p.bytes[1997..].copy_from_slice(&[0, 32, 255]);
    let mut font = face(&p);
    (font[0], font[255]) = (Some([0; 16]), Some([0; 16]));
    let shot = Camera::default().draw(&p, &font);
    let setup = ShopLetters::Chart { photo: grey(&shot), bytes: p.bytes.clone(), ink: inks()[0] };
    let eye = ScreenReader::new(table.name(), &table.sha_hex(), 25, setup, inks()[..1].to_vec()).unwrap();
    let Seen::Clear { screen } = (1..=3).map(|taken| eye.look(grey(&shot), taken).unwrap()).last().unwrap() else { panic!() };
    assert_eq!(screen.lines()[24].chars().rev().take(3).collect::<String>(), "   ");
}
