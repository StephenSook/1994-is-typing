//! Whole jobs from the first menu to the end, and what the driver does with every map of this repo.
#![allow(clippy::unwrap_used)]
mod old;

use contract::{FormMap, Job, Key, KeyStep, NamedKey, Phase, Vals};
use driver::{Action, BEGIN, Driver, step};
use old::*;

/// Every page and key of the recorded save.
fn recorded_save() -> Vec<(u64, Action)> {
    let mut path = vec![(0, Action::Key(ENTER))];
    path.extend(to_the_save_question());
    path.extend(to_the_file_check());
    path.extend([(13416, Action::Key(ENTER)), (14545, Action::Key(text("23"))), (15158, Action::Key(ENTER))]);
    path
}

/// The recorded save at its own pace: every page in between is shown for as long as it stood on the real screen.
#[test]
fn whole_recorded_save_from_menu_to_verified() {
    let map = map("sccv");
    let mut w = Watch::new(map.clone(), job(&map, &vals(SCCV)), Some("23"));
    let mut path = recorded_save();
    path.push((15217, Action::Wait));
    for pair in path.windows(2) {
        let ((at, want), (next, _)) = (&pair[0], &pair[1]);
        assert_eq!(w.until(&recorded(*at)), *want, "at {at} ms");
        // Up to the page of the next key nothing may be pressed, however the program draws on the way.
        for change in moments(*at, *next).windows(2) {
            for _ in 0..(change[1] - change[0]) / LOOK {
                assert_eq!(w.see(&recorded(change[0])), Action::Wait, "between {at} and {next} ms, at {}", change[0]);
            }
        }
    }
    let Action::ScreenVerified(seen) = w.until(&recorded(15217)) else { panic!("not verified") };
    // The receipt of the recorded run was made by other code. It holds the same fields, asked and found.
    let flow: serde_json::Value = serde_json::from_str(&file("packages/contract/recorded/flows/sccv-add-customer.json")).unwrap();
    let receipt = flow["value"].as_array().unwrap().last().unwrap()["receipt"]["fields"].as_array().unwrap().clone();
    assert_eq!(receipt.len(), seen.boxes.len());
    for (told, seen) in receipt.iter().zip(&seen.boxes) {
        assert_eq!((told["key"].as_str(), told["asked"].as_str()), (Some(seen.key.as_str()), Some(seen.shown.as_str())));
    }
}

/// The pure function, without any memory, on the same recorded pages. Then the job holds the number itself.
#[test]
fn step_alone_goes_the_same_way() {
    let map = map("sccv");
    let job = job(&map, &with(&[("code", "23")]));
    let mut phase = BEGIN;
    let mut ask = |at: u64| loop {
        let (action, then) = step(&map, &job, &recorded(at).screen(), phase);
        phase = then;
        if action != Action::Wait {
            return action;
        }
    };
    for (at, want) in recorded_save() {
        assert_eq!(ask(at), want, "at {at} ms");
    }
    assert!(matches!(ask(15217), Action::ScreenVerified(_)));

    // It also quotes a refusal and stops at a strange screen.
    let after = |upto: usize, at: u64| {
        let mut phase = BEGIN;
        for (at, _) in recorded_save().into_iter().take(upto) {
            phase = step(&map, &job, &recorded(at).screen(), phase).1;
        }
        loop {
            match step(&map, &job, &recorded(at).screen(), phase) {
                (Action::Wait, then) => phase = then,
                (end, then) => return (end, then),
            }
        }
    };
    let (Action::Refuse(why), Phase { step: contract::Step::Done, .. }) = after(3, 15217) else { panic!("not refused") };
    assert!(why.ends_with("Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui R"), "{why}");
    assert!(matches!(after(5, 0).0, Action::Unsure(_)));
}

fn sample(program: &str) -> Vals {
    match program {
        "sccv" => vals(SCCV),
        "alankar" => vals(&[
            ("client", "MISC"),
            ("department", ""),
            ("name", "SAMPLE, MARIA MAPLE"),
            ("address", "7 Example Road"),
            ("address2", "Sample Nagar"),
            ("address3", ""),
            ("place", "ADYAR"),
            ("city", "CHENNAI"),
            ("pincode", "600020"),
            ("phone", "044-5550199"),
            ("fax", ""),
            ("about", "FRIEND"),
        ]),
        "camera3" => vals(&[
            ("name", "SAMPLE, MARIA MACIEIRA"),
            ("address", "RUA DO EXEMPLO, 7"),
            ("district", "CENTRO"),
            ("city", "CAMPINAS"),
            ("state", "SP"),
            ("postcode", "13010"),
            ("phone", "5550199"),
            ("cpf", "11122239963"),
            ("id", "1099"),
            ("birthday", "05/06/62"),
            ("person1", ""),
            ("person2", ""),
            ("person3", ""),
            ("person4", ""),
        ]),
        "dhpos" => vals(&[("stock", "900099"), ("description", "SAMPLE NOTE BOARD"), ("tax", "0"), ("price", "4.50"), ("sale", "3.95")]),
        "fluxo" => vals(&[
            ("number", "1001"),
            ("account", "SAMPLE POUPANÇA SÃO JOÃO"),
            ("agency", "101"),
            ("opening", "1234,56"),
            ("now", "987,65"),
            ("since", "05/06/2027"),
        ]),
        _ => Vals::new(),
    }
}

/// Every map in `programs/` is taken, or it is refused with a reason that a person can read. The values are the samples of
/// `programs/_tools/run_map.py`.
#[test]
fn every_real_map_is_taken_or_refused_with_a_reason() {
    let mut taken = Vec::new();
    let folder = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../programs");
    let mut programs: Vec<_> =
        std::fs::read_dir(folder).unwrap().map(|d| d.unwrap()).filter(|d| d.path().join("map.json").is_file()).collect();
    programs.sort_by_key(std::fs::DirEntry::file_name);
    for program in programs {
        let program = program.file_name().into_string().unwrap();
        let map = map(&program);
        match Driver::new(&map, &job(&map, &sample(&program)), (program == "sccv").then_some("23")) {
            Ok(_) => taken.push(program),
            Err(Action::NeedsPerson(why)) => assert!(!why.is_empty() && taken.len() < 5, "{program}: {why}"),
            Err(other) => panic!("{program}: {other:?}"),
        }
    }
    assert_eq!(taken, ["alankar", "camera3", "dhpos", "fluxo", "sccv"]);
}

/// DRAWN screens. A menu that shows the words of a step, or the menu from before when the step has none.
fn menus(w: &mut Watch, steps: &[KeyStep], blank: &Page) {
    let mut menu = blank.clone();
    for (i, s) in steps.iter().enumerate() {
        menu = s.wait_for.as_ref().map_or(menu.clone(), |cue| blank.clone().put(3, 3, cue)).at(21, i as u8);
        assert_eq!(w.until(&menu), Action::Key(s.press.clone()), "key {i}: {:?}", s.wait_for);
    }
}

/// DRAWN screens: from the frozen files to the record, in a program that was just started.
fn opens_again(w: &mut Watch, map: &FormMap, full: &Page, values: &Vals) {
    let blank = Page::drawn(if map.program_id == "fluxo" { "cp850" } else { "cp437" }).at(24, 0);
    assert_eq!(w.until(&blank), Action::Reopen);
    menus(w, &map.start_keys, &blank);
    menus(w, &map.open_row.keys, &blank);
    if let Some(i) = map.boxes.iter().position(|b| b.column == map.key_column && map.open_row.by == contract::OpenBy::Key) {
        let (row, col, _) = map.boxes[i].at;
        let value = &values[&map.boxes[i].key];
        assert_eq!(w.until(&blank.clone().at(row, col)), Action::Key(text(value)));
        assert_eq!(w.until(&blank.clone().put(row.into(), col.into(), value).at(row, col + 1)), Action::Key(ENTER));
    }
    let Action::ScreenVerified(seen) = w.until(full) else { panic!("{} was not verified", map.program_id) };
    for b in seen.boxes {
        assert_eq!(b.shown, values[&b.key], "{} {}", map.program_id, b.key);
    }
}

/// DRAWN screens. The window is where Alankar's own source puts it (MSG_CLS.PRG): over eight boxes, with its title bar
/// on the first of them. The map has no `line` for it.
#[test]
fn window_over_the_boxes_is_answered_by_its_words() {
    let values = sample("alankar");
    let window = |full: &Page, chosen: usize| {
        let mut page = full.clone().at(13, 24);
        let line = "─".repeat(42);
        page = page.put(9, 18, &" ".repeat(44)).put(10, 18, &format!("┌{line}┐")).put(15, 18, &format!("└{line}┘"));
        for row in 11..15 {
            page = page.put(row, 18, &format!("│{}│", " ".repeat(42)));
        }
        page = page.put(9, 18, "- Confirm Changes").put(11, 20, "What is Your Choice");
        page.put(13, 22, "[Change it]  [Save]  [Cancel]").paint(13, [22, 35][chosen], 6, 0x70)
    };
    let esc = Key::Key(NamedKey::Esc);
    let (mut w, full) = drawn_form("alankar", &values);
    let full = full.put(24, 1, "F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu");
    // That footer stood there from the start, in the real program. Here the form is drawn without it, so it is a new word.
    assert!(matches!(w.until(&full), Action::Unsure(_)));

    let (mut w, full) = drawn_form("alankar", &values);
    assert_eq!(w.until(&window(&full, 0)), Action::Key(Key::Key(NamedKey::Right)));
    assert_eq!(w.until(&window(&full, 1)), Action::Key(ENTER));
    assert_eq!(w.until(&full), Action::StartChecking);
    let map = map("alankar");
    let view = full.clone().put(1, 60, "VIEW MODE  ").put(24, 1, "INS-insert").at(24, 0);
    assert_eq!(w.until(&view), Action::Key(esc));
    assert_eq!(w.until(&Page::drawn("cp437").put(3, 3, "ADDRESS BOOK")), Action::CheckFiles);
    opens_again(&mut w, &map, &view, &values);

    // A box beside the window is still read on the screen of the save key.
    let (mut w, full) = drawn_form("alankar", &values);
    let end = w.until(&window(&full.put(8, 14, "SAMPLE, MARIO"), 0));
    assert!(matches!(&end, Action::Unsure(why) if why.contains("name")), "{end:?}");
}

/// DRAWN screens. The cash register has no save question, and it asks about its printer file when it starts.
#[test]
fn register_without_a_save_question() {
    let (map, values) = (map("dhpos"), sample("dhpos"));
    let (mut w, full) = drawn_form("dhpos", &values);
    assert_eq!(w.until(&full.clone().at(4, 60)), Action::Key(Key::Key(NamedKey::Esc)));
    let blank = Page::drawn("cp437");
    assert_eq!(w.until(&blank), Action::StartChecking);
    assert_eq!(w.until(&blank), Action::CheckFiles);
    assert_eq!(w.until(&blank), Action::Reopen);
    assert_eq!(w.until(&blank.clone().put(9, 9, "APRINT6.EXE is running")), Action::Key(ENTER));
    // The rest is the same as for every other program.
    menus(&mut w, &map.start_keys, &blank);
    menus(&mut w, &map.open_row.keys, &blank);
    assert!(matches!(w.until(&full.at(4, 0)), Action::ScreenVerified(_)));
}

/// DRAWN screens. "Open the last one" needs no key, and the account needs its number.
#[test]
fn cash_book_opens_the_account_again() {
    let (map, values) = (map("fluxo"), sample("fluxo"));
    let (mut w, full) = drawn_form("fluxo", &values);
    assert_eq!(w.until(&full.clone().put(22, 2, "Confirma Inclusão ?  SimNao").at(22, 23)), Action::Key(ENTER));
    let again = drawn_empty("fluxo").at(9, 35);
    assert_eq!(w.until(&again), Action::StartChecking);
    assert_eq!(w.until(&again), Action::Key(Key::Key(NamedKey::Esc)));
    let menu = Page::drawn("cp850").put(5, 5, "Fornecedores");
    assert_eq!(w.until(&menu), Action::Key(Key::Key(NamedKey::Esc)));
    assert_eq!(w.until(&menu.at(1, 1)), Action::CheckFiles);
    // The program shows its money in groups when it opens the account. The value has none.
    opens_again(&mut w, &map, &full.put(12, 35, "      1.234,56"), &values);
}

#[test]
fn the_number_of_a_new_record_is_never_invented() {
    let map = map("sccv");
    let start = |values: &Vals, key: Option<&str>| Driver::new(&map, &job(&map, values), key).err();
    let Some(Action::NeedsPerson(why)) = start(&vals(SCCV), None) else { panic!("it began without a number") };
    assert!(why.contains("code"), "{why}");
    assert!(matches!(start(&vals(SCCV), Some("")), Some(Action::Refuse(_))));
    assert!(matches!(start(&vals(SCCV), Some("123456")), Some(Action::Refuse(_))), "six digits in a box for five");
    assert!(matches!(start(&with(&[("code", "24")]), Some("23")), Some(Action::NeedsPerson(_))), "two different numbers");
    assert_eq!(start(&with(&[("code", "23")]), Some("23")), None);
    // Every other box must be in the job, also an empty one.
    let mut short = vals(SCCV);
    short.remove("phone");
    assert!(matches!(start(&short, Some("23")), Some(Action::NeedsPerson(why)) if why.contains("phone")));
}

/// No map says which keys change a record, so nothing is pressed.
#[test]
fn an_edit_and_other_jobs_need_a_person() {
    let map = map("sccv");
    let read = |name: &str| -> Job {
        let example: serde_json::Value = serde_json::from_str(&file(&format!("packages/contract/recorded/requests/{name}.json"))).unwrap();
        serde_json::from_value(example["value"].clone()).unwrap()
    };
    for name in ["edit", "desk", "undo", "restore", "import"] {
        let Err(Action::NeedsPerson(why)) = Driver::new(&map, &read(name), Some("23")) else { panic!("{name} was begun") };
        assert!(!why.is_empty());
    }
}

/// On a shop's own old computer nobody can look into the file, so nothing asks for it. Recorded pages.
#[test]
fn old_computer_has_no_file_check() {
    let map = map("sccv");
    let mut w = Watch::new(map.clone(), job_in("old_pc", &map, &vals(SCCV)), Some("23"));
    let tells = [Action::StartChecking, Action::CheckFiles, Action::Reopen];
    w.walk(&recorded_save().into_iter().filter(|(_, a)| !tells.contains(a)).collect::<Vec<_>>());
    assert!(matches!(w.until(&recorded(15217)), Action::ScreenVerified(_)));

    // The screen must stand still here too. This one changes with every look, and it shows the question all the time.
    let mut w = Watch::new(map.clone(), job_in("old_pc", &map, &vals(SCCV)), Some("23"));
    w.walk(&[(0, Action::Key(ENTER))]);
    w.walk(&to_the_save_question());
    w.walk(&to_the_file_check()[..1]);
    for i in 0..50 {
        assert_eq!(w.see(&recorded(13080).put(2, 2, ["|", "/"][i % 2])), Action::Wait);
    }
}

/// Recorded pages, and a map with one more key after the save key. The record can be there after the first one, so no words of
/// the program are called a refusal any more.
#[test]
fn nothing_is_a_refusal_after_the_save_key() {
    let mut two = map("sccv");
    two.end_keys.push(KeyStep { press: ENTER, wait_for: None, line: None });
    let mut w = Watch::sccv_with(two, &vals(SCCV));
    w.walk(&to_the_save_question());
    w.walk(&to_the_file_check()[..1]);
    let end = w.until(&recorded(12423).put(23, 14, &format!("{:<60}", "Erro de gravacao")));
    assert!(matches!(&end, Action::Unsure(why) if why.contains("Erro de gravacao")), "{end:?}");
}

/// Recorded pages. A key that was lost is not pressed again, and a question that comes back for ever ends.
#[test]
fn no_key_twice_and_no_question_for_ever() {
    let mut w = Watch::sccv();
    w.walk(&to_the_save_question()[..4]);
    let since = w.now;
    let Action::Unsure(_) = w.until(&recorded(2163)) else { panic!("it went on") };
    assert!((8_000..20_000).contains(&(w.now - since)), "{} ms", w.now - since);

    let mut w = Watch::sccv();
    w.walk(&to_the_save_question()[..2]);
    let mut asked = 0;
    loop {
        // The cursor moves each time, so it is a new screen with the same question.
        match w.until(&recorded(1831).at(23, 51 + asked % 2)) {
            Action::Key(_) => asked += 1,
            Action::Unsure(_) => break,
            other => panic!("{other:?}"),
        }
    }
    assert_eq!(asked, 5);
}
