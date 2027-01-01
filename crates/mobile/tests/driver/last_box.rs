use super::*;

// Use the recorded form up to its last box. From there we supply the screens of a
// program that saves as soon as the box is left.
fn automatic() -> contract::FormMap {
    let mut m = map();
    m.boxes.last_mut().unwrap().required = false;
    m.end_keys = vec![KeyStep { press: Key::Key(NamedKey::Esc), wait_for: None, line: None }];
    m
}

fn at_last(m: contract::FormMap, value: &str) -> (Session, Program) {
    let mut asked = values();
    asked.insert("group".into(), value.into());
    // Without a question after the save there is no picture of it.
    let mut all = pictures();
    all.retain(|p| !matches!(p.at, Moment::AfterSave { answer } if answer >= m.after_save_answers.len()));
    let mut s = Session::start(m, job(&asked), Mode::OldPc, walk(), &all).unwrap();
    let mut old = Program::new();
    until(&mut s, &mut old, |p| p.at == At::Fill(10));
    (s, old)
}

#[test]
fn empty_or_full_saves_once_even_if_the_form_disappears() {
    for (value, press) in [("", enter()), ("N", Key::Text("N".into()))] {
        let mut m = automatic();
        m.after_save_answers.pop();
        let (mut s, old) = at_last(m, value);
        assert_eq!(key(&settled(&mut s, &old.screen())), Some(press));
        for _ in 0..QUIET * 2 {
            assert_eq!(s.see(Look::Clear(&old.screen())), Action::Wait);
        }
        let menu = Program::new().screen();
        for _ in 1..QUIET {
            assert_eq!(s.see(Look::Clear(&menu)), Action::Wait);
        }
        // The next key opens the record. There is no extra save or pass.
        assert_eq!(key(&s.see(Look::Clear(&menu))), Some(enter()));
    }
}

#[test]
fn a_lost_look_restarts_the_count_and_every_earlier_box_is_checked() {
    for value in ["", "N"] {
        let (mut s, old) = at_last(automatic(), value);
        for _ in 1..QUIET {
            assert_eq!(s.see(Look::Clear(&old.screen())), Action::Wait);
        }
        assert_eq!(s.see(Look::NotSure), Action::Unsure);
        let changed = with_words(&old.screen(), 9, 22, "X");
        let action = settled(&mut s, &changed);
        assert!(matches!(action, Action::NeedsPerson(Stop { why: Why::WrongPlace, save_was_pressed: false, .. })), "{action:?}");
    }
}

#[test]
fn a_question_after_the_last_box_gets_only_its_own_answer() {
    let mut m = automatic();
    m.end_keys[0].wait_for = Some("Clientes".into());
    let (mut s, mut old) = at_last(m, "N");
    let last = key(&settled(&mut s, &old.screen())).unwrap();
    old.press(&last);
    old.at = At::GoOn;
    assert_eq!(key(&settled(&mut s, &old.screen())), Some(Key::Text("N".into())));
    assert_eq!(settled(&mut s, &old.screen()), Action::Wait);
    assert!(matches!(s.see(Look::Moved), Action::NeedsPerson(Stop { save_was_pressed: true, .. })));
}

#[test]
fn a_short_last_value_is_checked_again_before_enter() {
    let mut m = automatic();
    m.boxes.last_mut().unwrap().at.2 = 2;
    let mut old = Program::new();
    old.press(&enter());
    let holes = m.boxes.iter().map(|b| b.at).chain(m.masked_cells.iter().copied()).collect::<Vec<_>>();
    m.screen_print = text::raw_hex(&old.screen().print(&holes));
    for changed in [false, true] {
        let (mut s, old) = at_last(m.clone(), "N");
        assert_eq!(key(&settled(&mut s, &old.screen())), Some(Key::Text("N".into())));
        let typed = with_words(&old.screen(), 16, 64, "N ");
        let screen = if changed { with_words(&typed, 9, 22, "X") } else { typed };
        assert_eq!(key(&settled(&mut s, &screen)), (!changed).then(enter));
        assert!(matches!(s.see(Look::Moved), Action::NeedsPerson(Stop { save_was_pressed, .. }) if save_was_pressed != changed));
    }
}

fn lookup(name: &str) -> contract::FormMap {
    let mut m = map();
    m.key_column = m.boxes[1].column.clone();
    m.open_row.keys.push(KeyStep { press: Key::Text(format!("{{{name}}}")), wait_for: Some(m.expect_title.text.clone()), line: None });
    m.open_row.keys.push(KeyStep { press: enter(), wait_for: None, line: None });
    m
}

#[test]
fn the_named_box_replaces_the_implicit_lookup() {
    let mut s = Session::start(lookup("code"), job(&values()), Mode::OldPc, walk(), &pictures()).unwrap();
    let mut old = Program::new();
    let (_, end) = run(&mut s, &mut old);
    assert!(matches!(end, Action::ReadBack { .. }), "{end:?}");
    assert!(old.keys.ends_with(&[Key::Text("23".into()), enter()]));
}

#[test]
fn a_full_named_lookup_does_not_put_enter_into_the_reopened_record() {
    let mut asked = values();
    asked.insert("code".into(), "12345".into());
    let mut s = Session::start(lookup("code"), job(&asked), Mode::OldPc, walk(), &pictures()).unwrap();
    let mut old = Program::new();
    let mut sent = Vec::new();
    // This stand-in normally waits for Enter on a number. Supply the auto-advance here.
    for _ in 0..50 {
        let action = settled(&mut s, &old.screen());
        if matches!(action, Action::ReadBack { .. }) {
            assert_eq!(sent.last(), Some(&Key::Text("12345".into())));
            return;
        }
        let pressed = key(&action).unwrap();
        old.press(&pressed);
        if pressed == Key::Text("12345".into()) {
            old.press(&enter());
        }
        sent.push(pressed);
    }
    panic!("the row never opened");
}

#[test]
fn a_missing_or_private_value_cannot_be_typed_as_a_name() {
    for name in ["missing", "show-1", "start-2", "menu-3", "code}X{code"] {
        assert!(Session::start(lookup(name), job(&values()), Mode::OldPc, walk(), &pictures()).is_err());
    }
}
