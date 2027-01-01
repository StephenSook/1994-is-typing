#![allow(clippy::unwrap_used)]
mod program;

use contract::{Key, KeyStep, Mode, NamedKey, Rows, Vals};
use oldscreen::driver::{Action, Look, Moment, PATIENCE, QUIET, READ_BACK, Session, Stop, Walk, Why};
use oldscreen::form::Refused;
use program::{At, Fault, Program, job, map, pictures, pictures_with, values, walk, with_words};
use screen::Screen;

fn session() -> Session {
    Session::start(map(), job(&values()), Mode::OldPc, walk(), &pictures()).unwrap()
}

/// The key of an answer, if it is one.
fn key(action: &Action) -> Option<Key> {
    if let Action::Press(cleared) = action { Some(cleared.key().clone()) } else { None }
}

/// Everything the session asks for, and its end.
fn run(session: &mut Session, old: &mut Program) -> (Vec<Action>, Action) {
    let mut all = Vec::new();
    for _ in 0..20_000 {
        let action = session.see(Look::Clear(&old.screen()));
        match &action {
            Action::Press(key) => old.press(key.key()),
            Action::Wait | Action::Unsure => {}
            Action::NeedsPerson(_) | Action::ReadBack { .. } => return (all, action),
        }
        all.push(action);
    }
    panic!("it never ended");
}

fn until(s: &mut Session, old: &mut Program, there: impl Fn(&Program) -> bool) {
    for _ in 0..20_000 {
        if there(old) {
            return;
        }
        match s.see(Look::Clear(&old.screen())) {
            Action::Press(key) => old.press(key.key()),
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
    let Action::NeedsPerson(stop) = &end else { panic!("{fault:?} was not seen: {end:?}") };
    let stop = stop.clone();
    // The end stays the end, whatever the screen shows later.
    for _ in 0..QUIET + 2 {
        assert_eq!(s.see(Look::Clear(&old.screen())), end);
    }
    (old, stop)
}

/// The end, after all the looks that a screen gets to become right.
fn patient(s: &mut Session, screen: &Screen) -> Stop {
    let ends: Vec<_> = (0..PATIENCE + QUIET).map(|_| s.see(Look::Clear(screen))).collect();
    assert!(ends.iter().all(|a| matches!(a, Action::Wait | Action::NeedsPerson(_))), "{:?}", ends.last());
    let Some(Action::NeedsPerson(stop)) = ends.into_iter().last() else { panic!("it waits for ever") };
    stop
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
    let mut s = Session::start(map(), job(&some), Mode::OldPc, walk(), &pictures()).unwrap();
    let (_, end) = run(&mut s, &mut old);
    assert!(matches!(end, Action::ReadBack { .. }), "{end:?}");
    assert_eq!((old.book.len(), old.book[0][2].as_str()), (1, ""));
}

/// The same menu asks for the new form before the save, and for the record after it.
#[test]
fn same_screen_before_and_after_save_gives_different_keys() {
    let mut m = map();
    m.open_row.keys = vec![KeyStep { press: Key::Key(NamedKey::Down), wait_for: Some("Clientes".into()), line: None }];
    let mut s = Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).unwrap();
    let mut old = Program::new();
    let menu = old.screen();
    let before = settled(&mut s, &menu);
    assert_eq!(key(&before), Some(enter()));
    old.press(&enter());
    until(&mut s, &mut old, |old| !old.book.is_empty() && old.at == At::Menu);
    assert_eq!(old.screen(), menu);
    let after = settled(&mut s, &old.screen());
    assert_eq!(key(&after), Some(Key::Key(NamedKey::Down)));
    assert_ne!(before, after);
}

/// The list of answers has no word for a file. This test names them all, so a new one stops the build here.
#[test]
fn old_pc_mode_never_asks_for_files() {
    let (all, end) = run(&mut session(), &mut Program::new());
    let mut keys = 0;
    for action in all.iter().chain([&end]) {
        match action {
            Action::Press(_) => keys += 1,
            Action::Wait | Action::Unsure => {}
            Action::NeedsPerson(stop) => panic!("{stop:?}"),
            Action::ReadBack { says, .. } => assert_eq!((*says, *says), (READ_BACK, "Read back on the screen")),
        }
        let words = format!("{action:?}").to_lowercase();
        assert!(!["saved", "file", "check", "reopen"].iter().any(|w| words.contains(w)), "{words}");
    }
    assert!(keys > 15);
    assert!(matches!(end, Action::ReadBack { .. }));
    for mode in [Mode::Cloud, Mode::Practice] {
        assert_eq!(Session::start(map(), job(&values()), mode, walk(), &pictures()).err(), Some(Refused::NotForAnOldPc));
    }
    for place in ["cloud", "practice"] {
        let other = serde_json::from_str(&program::job_json(place, &values())).unwrap();
        assert_eq!(Session::start(map(), other, Mode::OldPc, walk(), &pictures()).err(), Some(Refused::NotForAnOldPc));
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
    assert_eq!(key(&settled(&mut s, &old.screen())), Some(enter()));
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
    assert_eq!(key(&settled(&mut s, &old.screen())), Some(enter()));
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
        let mut s = Session::start(map(), job(&values()), Mode::OldPc, wrong.clone(), &pictures()).unwrap();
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
    assert_eq!((stop.why, stop.field.as_deref(), stop.save_was_pressed), (Why::MayAlreadyBeThere, Some("name"), true));
}

/// After the save the old form can still stand there, full of what this phone typed. That proves nothing.
#[test]
fn a_form_that_never_went_away_is_no_read_back() {
    for hidden in [false, true] {
        form_stays(hidden);
    }
}

fn form_stays(hidden: bool) {
    let mut m = map();
    m.open_row =
        serde_json::from_value(serde_json::json!({"by": "last", "keys": [{"press": {"key": "F5"}, "waitFor": "Clientes"}]})).unwrap();
    let mut s = Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).unwrap();
    let mut old = Program::new();
    until(&mut s, &mut old, |old| !old.book.is_empty());
    // The question is answered and goes. The form stays, and a window can even hide its title.
    let last = s.see(Look::Clear(&old.screen()));
    assert_eq!(last, Action::Wait);
    let form = with_words(&old.screen(), 23, 13, &" ".repeat(60));
    let form = if hidden { with_words(&form, 6, 20, &" ".repeat(40)) } else { form };
    let mut end = Action::Wait;
    for _ in 0..3 * PATIENCE {
        end = s.see(Look::Clear(&form));
        assert!(matches!(end, Action::Wait | Action::NeedsPerson(_)), "{end:?}");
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
    Session::start(map(), job(&v), Mode::OldPc, walk(), &pictures()).err().unwrap()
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
    let start = |m| Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).err();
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

/// Any step that ends, leaves or opens names the words it waits for, not only the first. No text holds a danger key.
#[test]
fn every_step_after_the_form_waits_for_words() {
    let start = |m| Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).err();
    let step = |press: Key, words: Option<&str>| KeyStep {
        press,
        wait_for: words.map(str::to_owned),
        line: words.filter(|w| !w.trim().is_empty()).map(|w| contract::QuestionLine { row: 23, col: 14, width: 66, text: w.into() }),
    };
    // The picture of each step has the words too, and something else, so that no two are the same.
    let screen = |on: &Screen, n: usize| with_words(&with_words(on, 23, 14, &format!("{:<66}", "Gravando")), 2, 1, ["eins", "zwei"][n]);
    let mut old = Program::new();
    until(&mut session(), &mut old, |old| old.at == At::IsRight);
    let asks = old.screen();
    let menu = Program::new().screen();
    for part in 0..3 {
        for words in [None, Some("  "), Some("Gravando")] {
            let mut m = map();
            let steps = [&mut m.end_keys, &mut m.leave_keys, &mut m.open_row.keys].into_iter().nth(part).unwrap();
            *steps = vec![step(enter(), Some("Gravando")), step(enter(), words)];
            let mut all = pictures();
            for n in 0..2 {
                let at = [Moment::End(n), Moment::Leave(n), Moment::Open(n)][part].clone();
                all.retain(|p| p.at != at);
                all.extend(pictures_with(at, &screen(if part == 0 { &asks } else { &menu }, n)).pop());
            }
            let refused = Session::start(m, job(&values()), Mode::OldPc, walk(), &all).err();
            assert_eq!(refused.is_none(), words == Some("Gravando"), "{part} {words:?} {refused:?}");
        }
    }
    for text in ["E", "e", "SE", "1e2"] {
        let mut m = map();
        m.path_keys.push(step(Key::Text(text.into()), Some("Clientes")));
        assert_eq!(start(m), Some(Refused::Map("a step of this map presses a danger key".into())), "{text}");
    }
}

#[path = "driver/questions.rs"]
mod questions;

#[path = "driver/last_box.rs"]
mod last_box;

#[path = "driver/narrow.rs"]
mod narrow;

#[path = "driver/pictures.rs"]
mod exact_pictures;

/// A second key of the same step. It gets the same checks as the first.
#[test]
fn a_queued_key_is_checked_like_the_first() {
    let mut some = values();
    some.insert("birthday".into(), String::new());
    for words in ["Apagar tudo (S/N)?", "Deseja continuar (S/N)?", "Disco cheio", "<E>xclui"] {
        let mut s = Session::start(map(), job(&some), Mode::OldPc, walk(), &pictures()).unwrap();
        let mut old = Program::new();
        until(&mut s, &mut old, |old| old.at == At::Date);
        let sent = old.keys.len();
        let action = settled_end(&mut s, &with_words(&old.screen(), 22, 5, words));
        assert!(matches!(action, Action::NeedsPerson(_)), "{words} {action:?}");
        assert_eq!(old.keys.len(), sent);
    }
}

/// A step on the way with a menu cue still looks for a question, also for one that this map knows elsewhere.
#[test]
fn a_menu_step_looks_for_a_question() {
    for words in ["", "Apagar tudo (S/N)?", "Deseja continuar (S/N)?", "Os dados estao corretos"] {
        let mut m = map();
        m.path_keys.push(m.path_keys[0].clone());
        let menu = Program::new().screen();
        let second = pictures_with(Moment::Way(1), &with_words(&menu, 23, 2, "Aguarde"));
        let mut s = Session::start(m, job(&values()), Mode::OldPc, walk(), &second).unwrap();
        assert_eq!(key(&settled(&mut s, &menu)), Some(enter()));
        let action = settled(&mut s, &with_words(&menu, 23, 2, if words.is_empty() { "Aguarde" } else { words }));
        match action {
            Action::Press(_) => assert_eq!(words, ""),
            Action::NeedsPerson(stop) => assert_eq!((stop.why, stop.says.is_some()), (Why::UnknownQuestion, !words.is_empty())),
            other => panic!("{other:?}"),
        }
    }
}

/// A window drawn over the boxes of the form.
#[test]
fn a_window_over_the_boxes_is_seen() {
    for (words, why) in [("<E>xclui", Why::DangerKey), ("Apagar (S/N)?", Why::UnknownQuestion)] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |old| old.at == At::Fill(3));
        // Lines 13 to 17 hold boxes that are still empty.
        let action = settled_end(&mut s, &with_words(&old.screen(), 15, 22, words));
        assert!(matches!(&action, Action::NeedsPerson(stop) if stop.why == why), "{words} {action:?}");
    }
}

/// The question is answered and gone. The rest of the form is still the one we know, or no key leaves.
#[test]
fn after_an_answer_the_form_is_proven_again() {
    for (row, col, words) in
        [(23, 14, "Disco cheio"), (22, 5, "Disco cheio"), (2, 4, "Disco"), (4, 40, "x"), (19, 30, "Erro 5"), (15, 24, "7")]
    {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |old| old.at == At::Fill(1));
        assert_eq!(old.keys.last(), Some(&Key::Text("S".into())));
        let action = settled_end(&mut s, &with_words(&old.screen(), row, col, words));
        assert!(matches!(&action, Action::NeedsPerson(stop) if !stop.save_was_pressed), "{row} {words} {action:?}");
    }
    // The form as it was, with the patterns that the program draws now, gets the name.
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |old| old.at == At::Fill(1));
    assert_eq!(key(&settled(&mut s, &old.screen())), Some(Key::Text(values()["name"].clone())));
}

/// A full box asks at once, without Enter. After the answer only the line of the recording may stand under the form.
#[test]
fn another_line_after_a_question_gets_no_key() {
    let mut some = values();
    some.insert("code".into(), "12345".into());
    let mut s = Session::start(map(), job(&some), Mode::OldPc, walk(), &pictures()).unwrap();
    let mut old = Program::new();
    until(&mut s, &mut old, |old| old.at == At::Code);
    let help: String = old.screen().text().split('\n').nth(23).unwrap().to_owned();
    assert!(help.contains("Retorna"));
    until(&mut s, &mut old, |old| old.keys.last() == Some(&Key::Text("12345".into())));
    old.press(&enter()); // the program does this by itself
    until(&mut s, &mut old, |old| old.at == At::Fill(1));
    let screen = with_words(&old.screen(), 23, 0, &help);
    assert!(matches!(settled(&mut s, &screen), Action::NeedsPerson(Stop { why: Why::WrongPlace, save_was_pressed: false, .. })));
}

/// Right after an answer the program may draw its patterns. One key later the form is the known one again, and an empty
/// box that changes then was changed by something else.
#[test]
fn an_empty_box_may_change_only_right_after_an_answer() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |old| old.at == At::Fill(2));
    let action = settled_end(&mut s, &with_words(&old.screen(), 12, 22, "         "));
    assert!(matches!(&action, Action::NeedsPerson(stop) if stop.why == Why::WrongPlace), "{action:?}");
}

/// After the save the program shows its question on the form, then the menu that this session saw at the start.
#[test]
fn after_the_save_every_key_needs_a_screen_we_know() {
    for (at, row) in [(At::GoOn, 22), (At::GoOn, 4), (At::Menu, 23), (At::Menu, 22), (At::Menu, 12)] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |old| old.at == at && !old.book.is_empty());
        let sent = old.keys.len();
        let strange = with_words(&old.screen(), row, 30, "Disco cheio");
        for _ in 0..QUIET * 3 {
            assert_eq!(s.see(Look::Clear(&strange)), Action::Wait, "{at:?} {row}");
        }
        // It was only a message in between. The next key goes out when it is gone.
        assert!(key(&settled(&mut s, &old.screen())).is_some());
        assert_eq!(old.keys.len(), sent);
        // When it stays, a person is asked.
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |old| old.at == at && !old.book.is_empty());
        let end = (0..=PATIENCE).map(|_| s.see(Look::Clear(&strange))).last().unwrap();
        assert!(matches!(end, Action::NeedsPerson(Stop { why: Why::MayAlreadyBeThere, save_was_pressed: true, .. })), "{end:?}");
    }
}

/// Any moment of any job, and one thing wrong on the screen: no key leaves, however long it stays.
#[test]
fn no_key_leaves_while_something_is_wrong() {
    let mut seed = 1994u32;
    let mut next = |n: usize| {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as usize % n
    };
    let mut tried = std::collections::BTreeMap::new();
    let mut moments = std::collections::BTreeMap::new();
    for round in 0..800 {
        let mut some = values();
        for k in ["address", "phone", "rg", "cic", "birthday"] {
            if next(2) == 0 {
                some.insert(k.into(), String::new());
            }
        }
        let mut s = Session::start(map(), job(&some), Mode::OldPc, walk(), &pictures()).unwrap();
        let mut old = Program::new();
        for _ in 0..next(27) {
            let sent = old.keys.len();
            let mut looks = 0;
            while old.keys.len() == sent && looks < QUIET {
                looks += 1;
                match s.see(Look::Clear(&old.screen())) {
                    Action::Press(key) => old.press(key.key()),
                    Action::Wait => {}
                    Action::ReadBack { .. } => break,
                    other => panic!("{other:?}"),
                }
            }
        }
        let clean = old.screen();
        let in_form = matches!(old.at, At::Fill(_) | At::Date | At::IsRight);
        // The very first screen of a program is new to us. From then on every line outside the boxes is known.
        let first_screen = old.keys.is_empty();
        let asks = matches!(old.at, At::IsNew | At::IsRight | At::GoOn);
        let (row, col) = (next(25) as u8, next(50) as u8);
        // Every third round is about a strange line.
        let kind = [0, 1, 5, 2, 3, 5, 4, 5][round % 8];
        // The line of the program's own question, which other words on it may hide.
        let row = if row == 23 { 22 } else { row };
        // On the way to the form no question of the map is ours yet. Later only the save question is never answered early.
        let on_the_way = old.at == At::Menu && old.book.is_empty();
        let bad = match kind {
            0 => with_words(&clean, row, col, ["Apagar tudo (S/N)?", "Format disk?", "?"][next(3)]),
            1 => with_words(&clean, row, col, ["Os dados estao corretos (S/N)?", "Deseja continuar (S/N)?"][usize::from(on_the_way)]),
            2 => with_words(&clean, row, col, ["Exclui", "<E>xclui", "[E]XCLUI"][next(3)]),
            3 if in_form => with_words(&clean, 6, 25 + next(10) as u8, "#"),
            // The code and the name are there from the second box on.
            4 if matches!(old.at, At::Fill(2..) | At::Date | At::IsRight) => with_words(&clean, 8 + next(2) as u8, 23 + next(3) as u8, "#"),
            5 if !first_screen => {
                *moments.entry(format!("{:?} {}", old.at, old.book.len())).or_insert(0) += 1;
                // The line of a question that stands there belongs to the question.
                let lines = [2, 4, 5, 19, 21, 22, 23];
                with_words(&clean, lines[next(if asks { 6 } else { 7 })], col, ["Disco cheio", "Aguarde", "x"][next(3)])
            }
            _ => continue,
        };
        if bad == clean {
            continue;
        }
        *tried.entry(kind).or_insert(0) += 1;
        for _ in 0..QUIET * 3 {
            let action = s.see(Look::Clear(&bad));
            assert!(key(&action).is_none(), "round {round} kind {kind} at {:?}: {action:?}\n{}", old.at, bad.text());
        }
    }
    println!("{tried:?} {moments:?}");
    // The strange line came right after the answer, on the way through the boxes, and after the save.
    for at in ["IsNew 0", "Fill(1) 0", "Fill(5) 0", "IsRight 0", "GoOn 1", "Menu 1", "Code 1"] {
        assert!(moments.get(at).is_some_and(|n| *n > 3), "{at} {moments:?}");
    }
    assert!(tried.len() == 6 && tried.values().all(|n| *n > 30), "{tried:?}");
}

/// A danger word counts wherever it stands, also as a typed name in its own box. That stop is wrong but safe.
#[test]
fn a_danger_word_in_a_box_stops_too() {
    let mut some = values();
    some.insert("name".into(), "EXCLUI LTDA".into());
    let mut old = Program::new();
    let (_, end) = run(&mut Session::start(map(), job(&some), Mode::OldPc, walk(), &pictures()).unwrap(), &mut old);
    let Action::NeedsPerson(stop) = end else { panic!("{end:?}") };
    assert_eq!((stop.why, stop.save_was_pressed, old.book.len()), (Why::DangerKey, false, 0));
    // The words of the stop come from the program, not from the person.
    assert!(!stop.says.unwrap().contains("LTDA"));
}

/// Between two keys of the ending the form must still be there, with its title and every box.
#[test]
fn the_ending_needs_the_form() {
    for damage in [None, Some((6, 27)), Some((9, 23))] {
        let mut m = map();
        m.end_keys.push(KeyStep {
            press: enter(),
            wait_for: Some("Gravando".into()),
            line: Some(contract::QuestionLine { row: 23, col: 13, width: 67, text: "Gravando".into() }),
        });
        let mut old = Program::new();
        until(&mut session(), &mut old, |old| old.at == At::IsRight);
        let asks = old.screen();
        let second = pictures_with(Moment::End(1), &with_words(&asks, 23, 13, &format!("{:<67}", "Gravando")));
        let mut s = Session::start(m, job(&values()), Mode::OldPc, walk(), &second).unwrap();
        until(&mut s, &mut Program::new(), |old| old.at == At::IsRight);
        assert_eq!(key(&settled(&mut s, &asks)), Some(Key::Text("S".into())));
        let mut screen = with_words(&asks, 23, 13, &format!("{:<67}", "Gravando"));
        if let Some((row, col)) = damage {
            screen = with_words(&screen, row, col, "#");
        }
        if damage.is_none() {
            assert_eq!(key(&settled(&mut s, &screen)), Some(enter()));
        } else {
            // The first key of the ending can be the one that saves.
            let stop = patient(&mut s, &screen);
            assert_eq!((stop.why, stop.save_was_pressed), (Why::MayAlreadyBeThere, true));
        }
    }
}

#[test]
fn a_record_that_opens_without_a_key_does_not_start() {
    let mut m = map();
    m.open_row.keys.clear();
    assert!(matches!(Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).err(), Some(Refused::Map(_))));
}

#[test]
fn regression_blind_path() {
    let mut m = map();
    let down = Key::Key(NamedKey::Down);
    m.path_keys[0].press = down.clone();
    m.path_keys.push(KeyStep { press: down.clone(), wait_for: None, line: None });
    match Session::start(m.clone(), job(&values()), Mode::OldPc, walk(), &pictures()) {
        Err(Refused::Map(why)) => assert!(why.contains("pathKeys[1]"), "{why}"),
        _ => panic!("blind path must be refused by name"),
    }
    m.path_keys[1].wait_for = m.path_keys[0].wait_for.clone();
    let second = pictures_with(Moment::Way(1), &with_words(&Program::new().screen(), 1, 1, "MENU 2"));
    let mut s = Session::start(m, job(&values()), Mode::OldPc, walk(), &second).unwrap();
    assert_eq!(key(&settled(&mut s, &Program::new().screen())), Some(down));
    let other = Screen::from_parts(&[32; 2000], &[7; 2000], Rows::R25, (0, 0), &program::table()).unwrap();
    assert_eq!(settled(&mut s, &with_words(&other, 1, 1, "OTHER MENU")), Action::Wait);
}

#[test]
fn regression_missing_record_question() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |p| p.at == At::Known);
    let screen = with_words(&old.screen(), 23, 13, &format!("{:<66}", " Codigo novo! Deseja cadastrar (S/N)?"));
    // The boxes still show the record, so this is not the answer of the program for a number that it does not have.
    assert_eq!(patient(&mut s, &screen).why, Why::MayAlreadyBeThere);
}

#[test]
fn regression_other_reopened_screen() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |p| p.at == At::Known);
    // Every value is there, so the record can be too. Nobody may hear that it is missing and type it again.
    let screen = with_words(&old.screen(), 2, 1, "OTHER MENU");
    let answers: Vec<_> = (0..2 * PATIENCE).map(|_| s.see(Look::Clear(&screen))).collect();
    let end = answers.iter().position(|a| *a != Action::Wait).unwrap();
    assert!(end > QUIET as usize, "a screen that is still being drawn gets time");
    for after in &answers[end..] {
        let Action::NeedsPerson(stop) = after else { panic!("{after:?}") };
        assert_eq!((stop.why, stop.save_was_pressed), (Why::MayAlreadyBeThere, true));
        assert!(stop.says.as_ref().is_some_and(|line| line.starts_with("OTHER MENU")), "{stop:?}");
    }
}

/// The values come first and the line with the commands a moment later.
#[test]
fn a_reopened_record_that_is_drawn_slowly_is_read_back() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |p| p.at == At::Known);
    let half = with_words(&old.screen(), 23, 12, &" ".repeat(68));
    assert!((0..3 * QUIET).all(|_| s.see(Look::Clear(&half)) == Action::Wait));
    assert!(matches!(settled(&mut s, &old.screen()), Action::ReadBack { .. }));
}

/// Nobody can see an Enter that got lost after a box. Without this the next value would go into the same box.
#[test]
fn a_key_that_did_not_go_out_ends_the_session() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |p| p.at == At::Fill(2));
    let end = s.key_failed();
    assert!(matches!(end, Action::NeedsPerson(Stop { why: Why::KeyNotSent, save_was_pressed: false, .. })), "{end:?}");
    assert!((0..3 * QUIET).all(|_| s.see(Look::Clear(&old.screen())) == end));
    // An end that was told before stays the same end.
    let mut s = session();
    let (_, end) = run(&mut s, &mut Program::new());
    assert!(matches!(end, Action::ReadBack { .. }));
    assert_eq!(s.key_failed(), end);
}

#[test]
fn recorded_reopened_commands_are_allowed_only_in_the_help_area() {
    let (cells, _) = program::recorded(15_217);
    let commands = String::from_utf8(cells[23 * 80..24 * 80].to_vec()).unwrap();
    for change_label in [false, true] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::Known);
        let mut screen = with_words(&old.screen(), 23, 0, &commands);
        if change_label {
            screen = with_words(&screen, 23, 0, "X");
        }
        assert_eq!(matches!(settled(&mut s, &screen), Action::ReadBack { .. }), !change_label);
    }
}

#[test]
fn identifies_the_first_unmarked_address_book_step() {
    let m: contract::FormMap = contract::read(&program::file("programs/alankar/map.json")).unwrap();
    let mut j = job(&Vals::new());
    let contract::Job::Add { form_id, values, .. } = &mut j.0 else { panic!() };
    *form_id = m.form_id.clone();
    for b in &m.boxes {
        values.insert(b.key.clone(), b.choices.as_ref().map_or_else(|| "1".to_owned(), |choices| choices[0].clone()));
    }
    let refusal = Session::start(m, j, Mode::OldPc, walk(), &pictures()).err();
    assert!(matches!(&refusal, Some(Refused::Map(why)) if why.contains("alankar") && why.contains("pathKeys[1]")), "{refusal:?}");
}
