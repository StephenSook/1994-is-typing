//! What a second reader of the driver found. Each test is one way in which it typed, saved or reported wrongly.
#![allow(clippy::unwrap_used)]
mod old;

use contract::{Key, NamedKey, Vals};
use driver::Action;
use old::*;

const RIGHT: Key = Key::Key(NamedKey::Right);

/// The sample of a program with some values changed.
fn sample_with(program: &str, changed: &[(&str, &str)]) -> Vals {
    let mut values = sample(program);
    values.extend(vals(changed));
    values
}

fn unsure(end: &Action, words: &str) {
    assert!(matches!(end, Action::Unsure(why) if why.contains(words)), "{words}: {end:?}");
}

/// The real form of Alankar with DRAWN values and windows. Its last box is full, so the question comes before anybody read it.
#[test]
fn a_box_that_nobody_read_is_never_saved() {
    let values = sample_with("alankar", &[("about", "HEADOFFICE")]);
    let run = |page: &dyn Fn(Page) -> Page| {
        let (mut w, full) = drawn_form("alankar", &values);
        w.until(&page(full))
    };
    assert_eq!(run(&|full| save_window(&full, 0)), Action::Key(RIGHT));
    unsure(&run(&|full| save_window(&full.put(16, 34, "HEADOFFICF"), 0)), "about");
    // The window itself lies over the box that nobody read.
    unsure(&run(&|full| window(&full, (12, 18), 44, "- Confirm Changes", &["What is Your Choice", "", "[Save]", ""])), "");
    // The same with the box in the middle of the window, where no edge of it is missing.
    let over = |full: Page| window(&full, (14, 18), 44, "- Confirm Changes", &["What is Your Choice", "[Save]", ""]).at(17, 24);
    unsure(&run(&|full| over(full)), "about");
    // A box that was read right is let off only when the window hides what changed in it.
    unsure(&run(&|full| save_window(&full.put(11, 70, "X"), 0)), "place");
}

/// The same form. A message on line 2 and the window are two areas, and the name between them belongs to neither.
#[test]
fn two_changes_are_not_one_window() {
    let (mut w, full) = drawn_form("alankar", &sample("alankar"));
    unsure(&w.until(&save_window(&full.clone().put(8, 14, "SAMPLE, MARIO").put(1, 30, "Disk full"), 0)), "");
    let (mut w, _) = drawn_form("alankar", &sample("alankar"));
    unsure(&w.until(&save_window(&full.clone().put(1, 30, "Disk full"), 0)), "Disk full");
    // Words without a frame are one line. What stands below them is not part of the question.
    let (mut w, _) = drawn_form("alankar", &sample("alankar"));
    unsure(&w.until(&full.clone().put(18, 30, "[Save]  [Cancel]").put(19, 30, "Disk full")), "Disk full");
    let (mut w, _) = drawn_form("alankar", &sample("alankar"));
    assert_eq!(w.until(&full.put(18, 30, "[Save]  [Cancel]")), Action::Key(RIGHT));
}

/// SCCV up to the key that leaves, for a customer who is in a group.
fn saved_member() -> Watch {
    let mut w = Watch::sccv_with(map("sccv"), &with(&[("group", "S")]));
    let mut path = to_the_save_question();
    path.pop();
    w.walk(&path);
    assert_eq!(w.until(&recorded(11961)), Action::Key(text("S")));
    assert_eq!(w.until(&recorded(12423).put(16, 64, "S")), Action::Key(text("S")));
    let more = recorded(13080).put(16, 64, "S");
    assert_eq!(w.until(&more), Action::StartChecking);
    assert_eq!(w.until(&more), Action::Key(text("N")));
    w
}

/// Recorded menu, with the next form of SCCV DRAWN over it from its source (CVMTCON.PRG). The menu bar with "Clientes" stays on
/// every screen of this program, so the word alone does not prove the menu.
#[test]
fn files_are_checked_only_at_a_screen_that_we_know() {
    let mut next = recorded(13416).put(7, 27, "C o n s o r c i o s").put(10, 11, "Codigo do Cliente:").at(10, 30);
    next = next.put(11, 11, "Nome.............:").put(23, 19, "<ESC>-Retorna ; <ENTER>-Tabela de codigos");
    unsure(&saved_member().until(&next), "the form did not close");
    unsure(&saved_member().until(&recorded(13416).put(12, 30, "Disco cheio")), "the form did not close");
    assert_eq!(saved_member().until(&recorded(13416)), Action::CheckFiles);

    // The cash register shows something after Esc, and it is not its menu. DRAWN.
    let left = || {
        let (mut w, full) = drawn_form("dhpos", &sample("dhpos"));
        assert_eq!(w.until(&full.at(4, 60)), Action::Key(Key::Key(NamedKey::Esc)));
        let gone = menu("dhpos", "Runtime error 61");
        assert_eq!(w.until(&gone), Action::StartChecking);
        (w, gone)
    };
    // The words of the menu on a screen that still has the form's title, or still has every value.
    let words = |page: Page| page.put(9, 9, "3. File Maintenance").at(9, 9);
    unsure(&left().0.until(&words(drawn_empty("dhpos"))), "");
    let (mut w, full) = drawn_form("camera3", &sample("camera3"));
    let save = full.put(23, 2, "Escolha a Opção :  Confirmar   Modificar   Abandonar").at(23, 21);
    assert_eq!(w.until(&save), Action::Key(ENTER));
    let again = drawn_empty("camera3").put(18, 9, "Cadastramento");
    assert_eq!(w.until(&again), Action::StartChecking);
    unsure(&w.until(&again), "the form did not close");
    let (_, full) = drawn_form("dhpos", &sample("dhpos"));
    unsure(&left().0.until(&words(full.put(1, 0, &" ".repeat(80)))), "the form did not close");
    let (mut w, gone) = left();
    unsure(&w.until(&gone), "the form did not close");
    assert_eq!(left().0.until(&menu("dhpos", "File Maintenance").put(9, 9, "1. Sales")), Action::CheckFiles);
}

/// DRAWN list of the cash register. The line and the list are masked in its map, so the print of the form is right here too.
#[test]
fn nothing_is_typed_over_another_record() {
    let (mut w, page) = drawn_start("cloud", "dhpos", &sample("dhpos"));
    let taken = page.clone().put(4, 0, "12345").put(4, 15, "BIRTHDAY CARD").put(4, 40, "1").put(4, 47, "2.50").put(4, 55, "0.00").at(4, 13);
    // It may still be drawing, so it gets some time before the end.
    for _ in 0..50 {
        assert_eq!(w.see(&taken), Action::Wait);
    }
    unsure(&w.until(&taken), "not empty");
    // The zeros of an empty number are nothing.
    let (mut w, _) = drawn_start("cloud", "dhpos", &sample("dhpos"));
    assert_eq!(w.until(&page.put(4, 41, "0").put(4, 47, "0.00").at(4, 13)), Action::Key(text("900099")));
}

/// DRAWN menus and list of the cash register. Some keys of its map have no words to wait for, so they follow the first change,
/// and the whole lines are masked.
#[test]
fn only_a_real_change_lets_the_next_key_go() {
    let waits = |w: &mut Watch, page: &Page| (0..50).for_each(|_| assert_eq!(w.see(page), Action::Wait));
    let keys = map("dhpos").path_keys;
    let mut w = Watch::new(map("dhpos"), job(&map("dhpos"), &sample("dhpos")), None);
    let main = menu("dhpos", "File Maintenance").put(0, 60, "12:30:10");
    assert_eq!(w.until(&main), Action::Key(keys[0].press.clone()));
    waits(&mut w, &main.clone().put(0, 60, "12:30:11"));
    // A menu on the same lines is a real change.
    assert_eq!(w.until(&main.put(3, 3, "3 chosen        ")), Action::Key(keys[1].press.clone()));
    for i in [2, 3] {
        assert_eq!(w.until(&menu("dhpos", "Vendor list").at(20, i as u8)), Action::Key(keys[i].press.clone()));
    }
    let list = drawn_empty("dhpos").put(4, 0, "12345").at(4, 13);
    assert_eq!(w.until(&list), Action::Key(keys[4].press.clone()));
    // Behind the form the list may still be drawing. The line with the boxes is the one that counts.
    waits(&mut w, &list.clone().put(8, 0, "OTHER THINGS"));
    assert_eq!(w.until(&list.put(4, 0, "67890")), Action::Key(keys[5].press.clone()));
}

/// The real form of the cash book with DRAWN values. It proposes the next account number by itself (CADBAN.PRG).
#[test]
fn only_a_proposed_number_may_stand_in_an_empty_form() {
    let begin = |page: &dyn Fn(Page) -> Page| {
        let (mut w, form) = drawn_start("cloud", "fluxo", &sample("fluxo"));
        w.until(&page(form))
    };
    assert_eq!(begin(&|form| form.put(9, 35, "         8")), Action::Key(text("1001")));
    unsure(&begin(&|form| form.put(9, 35, "         8").put(10, 35, "BANCO")), "account");
    unsure(&begin(&|form| form.put(9, 35, "      8 OK")), "number");
    // It proposes a number in the key box and in no other one.
    unsure(&begin(&|form| form.put(11, 35, "    7")), "agency");
}

/// DRAWN. The time of the cash register is on a line that its map masks from end to end.
#[test]
fn a_clock_on_a_masked_line_is_no_answer_to_a_key() {
    let (mut w, page) = drawn_start("cloud", "dhpos", &sample("dhpos"));
    assert_eq!(w.until(&page), Action::Key(text("900099")));
    for second in 10..14 {
        let ticking = page.clone().put(0, 60, &format!("12:30:{second}"));
        for _ in 0..50 {
            assert_eq!(w.see(&ticking), Action::Wait);
        }
    }
    assert_eq!(w.until(&page.put(4, 0, "900099").at(4, 6)), Action::Key(ENTER));
}

/// Recorded form of the second opening, with values DRAWN into it before the number was typed.
#[test]
fn left_over_values_are_no_proof() {
    let reopened = || {
        let mut w = Watch::sccv();
        w.walk(&to_the_save_question());
        w.walk(&to_the_file_check());
        w.walk(&[(13416, Action::Key(ENTER))]);
        w
    };
    // Everything stands there but the number.
    let code = map("sccv").boxes[0].at;
    let left = recorded(15217).put(8, 22, "    0").at(code.0, code.1);
    unsure(&reopened().until(&left), "before its key was typed");
    // The program may still be drawing.
    let mut w = reopened();
    for _ in 0..50 {
        assert_eq!(w.see(&left), Action::Wait);
    }
    assert_eq!(w.until(&recorded(14545)), Action::Key(text("23")));
    // The number alone is typed. Enter follows whatever the other boxes show by now.
    assert_eq!(w.until(&recorded(15217).at(8, 26)), Action::Key(ENTER));
    for _ in 0..100 {
        assert_eq!(w.see(&recorded(15217).at(8, 26)), Action::Wait);
    }
    assert!(matches!(w.until(&recorded(15217)), Action::ScreenVerified(_)));
    // The same screen for ever is no proof, though every value stands there.
    let mut w = reopened();
    assert_eq!(w.until(&recorded(14545)), Action::Key(text("23")));
    assert_eq!(w.until(&recorded(15217).at(8, 26)), Action::Key(ENTER));
    unsure(&w.until(&recorded(15217).at(8, 26)), "did not react");
}

/// The real form of Alankar with DRAWN values. To find a record, the map itself types MISC into another box first.
#[test]
fn what_the_map_types_at_reopening_is_not_left_over() {
    let values = sample("alankar");
    let (mut w, full) = drawn_form("alankar", &values);
    assert_eq!(w.until(&save_window(&full, 0)), Action::Key(RIGHT));
    assert_eq!(w.until(&save_window(&full, 1)), Action::Key(ENTER));
    assert_eq!(w.until(&menu("alankar", "INS-insert")), Action::StartChecking);
    assert_eq!(w.until(&menu("alankar", "INS-insert")), Action::Key(Key::Key(NamedKey::Esc)));
    let main = menu("alankar", "ADDRESS BOOK");
    assert_eq!(w.until(&main), Action::CheckFiles);
    assert_eq!(w.until(&main), Action::Reopen);
    let mut at = main;
    for (i, s) in map("alankar").open_row.keys.iter().enumerate() {
        at = s.wait_for.as_ref().map_or(at, |cue| menu("alankar", cue)).at(20, i as u8);
        assert_eq!(w.until(&at), Action::Key(s.press.clone()));
    }
    let form = drawn_empty("alankar").put(1, 60, "SELECT MODE").put(6, 18, "MISC").at(8, 14);
    assert_eq!(w.until(&form), Action::Key(text("SAMPLE, MARIA MAPLE")));
}

/// Recorded pages, and a map with a key that leaves the form once more. The menu does not react to it.
#[test]
fn a_step_is_no_end_when_the_last_key_changed_nothing() {
    let mut extra = map("sccv");
    let esc = Key::Key(NamedKey::Esc);
    extra.leave_keys.push(contract::KeyStep { press: esc.clone(), wait_for: Some("Clientes".into()), line: None });
    let mut w = Watch::sccv_with(extra, &vals(SCCV));
    w.walk(&to_the_save_question());
    w.walk(&to_the_file_check()[..3]);
    w.walk(&[(13416, Action::Key(esc)), (13416, Action::CheckFiles), (13416, Action::Reopen), (0, Action::Key(ENTER))]);
    w.walk(&[(14545, Action::Key(text("23"))), (15158, Action::Key(ENTER))]);
    assert!(matches!(w.until(&recorded(15217)), Action::ScreenVerified(_)));
}

/// DRAWN list of the cash register, which writes each box at once and asks nothing before it saves.
#[test]
fn a_program_that_saves_at_once_never_refuses() {
    let values = sample("dhpos");
    let (mut w, mut page) = drawn_start("old_pc", "dhpos", &values);
    for (key, at) in [("stock", (4, 0)), ("description", (4, 15)), ("tax", (4, 40)), ("price", (4, 44))] {
        page = page.at(at.0, at.1);
        assert_eq!(w.until(&page), Action::Key(text(&values[key])));
        page = page.put(at.0.into(), at.1.into(), &values[key]).at(at.0, at.1 + 1);
        assert_eq!(w.until(&page), Action::Key(ENTER));
    }
    // The price does not let the cursor go. Stock number and description are in the file already.
    unsure(&w.until(&page), "price");

    // The last box does not let it go either. Esc is the save key here, and it would leave a half written line.
    let (mut w, full) = drawn_form("dhpos", &values);
    for _ in 0..100 {
        assert_eq!(w.see(&full), Action::Wait);
    }
    // Something moved, and the cursor is in the last box still.
    unsure(&w.until(&full.clone().at(4, 52)), "sale");
    let (mut w, _) = drawn_form("dhpos", &values);
    assert_eq!(w.until(&full.at(4, 60)), Action::Key(Key::Key(NamedKey::Esc)));
}

fn reason(end: &Action) -> String {
    match end {
        Action::Refuse(why) | Action::Unsure(why) | Action::NeedsPerson(why) => why.to_lowercase(),
        other => panic!("no end: {other:?}"),
    }
}

/// The real form of Alankar with DRAWN windows. Danger is what the window says, and not what a person typed beside it.
#[test]
fn only_the_window_can_be_dangerous() {
    let values = sample_with("alankar", &[("address", "Post Office Road"), ("name", "ERASE, MARIA"), ("phone", "erase")]);
    let (mut w, full) = drawn_form("alankar", &values);
    assert_eq!(w.until(&save_window(&full, 0)), Action::Key(RIGHT));
    // The same words inside the window, over boxes that were read right.
    let (mut w, _) = drawn_form("alankar", &values);
    let end = w.until(&window(&full, (9, 18), 44, "- Confirm", &["Delete ERASE, MARIA ?", "", "[Save]  [Cancel]", ""]));
    assert!(reason(&end).contains("delete ... ?"), "{end:?}");
    for words in ["Delete this record ?", "Post it now ?"] {
        let (mut w, _) = drawn_form("alankar", &values);
        let end = w.until(&window(&full, (9, 18), 44, "- Confirm", &[words, "", "[Save]  [Cancel]", ""]));
        assert!(matches!(&end, Action::NeedsPerson(why) if why.contains(words)), "{end:?}");
        assert!(!reason(&end).contains("office") && !reason(&end).contains("maria"), "{end:?}");
    }
}

/// Recorded pages at the wrong moment, the same pages moved up by one line, and a DRAWN question that says the name.
#[test]
fn no_reason_holds_what_a_person_typed() {
    let values: Vec<String> = SCCV.iter().map(|(_, v)| v.to_lowercase()).filter(|v| v.len() > 2).collect();
    let clean = |end: &Action| {
        let why = reason(end);
        for part in values.iter().map(String::as_str).chain(["maria", "macieira", "exemplo", "01955", "111222"]) {
            assert!(!why.contains(part), "{part}: {why}");
        }
    };
    let path = to_the_save_question();
    for upto in [5, 10, path.len()] {
        for at in [12423, 15217, 9269, 1831] {
            for lines in [0, 1] {
                let mut w = Watch::sccv();
                w.walk(&path[..upto]);
                let action = w.until(&recorded(at).up(lines));
                if !matches!(action, Action::Key(_)) {
                    clean(&action);
                }
            }
        }
        let mut w = Watch::sccv();
        w.walk(&path[..upto]);
        let end = w.until(&recorded(path[upto - 1].0).put(23, 14, "SAMPLE, MARIA MACIEIRA (0019)555-0199 ja existe. Outro (S/N)?"));
        clean(&end);
        assert!(reason(&end).contains("ja existe. outro (s/n)?"), "{end:?}");
    }
}

/// Recorded pages. A slow computer shows the form for a while, and then it draws the question letter by letter.
#[test]
fn a_half_drawn_question_gets_its_time() {
    let mut w = Watch::sccv();
    w.walk(&to_the_save_question()[..2]);
    // More than a second in which nothing is wrong: the program looks for the number in its book.
    let searching = recorded(1605).at(24, 0);
    for _ in 0..150 {
        assert_eq!(w.see(&searching), Action::Wait);
    }
    // Half of the question, with the cursor behind it. It stands still for a moment.
    let half = recorded(1831).put(23, 27, &" ".repeat(40)).at(23, 27);
    for _ in 0..15 {
        assert_eq!(w.see(&half), Action::Wait);
    }
    assert_eq!(w.until(&recorded(1831)), Action::Key(text("S")));

    // Two wrong screens in turns do not keep it for ever.
    let mut w = Watch::sccv();
    w.walk(&to_the_save_question()[..2]);
    let since = w.now;
    let other = half.clone().put(23, 15, "ada").at(23, 27);
    let mut end = Action::Wait;
    for i in 0..5_000 {
        end = w.see(if i / 20 % 2 == 0 { &half } else { &other });
        if end != Action::Wait {
            break;
        }
    }
    assert!(matches!(end, Action::Refuse(_)) && (8_000..40_000).contains(&(w.now - since)), "{end:?} {}", w.now - since);
}

/// DRAWN list of the cash register. Its empty line shows zeros, and a zero typed over a zero changes nothing.
#[test]
fn a_value_that_stood_there_already_is_taken() {
    let values = sample_with("dhpos", &[("tax", "0"), ("price", "0.00"), ("sale", "3.95")]);
    let (mut w, mut page) = drawn_start("cloud", "dhpos", &values);
    page = page.put(4, 40, "  0").put(4, 47, "0.00").put(4, 55, "0.00").at(4, 13);
    assert_eq!(w.until(&page), Action::Key(text("900099")));
    page = page.put(4, 0, "900099");
    assert_eq!(w.until(&page), Action::Key(ENTER));
    page = page.at(4, 15);
    assert_eq!(w.until(&page), Action::Key(text("SAMPLE NOTE BOARD")));
    page = page.put(4, 15, "SAMPLE NOTE BOARD");
    assert_eq!(w.until(&page), Action::Key(ENTER));
    for (row, col) in [(4, 42), (4, 50)] {
        page = page.at(row, col);
        assert!(matches!(w.until(&page), Action::Key(Key::Text(_))));
        let since = w.now;
        assert_eq!(w.until(&page), Action::Key(ENTER), "the box shows it already");
        assert!(w.now - since < 1_000);
    }
    // Enter is no text. After it something must move.
    for _ in 0..100 {
        assert_eq!(w.see(&page), Action::Wait);
    }
}

/// The real form of the cash book with DRAWN values. For a number that exists it shows that account and waits for any key, with
/// the cursor right behind the last box (CADBAN.PRG).
#[test]
fn a_number_that_exists_is_not_taken() {
    let (number, other) = (sample("fluxo")["number"].clone(), |page: Page| {
        page.put(10, 35, "BANCO DO EXEMPLO").put(11, 35, "  7").put(12, 35, "         10,00").put(14, 35, "01/02/2026").at(14, 45)
    });
    let typed = || {
        let (mut w, form) = drawn_start("cloud", "fluxo", &sample("fluxo"));
        assert_eq!(w.until(&form), Action::Key(text(&number)));
        let form = form.put(9, 35, "      1001");
        assert_eq!(w.until(&form), Action::Key(ENTER));
        (w, form)
    };
    let (mut w, form) = typed();
    let end = w.until(&other(form));
    assert!(matches!(&end, Action::Refuse(why) if why.contains("does not take the value in the box 'number'")), "{end:?}");
    assert!(!reason(&end).contains("banco do exemplo"));
    // What stands in a box can be about another person. It is never told, also when the program writes beside it.
    let (mut w, form) = typed();
    let end = w.until(&other(form).put(10, 2, "Erro"));
    assert!(reason(&end).contains("erro") && !reason(&end).contains("banco do exemplo"), "{end:?}");
    // Only numbers stand there. Some programs fill those by themselves, so this is no sure refusal.
    let (mut w, form) = typed();
    unsure(&w.until(&form.put(11, 35, "  7").at(14, 45)), "does not take the value in the box 'number'");
}

/// Maps with one more answer. No screen: such a map is refused before the first key.
#[test]
fn a_map_never_says_yes_to_writing_over_or_printing() {
    let start = |words: &str, press: Key| {
        let mut bad = map("sccv");
        bad.after_save_answers.push(contract::Answer { when_shown: words.to_owned(), press: vec![press], line: None });
        driver::Driver::new(&bad, &job(&bad, &vals(SCCV)), Some("23")).err()
    };
    for words in [
        "Overwrite the old record (Y/N)?",
        "Replace it (Y/N)?",
        "Substituir (S/N)?",
        "Sobrescrever",
        "Void this sale",
        "Encerrar o dia",
        "Datensatz überschreiben",
        "End of day",
        "Écraser la fiche",
        "Anular la venta",
        "Print the receipt (Y/N)",
        "Imprimir recibo",
    ] {
        assert!(matches!(start(words, text("Y")), Some(Action::NeedsPerson(_))), "{words}");
    }
    assert_eq!(start("Print the receipt (Y/N)", text("N")), None);
    assert_eq!(start("Cancel the trip or go on", text("N")), None);
}

/// The real form of Alankar with a DRAWN window. The map knows a part of its words, and the window is about the printer.
#[test]
fn a_window_about_the_printer_is_answered_no() {
    let (mut w, full) = drawn_form("alankar", &sample("alankar"));
    let end = w.until(&window(&full, (9, 18), 44, "- Notice", &["Receipt is not found", "Print a new one ?", "", ""]));
    assert!(matches!(&end, Action::NeedsPerson(why) if why.contains("printer")), "{end:?}");
}

/// Recorded pages, with 25 empty lines DRAWN below the form, and then the same page without them.
#[test]
fn a_screen_with_fewer_lines_is_unsure() {
    let mut long = map("sccv");
    let tall = |page: &Page| page.tall();
    let holes: Vec<_> = long.boxes.iter().map(|b| b.at).chain(long.masked_cells.iter().copied()).collect();
    long.screen_print = text::raw_hex(&tall(&recorded(699)).print(&holes));
    let mut w = Watch::sccv_with(long, &vals(SCCV));
    assert_eq!(w.show(&tall(&recorded(699))), Action::Key(text("23")));
    unsure(&w.until(&recorded(1605)), "does not know");
}

/// A stored step can be from another map or from a broken file. Every one ends, and none breaks the program.
#[test]
fn a_stored_step_that_does_not_fit_is_unsure() {
    use contract::{Phase, Step};
    use driver::step;
    let steps = [
        Step::Start,
        Step::Path,
        Step::Form,
        Step::Fill,
        Step::Review,
        Step::Save,
        Step::Answer,
        Step::Leave,
        Step::File,
        Step::Reopen,
        Step::Compare,
        Step::Done,
    ];
    for program in ["sccv", "alankar", "camera3", "dhpos", "fluxo"] {
        let map = map(program);
        let mut values = sample(program);
        if program == "sccv" {
            values.extend(vals(&[("code", "23")]));
        }
        let job = job(&map, &values);
        let form = drawn_empty(program);
        let screens = [form.screen(), form.tall(), form.at(255, 255).screen(), recorded(12423).screen()];
        for now in steps {
            for at in [0, 1, 2, 7, 64, 999, 1_000, 5_001, 999_999, 5_000_000, 6_000_000, u32::MAX] {
                for tries in [0, 99, 100, u32::MAX] {
                    for screen in &screens {
                        let (action, _) = step(&map, &job, screen, Phase { step: now, at, tries });
                        if at > 6_000_000 && now != Step::Done {
                            unsure(&action, "stored step");
                        }
                    }
                }
            }
        }
        let far = Phase { step: Step::Save, at: map.end_keys.len() as u32 + 1, tries: 0 };
        unsure(&step(&map, &job, &screens[0], far).0, "stored step");
    }
}

/// Real forms with DRAWN noise: words, frames and single bytes at places that change with every round. No page breaks the
/// driver, and no page with a wrong name gets the save key.
#[test]
fn noise_on_the_form_breaks_nothing() {
    let mut seed = 7u32;
    let mut next = |below: usize| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) as usize % below
    };
    let words = ["[Save]", "is not found", "F6 Delete", "<E>", "┌──┐", "│", "INS-insert", "Post (Y/N)?", "E", "   ", "[", "3.)"];
    for program in ["alankar", "fluxo", "dhpos"] {
        for _ in 0..60 {
            let (mut w, full) = drawn_form(program, &sample(program));
            let (row, col, _) =
                map(program).boxes.iter().find(|b| ["name", "account", "description"].contains(&b.key.as_str())).unwrap().at;
            let mut page = full.put(row.into(), col.into(), "X");
            for _ in 0..1 + next(8) {
                let word = words[next(words.len())];
                page = page.put(next(25), next(80 - word.chars().count()), word).paint(next(25), next(40), 40, next(256) as u8);
            }
            page = page.put(row.into(), col.into(), "X").at(next(25) as u8, next(80) as u8);
            let action = w.until(&page);
            assert!(!matches!(action, Action::Key(_)), "{program}: {action:?}");
        }
    }
}

/// DRAWN list of the cash register. While a value goes in, it fills the free part of the box with the sign of byte 0x16:
/// `▬▬▬▬▬▬▬▬100077`. That was seen in the running program.
#[test]
fn fill_signs_around_a_value_are_blanks() {
    let values = sample_with("dhpos", &[("stock", "100077")]);
    let start = || {
        let (mut w, page) = drawn_start("cloud", "dhpos", &values);
        // The box can be filled before the first letter too.
        let page = page.fill(4, 0, 14, 0x16).at(4, 13);
        assert_eq!(w.until(&page), Action::Key(text("100077")));
        (w, page)
    };
    let (mut w, page) = start();
    assert_eq!(w.until(&page.put(4, 8, "100077")), Action::Key(ENTER));
    // A frame can stand there instead. It is no letter either.
    let (mut w, page) = start();
    assert_eq!(w.until(&page.put(4, 0, "────────100077")), Action::Key(ENTER));
    // Another number is still another number, and a sign between its digits is no blank.
    for wrong in ["10077", "100077▬100", "100▬077", "1000▒77"] {
        let (mut w, page) = start();
        let page = match wrong.find('▬') {
            Some(at) => page.put(4, 4, &wrong.replace('▬', " ")).fill(4, 4 + at, 1, 0x16),
            None => page.put(4, 4, wrong).put(4, 4 + wrong.chars().count(), "  "),
        };
        unsure(&w.until(&page), "stock");
    }
    // The same where the value has a blank.
    let (mut w, page) = start();
    let page = page.put(4, 8, "100077");
    assert_eq!(w.until(&page), Action::Key(ENTER));
    let page = page.at(4, 15);
    assert_eq!(w.until(&page), Action::Key(text("SAMPLE NOTE BOARD")));
    unsure(&w.until(&page.put(4, 15, "SAMPLE NOTE BOARD").fill(4, 21, 1, 0x16)), "description");
    // A frame in a box at the start can be a window over the list, so nothing is typed.
    let (mut w, page) = drawn_start("cloud", "dhpos", &values);
    unsure(&w.until(&page.put(4, 0, "──────────────")), "not empty");
}

/// The real form of Alankar with a DRAWN window: a Save button, and words about the printer.
#[test]
fn a_save_question_about_the_printer_is_for_a_person() {
    let (mut w, full) = drawn_form("alankar", &sample("alankar"));
    let end = w.until(&window(&full, (9, 18), 44, "- Notice", &["Print a receipt?", "", "[Save]   [Cancel]", ""]));
    assert!(matches!(&end, Action::NeedsPerson(why) if why.contains("printer")), "{end:?}");
}

/// The recorded page of the opened record, with a question DRAWN on its message line. Every value stands there.
#[test]
fn values_beside_an_open_question_are_no_proof() {
    let on = |row, words: &str| recorded(15217).put(row, 12, &format!("{words:<66}"));
    let cases = [
        (on(23, "Cliente nao cadastrado. Inclui? S/N"), "asks something"),
        // Below the line that always stands there.
        (on(24, "Cliente nao cadastrado. Inclui? S/N"), "asks something"),
        (on(23, "Codigo novo! Deseja cadastrar <S>im <N>ao S"), "does not find the new record"),
        (recorded(15217), ""),
    ];
    for (page, why) in cases {
        let mut w = Watch::sccv();
        w.walk(&to_the_save_question());
        w.walk(&to_the_file_check());
        w.walk(&[(13416, Action::Key(ENTER))]);
        assert_eq!(w.until(&recorded(14545)), Action::Key(text("23")));
        assert_eq!(w.until(&recorded(15217).at(8, 26)), Action::Key(ENTER));
        if why.is_empty() {
            assert!(matches!(w.until(&page), Action::ScreenVerified(_)));
        } else {
            unsure(&w.until(&page), why);
        }
    }
}
