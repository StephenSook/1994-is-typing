use super::*;

#[test]
fn yes_no_question_answered() {
    for (at, ms, expected) in [(At::IsNew, 1831, "S"), (At::IsRight, 12423, "S"), (At::GoOn, 13080, "N")] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == at);
        let (bytes, _) = program::recorded(ms);
        let line = std::str::from_utf8(&bytes[23 * 80..24 * 80]).unwrap();
        assert_eq!(old.screen().text().lines().nth(23), Some(line));
        assert_eq!(key(&settled(&mut s, &old.screen())), Some(Key::Text(expected.into())));
    }
}

#[test]
fn moved_words_stop_before_typing() {
    for (row, col, question) in [
        (23, 14, "Os dados estao corretos. Cancelar cadastro (S/N)?"),
        (23, 14, "Os dados estao corretos"),
        (23, 14, "Os dados estao corretos (N/S)?"),
        (23, 15, "Os dados estao corretos (S/N)?"),
        (22, 14, "Os dados estao corretos (S/N)?"),
        (23, 14, "Os dados estao corretos (S/N)? Deseja continuar?"),
    ] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::IsRight);
        let cleared = with_words(&old.screen(), 23, 12, &" ".repeat(68));
        let bad = with_words(&cleared, row, col, question);
        let action = settled(&mut s, &bad);
        assert!(matches!(action, Action::NeedsPerson(Stop { save_was_pressed: false, .. })), "{question} {action:?}");
    }
}

#[test]
fn random_changes_to_the_question_line() {
    let mut seed = 1994u32;
    let mut next = |n| {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as usize % n
    };
    for i in 0..120 {
        let (at, expected) = [(At::IsNew, "S"), (At::IsRight, "S"), (At::GoOn, "N")][i % 3];
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == at);
        let screen = old.screen();
        let line = screen.text().lines().nth(23).unwrap().to_owned();
        let valid = i % 4 == 0;
        let changed = if valid {
            let gap = " ".repeat(1 + next(5));
            let spaced = line[14..].split_whitespace().collect::<Vec<_>>().join(&gap);
            // Every fourth of these is the line as it was recorded. The others have the right words with other gaps.
            if i % 16 == 0 { screen.clone() } else { with_words(&screen, 23, 14, &format!("{spaced:<66}")) }
        } else if i % 4 == 1 {
            with_words(&screen, [22, 24][next(2)], next(40) as u8, "Deseja continuar (S/N)?")
        } else {
            with_words(&screen, 23, next(80) as u8, "#")
        };
        let action = settled(&mut s, &changed);
        assert_eq!(key(&action), (changed == screen).then(|| Key::Text(expected.into())), "round {i} at {at:?}: {action:?}");
    }
}

#[test]
fn clearing_the_message_must_leave_its_label() {
    let mut s = session();
    let mut old = Program::new();
    until(&mut s, &mut old, |p| p.at == At::Fill(1));
    let bad = with_words(&old.screen(), 23, 0, " ");
    assert!(matches!(settled(&mut s, &bad), Action::NeedsPerson(_)));
}

#[test]
fn only_a_mapped_clock_may_change_beside_the_prompt() {
    for (col, allowed) in [(69, false), (70, true), (77, true), (78, false)] {
        let mut m = map();
        m.masked_cells.push((23, 70, 8));
        let mut old = Program::new();
        old.press(&enter());
        let cells = m.boxes.iter().map(|b| b.at).chain(m.masked_cells.iter().copied()).collect::<Vec<_>>();
        m.screen_print = text::raw_hex(&old.screen().print(&cells));
        let mut s = Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).unwrap();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::IsRight);
        let screen = with_words(&old.screen(), 23, col, "7");
        assert_eq!(key(&settled(&mut s, &screen)), allowed.then(|| Key::Text("S".into())), "col {col}");
    }
}

#[test]
fn missing_question_lines_refuse_the_session_before_any_key() {
    for (part, index, cue) in [("endKeys", 0, "waitFor"), ("afterSaveAnswers", 0, "whenShown"), ("afterSaveAnswers", 1, "whenShown")] {
        let mut value = serde_json::to_value(map()).unwrap();
        let step = &mut value[part][index];
        step.as_object_mut().unwrap().remove("line");
        let words = value[part][index][cue].as_str().unwrap();
        // An older map is still readable, but the phone must not start typing it.
        let old = contract::read(&value.to_string()).unwrap();
        let reason = Session::start(old, job(&values()), Mode::OldPc, walk(), &pictures()).err();
        assert!(matches!(&reason, Some(Refused::Map(why)) if why.contains("line") && why.contains(words)), "{reason:?}");
    }
}

#[test]
fn a_new_program_brings_its_own_question() {
    let mut value = serde_json::to_value(map()).unwrap();
    value["programId"] = "new-ledger".into();
    value["endKeys"][0] = serde_json::json!({
        "press": {"key": "Enter"}, "waitFor": "Keep entry",
        "line": {"row": 23, "col": 14, "width": 66, "text": "Keep entry (Y/N)?"}
    });
    let learned: contract::FormMap = contract::read(&value.to_string()).unwrap();
    let mut old = Program::new();
    until(&mut session(), &mut old, |p| p.at == At::IsRight);
    let asks = |words: &str| pictures_with(Moment::End(0), &with_words(&old.screen(), 23, 14, &format!("{words:<66}")));
    // A picture that shows another question than the map does not start.
    let other = Session::start(learned.clone(), job(&values()), Mode::OldPc, walk(), &asks("Keep entry (N/Y)?")).err();
    assert!(matches!(other, Some(Refused::Map(_))), "{other:?}");
    let recorded = asks("Keep entry (Y/N)?");
    for (body, allowed) in
        [("Keep entry (Y/N)?", true), ("Keep   entry (Y/N)?", false), ("Keep entry (N/Y)?", false), ("Keep entry (Y/N)? X", false)]
    {
        let mut s = Session::start(learned.clone(), job(&values()), Mode::OldPc, walk(), &recorded).unwrap();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::IsRight);
        let screen = with_words(&old.screen(), 23, 14, &format!("{body:<66}"));
        let action = settled(&mut s, &screen);
        if allowed {
            assert_eq!(key(&action), Some(enter()));
        } else {
            assert!(matches!(action, Action::NeedsPerson(Stop { why: Why::UnknownQuestion, save_was_pressed: false, .. })), "{action:?}");
        }
    }
}

#[test]
fn navigation_questions_also_need_a_line() {
    let mut m = map();
    m.path_keys[0].wait_for = Some("Open?".into());
    let reason = Session::start(m.clone(), job(&values()), Mode::OldPc, walk(), &pictures()).err();
    assert!(matches!(reason, Some(Refused::Map(why)) if why.contains("line") && why.contains("Open?")));
    m.path_keys[0].line = Some(contract::QuestionLine { row: 20, col: 0, width: 80, text: "Open? Y/N".into() });
    for (label, allowed) in [("Open? Y/N", true), ("Open? N/Y", false)] {
        let on_menu = |label: &str| with_words(&Program::new().screen(), 20, 0, &format!("{label:<80}"));
        let recorded = pictures_with(Moment::Way(0), &on_menu("Open? Y/N"));
        let mut s = Session::start(m.clone(), job(&values()), Mode::OldPc, walk(), &recorded).unwrap();
        let menu = on_menu(label);
        assert_eq!(key(&settled(&mut s, &menu)), allowed.then(enter));
    }
}
