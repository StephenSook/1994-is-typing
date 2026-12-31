#![allow(clippy::unwrap_used)]
mod program;

use contract::{Key, KeyStep, Mode, NamedKey, Rows, Vals};
use oldscreen::driver::{Action, Look, PATIENCE, QUIET, READ_BACK, Session, Stop, Walk, Why};
use oldscreen::form::Refused;
use program::{At, Fault, Program, job, map, values, walk};
use screen::Screen;

fn session() -> Session {
    Session::start(map(), job(&values()), Mode::OldPc, walk()).unwrap()
}

/// Everything the session asks for, until its end.
fn run(session: &mut Session, old: &mut Program) -> (Vec<Action>, Action) {
    let mut all = Vec::new();
    for _ in 0..20_000 {
        let action = session.see(Look::Clear(&old.screen()));
        all.push(action.clone());
        match &action {
            Action::Press(key) => old.press(key),
            Action::Wait | Action::Unsure => {}
            Action::NeedsPerson(_) | Action::ReadBack { .. } => return (all, action),
        }
    }
    panic!("it never ended");
}

fn until(s: &mut Session, old: &mut Program, there: impl Fn(&Program) -> bool) {
    for _ in 0..20_000 {
        if there(old) {
            return;
        }
        match s.see(Look::Clear(&old.screen())) {
            Action::Press(key) => old.press(&key),
            Action::Wait => {}
            other => panic!("{other:?} at {:?}", old.at),
        }
    }
    panic!("it never came to {:?}", old.at);
}

fn fails(fault: Fault) -> (Program, Stop) {
    let mut old = Program::new();
    old.fault = fault;
    let mut s = session();
    let (_, end) = run(&mut s, &mut old);
    let Action::NeedsPerson(stop) = end.clone() else { panic!("{fault:?} was not seen: {end:?}") };
    // The end stays the end, whatever the screen shows later.
    for _ in 0..QUIET + 2 {
        assert_eq!(s.see(Look::Clear(&old.screen())), end);
    }
    (old, stop)
}

/// The answer after the screen stood still.
fn settled(s: &mut Session, screen: &Screen) -> Action {
    for _ in 1..QUIET {
        assert_eq!(s.see(Look::Clear(screen)), Action::Wait);
    }
    s.see(Look::Clear(screen))
}

fn enter() -> Key {
    Key::Key(NamedKey::Enter)
}

#[test]
fn types_one_job_and_reads_it_back() {
    let mut old = Program::new();
    let (all, end) = run(&mut session(), &mut old);
    let Action::ReadBack { says, fields } = end else { panic!("{end:?}") };
    assert_eq!(says, "Read back on the screen");
    assert_eq!(fields.len(), 11);
    let asked = values();
    assert!(fields.iter().all(|f| f.shown == asked[&f.key] && f.asked == asked[&f.key]));
    assert_eq!(old.book.len(), 1);
    assert_eq!(old.book[0], map().boxes.iter().map(|b| asked[&b.key].clone()).collect::<Vec<_>>());
    println!("{} keys, {} looks", old.keys.len(), all.len());
    assert_eq!(old.at, At::Known);
}

#[test]
fn an_empty_box_is_passed_and_checked() {
    let mut some = values();
    for key in ["address", "phone", "rg", "cic", "birthday"] {
        some.insert(key.into(), String::new());
    }
    let mut old = Program::new();
    let mut s = Session::start(map(), job(&some), Mode::OldPc, walk()).unwrap();
    let (_, end) = run(&mut s, &mut old);
    assert!(matches!(end, Action::ReadBack { .. }), "{end:?}");
    assert_eq!((old.book.len(), old.book[0][2].as_str()), (1, ""));
}

/// The same menu asks for the new form before the save, and for the record after it.
#[test]
fn same_screen_before_and_after_save_gives_different_keys() {
    let mut m = map();
    m.open_row.keys = vec![KeyStep { press: Key::Key(NamedKey::Down), wait_for: Some("Clientes".into()) }];
    let mut s = Session::start(m, job(&values()), Mode::OldPc, walk()).unwrap();
    let mut old = Program::new();
    let menu = old.screen();
    let before = settled(&mut s, &menu);
    assert_eq!(before, Action::Press(enter()));
    old.press(&enter());
    until(&mut s, &mut old, |old| !old.book.is_empty() && old.at == At::Menu);
    assert_eq!(old.screen(), menu);
    let after = settled(&mut s, &old.screen());
    assert_eq!(after, Action::Press(Key::Key(NamedKey::Down)));
    assert_ne!(before, after);
}

/// The list of answers has no word for a file. This test names them all, so a new one stops the build here.
#[test]
fn old_pc_mode_never_asks_for_files() {
    let (all, end) = run(&mut session(), &mut Program::new());
    let mut keys = 0;
    for action in &all {
        match action {
            Action::Press(Key::Key(_) | Key::Text(_)) => keys += 1,
            Action::Wait | Action::Unsure => {}
            Action::NeedsPerson(stop) => panic!("{stop:?}"),
            Action::ReadBack { says, .. } => assert_eq!(*says, READ_BACK),
        }
        let words = format!("{action:?}").to_lowercase();
        assert!(!["saved", "file", "check", "reopen"].iter().any(|w| words.contains(w)), "{words}");
    }
    assert!(keys > 15);
    assert_eq!(Some(&end), all.last());
    assert!(matches!(end, Action::ReadBack { .. }));
    for mode in [Mode::Cloud, Mode::Practice] {
        assert_eq!(Session::start(map(), job(&values()), mode, walk()).err(), Some(Refused::NotForAnOldPc));
    }
    for place in ["cloud", "practice"] {
        let other = serde_json::from_str(&program::job_json(place, &values())).unwrap();
        assert_eq!(Session::start(map(), other, Mode::OldPc, walk()).err(), Some(Refused::NotForAnOldPc));
    }
}

#[test]
fn an_unsure_screen_gives_no_key() {
    let old = Program::new();
    let mut s = session();
    // One look before the key, the picture is not clear. The count starts again.
    for _ in 0..QUIET - 1 {
        assert_eq!(s.see(Look::Clear(&old.screen())), Action::Wait);
    }
    assert_eq!(s.see(Look::NotSure), Action::Unsure);
    assert_eq!(settled(&mut s, &old.screen()), Action::Press(enter()));
    // Never a key from doubt alone, and in the end a person is asked.
    let mut s = session();
    let ends: Vec<_> = (0..=PATIENCE).map(|_| s.see(Look::NotSure)).collect();
    assert!(ends[..PATIENCE as usize].iter().all(|a| *a == Action::Unsure));
    assert!(matches!(ends.last(), Some(Action::NeedsPerson(Stop { why: Why::CannotRead, save_was_pressed: false, .. }))));
}

#[test]
fn a_screen_that_still_changes_gets_no_key() {
    let mut s = session();
    let old = Program::new();
    let (mut cells, colours) = old.page();
    for i in 0..60u8 {
        cells[24 * 80] = b'A' + i % 2;
        let pairs: Vec<u8> = cells.iter().zip(&colours).flat_map(|(&b, &a)| [b, a]).collect();
        let screen = Screen::from_vram(&pairs, Rows::R25, &program::table()).unwrap();
        assert_eq!(s.see(Look::Clear(&screen)), Action::Wait);
    }
}

#[test]
fn a_moved_camera_stops_the_typing() {
    let mut s = session();
    let mut old = Program::new();
    assert_eq!(s.see(Look::Moved), Action::Unsure);
    assert_eq!(settled(&mut s, &old.screen()), Action::Press(enter()));
    old.press(&enter());
    assert!(matches!(s.see(Look::Moved), Action::NeedsPerson(Stop { why: Why::CameraMoved, .. })));
    assert!(matches!(settled_end(&mut s, &old.screen()), Action::NeedsPerson(_)));
}

fn settled_end(s: &mut Session, screen: &Screen) -> Action {
    (0..QUIET).map(|_| s.see(Look::Clear(screen))).last().unwrap()
}

#[test]
fn a_lost_letter_stops_before_the_save() {
    let (old, stop) = fails(Fault::LosesALetter);
    assert_eq!((stop.why, stop.field.as_deref(), stop.save_was_pressed), (Why::ShowsSomethingElse, Some("name"), false));
    assert!(old.book.is_empty());
}

#[test]
fn letters_in_the_wrong_box_stop_before_the_save() {
    let (old, stop) = fails(Fault::CursorOneFurther);
    assert_eq!((stop.why, stop.field.as_deref(), stop.save_was_pressed), (Why::WrongPlace, Some("name"), false));
    assert!(old.book.is_empty());
    // One text went out after the answer, and not one key more.
    assert_eq!(old.keys.last(), Some(&Key::Text(values()["name"].clone())));
}

/// Without the rule for the program's own date the last letter gets lost there. It must stop, not guess.
#[test]
fn a_wrong_walk_stops_before_the_save() {
    for wrong in
        [Walk::default(), Walk { full_box_moves_on: false, ..walk() }, Walk { full_box_moves_on: true, pass_after: vec!["name".into()] }]
    {
        let mut old = Program::new();
        let mut s = Session::start(map(), job(&values()), Mode::OldPc, wrong.clone()).unwrap();
        let (_, end) = run(&mut s, &mut old);
        assert!(matches!(&end, Action::NeedsPerson(stop) if !stop.save_was_pressed), "{wrong:?} {end:?}");
        assert!(old.book.is_empty());
    }
}

#[test]
fn a_dead_keyboard_asks_a_person() {
    let (old, stop) = fails(Fault::Hangs);
    assert_eq!((stop.why, old.keys.len()), (Why::NothingHappened, 1));
}

#[test]
fn an_unknown_question_is_quoted_and_not_answered() {
    let (old, stop) = fails(Fault::AsksSomethingNew);
    assert_eq!(stop.says.as_deref(), Some("Mensagens..:  Apagar tudo (S/N)?"));
    assert_eq!(old.at, At::IsNew);
    assert!(!stop.save_was_pressed);
}

/// The number is taken. The program offers to change or delete that customer, and a name with an E would delete it.
#[test]
fn a_known_number_stops_before_a_danger_key() {
    let mut old = Program::new();
    let mut row: Vec<String> = map().boxes.iter().map(|b| values()[&b.key].clone()).collect();
    row[1] = "ANOTHER PERSON".into();
    old.book.push(row);
    let (_, end) = run(&mut session(), &mut old);
    let Action::NeedsPerson(stop) = end else { panic!("{end:?}") };
    assert!(stop.says.unwrap().contains("<E>xclui"));
    assert_eq!((old.at, old.keys.last(), old.book.len()), (At::Known, Some(&enter()), 1));
}

#[test]
fn a_row_that_is_not_in_the_book_is_no_read_back() {
    let (old, stop) = fails(Fault::ForgetsTheRow);
    assert_eq!((stop.why, stop.save_was_pressed), (Why::NotThere, true));
    // The program offers to add the number again. That question gets no answer now.
    assert_eq!(old.at, At::IsNew);
    assert!(old.book.is_empty());
}

#[test]
fn another_value_in_the_book_is_no_read_back() {
    let (_, stop) = fails(Fault::ChangesTheName);
    assert_eq!((stop.why, stop.field.as_deref(), stop.save_was_pressed), (Why::NotThere, Some("name"), true));
}

/// After the save the old form can still stand there, full of what this phone typed. That proves nothing.
#[test]
fn a_form_that_never_went_away_is_no_read_back() {
    let mut m = map();
    m.open_row =
        serde_json::from_value(serde_json::json!({"by": "last", "keys": [{"press": {"key": "F5"}, "waitFor": "Clientes"}]})).unwrap();
    let mut s = Session::start(m, job(&values()), Mode::OldPc, walk()).unwrap();
    let mut old = Program::new();
    until(&mut s, &mut old, |old| !old.book.is_empty());
    let form = old.screen();
    let mut end = Action::Wait;
    for _ in 0..3 * PATIENCE {
        end = s.see(Look::Clear(&form));
        assert!(!matches!(end, Action::ReadBack { .. }));
        // Whatever it presses, the screen stays.
    }
    assert!(matches!(end, Action::NeedsPerson(Stop { save_was_pressed: true, .. })), "{end:?}");
}

#[test]
fn a_form_that_is_open_already_is_left_alone() {
    let mut old = Program::new();
    old.press(&enter());
    let (_, end) = run(&mut session(), &mut old);
    assert!(matches!(end, Action::NeedsPerson(Stop { why: Why::FormAlreadyOpen, .. })));
    assert_eq!(old.keys.len(), 1);
}

#[test]
fn a_person_at_the_keyboard_stops_it() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |old| old.at == At::Fill(4));
    old.press(&Key::Text("99".into()));
    let (_, end) = run(&mut s, &mut old);
    assert!(matches!(end, Action::NeedsPerson(Stop { save_was_pressed: false, .. })), "{end:?}");
    assert!(old.book.is_empty());
}

fn refused(change: impl Fn(&mut Vals)) -> Refused {
    let mut v = values();
    change(&mut v);
    Session::start(map(), job(&v), Mode::OldPc, walk()).err().unwrap()
}

#[test]
fn a_job_that_cannot_be_typed_does_not_start() {
    let put = |k: &'static str, v: &'static str| move |vals: &mut Vals| drop(vals.insert(k.into(), v.into()));
    assert_eq!(refused(put("name", "ANNA \u{141}UCZAK")), Refused::Letters(vec!["name".into()]));
    for (key, value) in [
        ("name", ""),
        ("name", "Maria"),
        ("name", "MARIA "),
        ("name", "THIRTY-SIX LETTERS ARE TOO MANY HERE"),
        ("postcode", "1301000A"),
        ("postcode", "130100000"),
        ("group", "X"),
        ("nobody", "KNOWS"),
    ] {
        let why = refused(put(key, value));
        assert!(matches!(&why, Refused::Job(_) | Refused::Letters(_)), "{key} {why:?}");
        // The reason names the box and never the value.
        assert!(value.is_empty() || !format!("{why:?}").contains(value), "{why:?}");
    }
}

#[test]
fn a_map_with_a_blind_or_dangerous_key_does_not_start() {
    let start = |m| Session::start(m, job(&values()), Mode::OldPc, walk()).err();
    let mut blind = map();
    blind.end_keys[0].wait_for = None;
    let mut danger = map();
    danger.after_save_answers[0].press = vec![Key::Text("E".into())];
    let mut outside = map();
    outside.boxes[0].at = (8, 78, 5);
    for m in [blind, danger, outside] {
        assert!(matches!(start(m), Some(Refused::Map(_))));
    }
}
