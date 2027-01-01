//! Which key may go in on which screen. The screens are drawn here. None is copied from a program.

use finder::learn::keys::{Filled, Open, Press, Yes, allowed};
use finder::learn::look::{Around, At, Frame, Under};
use finder::learn::place::Form;
use finder::learn::private::Private;

fn table() -> text::Table {
    text::Table::by_name("cp437").expect("cp437")
}

/// A screen of 25 lines in one colour, with the cursor in the corner.
fn screen(lines: &[(usize, usize, &str)]) -> Frame {
    let t = table();
    let mut f = Frame { rows: 25, cursor: (24, 79), cells: vec![32; 2000], colours: vec![7; 2000] };
    for (row, col, words) in lines {
        for (i, c) in words.chars().enumerate() {
            f.cells[row * 80 + col + i] = t.byte(c).or((0..32).find(|b| t.picture(*b) == Some(c))).expect("a letter or a sign of cp437");
        }
        if let Some(at) = words.find("/N)").or(words.find("/E)")) {
            f.cursor = (*row, col + words[..at].chars().count() + 4);
        }
    }
    f
}

fn key(name: &str) -> Press {
    Press::Key(name.into())
}

/// What a person would be asked about this screen. Nobody allowed anything.
fn open(f: &Frame, around: &Around) -> Open {
    let around = Around { yes: vec![], ..around.clone() };
    *allowed(f, &table(), &key("F9"), &around, &Form::default(), None).expect_err("nobody allowed it")
}

/// The same with the cursor in this box of a form that opened like `empty`.
fn open_in(f: &Frame, around: &Around, empty: &Frame, at: Option<At>) -> Open {
    let form = Form { opened: vec![empty.clone()], ..Form::default() };
    *allowed(f, &table(), &key("F9"), around, &form, at).expect_err("nobody allowed it")
}

fn named(f: &Frame, since: &[&Frame]) -> String {
    open(f, &Around { since: since.iter().map(|f| (*f).clone()).collect(), ..Around::default() }).screen
}

/// The one list of the keys that are free. Every other key of the hands, and every letter as a command, needs its own yes, also on an
/// empty screen without a word.
#[test]
fn only_the_keys_that_move_the_cursor_are_free() {
    let free: Vec<&str> = KEYS.iter().filter(|k| key(k).free()).copied().collect();
    assert_eq!(free, ["Tab", "Up", "Down", "Left", "Right"]);
    assert!(!Press::Command('S').free() && !Press::Typed('S').free());
    for f in [screen(&[]), screen(&[(5, 5, "New record"), (23, 2, "F2=Save")])] {
        for press in KEYS.iter().map(|k| key(k)).chain([Press::Command('S')]) {
            assert!(allowed(&f, &table(), &press, &Around::default(), &Form::default(), None).is_err(), "{press:?}");
        }
    }
}

/// One yes is for one key on one screen.
#[test]
fn a_yes_is_for_one_key_on_one_screen() {
    let f = screen(&[(5, 5, "Void all boats"), (23, 2, "F2=Save")]);
    let yes = |k: &str| vec![Yes { screen: open(&f, &Around::default()).screen, key: k.into(), clocks: vec![] }];
    let may =
        |f: &Frame, press: Press, yes| allowed(f, &table(), &press, &Around { yes, ..Around::default() }, &Form::default(), None).is_ok();
    assert!(may(&f, key("F2"), yes("F2")));
    assert!(!may(&f, key("F3"), yes("F2")) && !may(&f, Press::Command('F'), yes("F2")));
    assert!(may(&f, Press::Command('V'), yes("=V")) && !may(&f, Press::Command('v'), yes("=V")));
    assert!(!may(&screen(&[(5, 5, "Void all boats"), (23, 2, "F2=Safe")]), key("F2"), yes("F2")), "another word");
    assert!(!may(&f, key("F2"), vec![Yes { screen: String::new(), key: "F2".into(), clocks: vec![] }]), "a yes without a screen");
}

/// The words of a screen decide nothing. They only make the question louder.
#[test]
fn a_dangerous_word_stands_in_the_question() {
    let says = |line| open(&screen(&[(23, 2, line)]), &Around::default()).labels;
    assert_eq!(says("F7-select DEL-delete"), ["DEL-delete"]);
    assert!(says("Poistetaanko kaikki").is_empty(), "nobody knows all words, so the question comes all the same");
}

/// No other cell may hide: one changed letter or colour anywhere, or another place of the cursor, is another screen. Only the places of a
/// box that shows our text and the digits of a clock that was seen going on are left out.
#[test]
fn nothing_else_differs_without_a_new_question() {
    let empty = form_with(["", "", ""]);
    let filled = |texts: [&str; 3]| -> (Frame, Around) {
        let done = form_with(texts);
        let boxes = FORM.iter().zip(texts).map(|(at, t)| Filled { at: *at, start: empty.clone(), done: done.clone(), typed: t.into() });
        let mut now = done.clone();
        now.cells[3 * 80 + 2..3 * 80 + 10].copy_from_slice(b"14:05:09");
        let mut tick = now.clone();
        tick.cells[3 * 80 + 9] = b'8';
        now.cursor = (22, 2);
        tick.cursor = (22, 2);
        (now, Around { boxes: boxes.collect(), since: vec![tick], ..Around::default() })
    };
    let (f, around) = filled(["62 Sample Road", "OLIVE", "97 SAMPLE"]);
    let name = |f: &Frame, a: &Around| open_in(f, a, &empty, None).screen;
    let first = name(&f, &around);
    let (g, other) = filled(["5 Cedar Lane", "CEDAR", "1"]);
    assert_eq!(first, name(&g, &other), "another record of our own");
    let clock = |i: &usize| [2, 3, 5, 6, 8, 9].map(|c| 3 * 80 + c).contains(i);
    let mut asked = 0;
    for i in (0..2000).filter(|i| !clock(i)) {
        for (cell, colour) in [(f.cells[i] ^ 0x01, f.colours[i]), (f.cells[i], f.colours[i] ^ 0x40)] {
            let mut g = f.clone();
            (g.cells[i], g.colours[i]) = (cell, colour);
            assert_ne!(first, name(&g, &around), "cell {i}");
            asked += 1;
        }
    }
    assert_eq!(asked, 2 * (2000 - 6));
    // A clock takes the cursor along, so a place on it is no rest, and the last place before it counts.
    let on_clock = |at: &(usize, usize)| at.0 == 3 && (1..=10).contains(&at.1);
    for cursor in (0..25).flat_map(|r| (0..80).map(move |c| (r, c))).filter(|at| *at != f.cursor && !on_clock(at)) {
        assert_ne!(first, name(&Frame { cursor, ..f.clone() }, &around), "{cursor:?}");
    }
}

/// In every box of one form the same key asks the same question. With words of the program in the box it is another one.
#[test]
fn one_yes_holds_in_every_box_of_the_form() {
    let empty = form_with(["", "", ""]);
    let name = |at: At| open_in(&Frame { cursor: (at.0, at.1), ..empty.clone() }, &Around::default(), &empty, Some(at)).screen;
    assert_eq!(name(FORM[0]), name(FORM[2]));
    let out = open_in(&Frame { cursor: (FORM[0].0, FORM[0].1), ..empty.clone() }, &Around::default(), &empty, None).screen;
    assert_ne!(name(FORM[0]), out, "a place that nobody proved");
    let words = form_with(["Delete it", "", ""]);
    assert_ne!(name(FORM[1]), open_in(&Frame { cursor: (8, 14), ..words }, &Around::default(), &empty, Some(FORM[1])).screen);
}

/// The open box in another colour can be a list to choose from, and another step of the work gives the same key another meaning.
#[test]
fn the_colours_of_the_open_box_and_the_step_count() {
    let empty = form_with(["", "", ""]);
    let name = |colour: u8, step: &str| {
        let (row, col, n) = FORM[0];
        let mut f = Frame { cursor: (row, col), ..empty.clone() };
        f.colours[row * 80 + col..row * 80 + col + n].fill(colour);
        open_in(&f, &Around { step: step.into(), ..Around::default() }, &empty, Some(FORM[0])).screen
    };
    assert_eq!(name(0x30, "the form"), name(0x30, "the form"));
    assert_ne!(name(0x30, "the form"), name(0x70, "the form"));
    assert_ne!(name(0x30, "the form"), name(0x30, "the save"));
}

/// A box is left out only while it shows what we typed.
#[test]
fn a_box_with_other_words_counts() {
    let empty = form_with(["", "", ""]);
    let done = form_with(["Cedar", "", ""]);
    let around = |typed: &str| Around {
        boxes: vec![Filled { at: FORM[0], start: empty.clone(), done: done.clone(), typed: typed.into() }],
        ..Around::default()
    };
    let name = |words: &str, typed: &str| open_in(&form_with([words, "", ""]), &around(typed), &empty, None).screen;
    assert_eq!(name("Cedar", "Cedar"), name("Olive", "Olive"));
    assert_ne!(name("Delete all", "Cedar"), name("Cedar", "Cedar"));
}

/// What a person typed is hidden on the screen and in its name. All the rest of the screen still counts.
#[test]
fn a_text_of_a_person_is_hidden_and_the_rest_is_not() {
    let private = |texts: &[&str]| Private { texts: texts.iter().map(|t| (*t).to_owned()).collect(), ..Private::default() };
    let p = private(&["Hunter2x", "my dog", "Q"]);
    for (line, hidden) in [
        ("Welcome HUNTER2X!", "Welcome *********"),
        ("User hunt", "User ****"),
        ("the hunter's", "the ********"),
        ("[ter2x] Hun", "******* ***"),
        ("H-u-n-t-e-r-2-x", "***************"),
        ("my dog", "** ***"),
        ("Hundred mysteries of a dogma, Quit Q", "Hundred mysteries of a ****** Quit Q"),
    ] {
        assert_eq!(p.line(line), hidden);
    }
    assert_eq!(private(&["Jos\u{e9}"]).line("JOSE jos\u{e9}"), "**** ****");
    // When such a text can stand on the screen, its name holds for one run. So it cannot be used to find the text, and no old yes counts.
    let at = |words: &str| screen(&[(3, 5, "Name:"), (3, 12, words), (23, 4, "F2=Delete")]);
    let around = |texts: &[&str], places: &[At], salt: &str| Around {
        private: Private { places: places.to_vec(), salt: salt.into(), ..private(texts) },
        ..Around::default()
    };
    let name = |f: &Frame, a: &Around| (open(f, a).screen, open(f, a).once);
    for (words, texts, places) in [("hunter2x", &["hunter2x"][..], &[][..]), ("********", &[], &[(3, 12, 8)]), ("7", &[], &[(3, 12, 1)])] {
        let (one, two) = (name(&at(words), &around(texts, places, "a")), name(&at(words), &around(texts, places, "b")));
        assert!(one.1 && two.1 && one.0 != two.0, "{words}");
        assert_eq!(name(&at(words), &around(texts, places, "")).0, "", "without a secret it has no name");
    }
    let (one, two) = (name(&at("Anna"), &around(&["hunter2x"], &[], "a")), name(&at("Anna"), &around(&["sesame"], &[], "b")));
    assert_eq!((&one, one.1), (&two, false), "nothing of it stands there");
    // An old place never hides what another screen shows there.
    let old = [(3, 12, 10)];
    assert_ne!(name(&at("Delete a"), &around(&[], &old, "a")).0, name(&at("Delete b"), &around(&[], &old, "a")).0);
    let f = screen(&[(3, 5, "Name:"), (9, 12, "delete99")]);
    let said = open(&f, &around(&["delete99"], &[], "a"));
    assert!(said.lines[9].contains("********") && said.labels.is_empty(), "nobody writes the text down");
}

/// Each key that our hands can send.
const KEYS: &[&str] = &[
    "Enter",
    "Esc",
    "Tab",
    "BackTab",
    "Backspace",
    "Insert",
    "Delete",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "Up",
    "Down",
    "Left",
    "Right",
    "CtrlW",
    "CtrlEnter",
    "CtrlEnd",
    "AltX",
    "F1",
    "F2",
    "F10",
    "F12",
];

/// A menu with a clock in the corner. The clock stands in row 3, from column 2 to column 10.
fn menu(clock: &str, cursor: (usize, usize)) -> Frame {
    Frame { cursor, ..screen(&[(3, 2, clock), (9, 5, "4. Show"), (10, 5, "5. Void")]) }
}

/// Only a time that was seen going on is a clock. A closing hour that stands still is a text.
#[test]
fn only_a_clock_that_goes_on_is_left_out() {
    let at = (20, 5);
    let went = |a: &str, b: &str| (named(&menu(a, at), &[&menu(b, at)]), named(&menu(b, at), &[&menu(a, at)]));
    for (a, b) in [("1:03:22am", "1:03:23am"), ("11:03pm", "11:04pm"), ("14:05:09", "14:05:10"), ("14:05", "14:06")] {
        let (one, two) = went(a, b);
        assert_eq!(one, two, "{a} {b}");
        assert_ne!(named(&menu(a, at), &[]), named(&menu(b, at), &[]), "nobody saw {a} go on");
        assert_ne!(named(&menu(a, at), &[&menu(a, at)]), named(&menu(b, at), &[&menu(b, at)]), "{a} stood still");
    }
    // Another time that stands still beside the clock counts.
    let two = |clock: &str, closes: &str| Frame { cursor: at, ..screen(&[(3, 2, clock), (5, 2, closes), (10, 5, "5. Void")]) };
    let name = |closes: &str| named(&two("14:05:09", closes), &[&two("14:05:10", closes)]);
    assert_ne!(name("18:00"), name("19:00"));
    // Only a real time. An amount or a code that looks like one is a text, also when it changes.
    for (a, b) in [
        ("1:03:22am", "1:03:22pm"),
        ("1:03amp", "1:04amp"),
        ("1:03", "1:04"),
        ("0:03am", "0:04am"),
        ("13:03am", "13:04am"),
        ("1:60am", "1:61am"),
        ("1:03:60am", "1:03:61am"),
        ("1:3am", "1:4am"),
        ("24:03", "24:04"),
        ("14:60", "14:61"),
        ("X14:05", "X14:06"),
        ("14:05.1", "14:06.1"),
        ("$14:05", "$14:06"),
        ("14:05:09:01", "14:05:09:02"),
        ("1105am", "1106am"),
        ("11.05", "11.06"),
    ] {
        let (one, two) = went(a, b);
        assert_ne!(one, two, "{a} {b}");
        let around = Around { since: vec![menu(b, at)], ..Around::default() };
        assert!(!open(&menu(a, at), &around).calm, "{a} {b}");
    }
}

/// A clock can take the cursor along. Its place on the clock does not count, and every other place where it rests does.
#[test]
fn a_clock_does_not_hide_the_chosen_line() {
    let (clock, a, b) = ((3, 4), (9, 5), (10, 5));
    let between = |line| {
        let (one, two, three) = (menu("1:03:22am", line), menu("1:03:23am", clock), menu("1:03:24am", line));
        let names = [&one, &two, &three].map(|now| named(now, &[&one, &two, &three]));
        assert!(names.iter().all(|n| *n == names[0]), "one screen has one name while the clock goes on");
        names[0].clone()
    };
    assert_ne!(between(a), between(b), "the cursor is all that shows the chosen line");
    let went = |cursor| named(&menu("1:03:22am", cursor), &[&menu("1:03:23am", a)]);
    for beside in [(3, 1), (3, 2), (3, 11)] {
        assert_eq!(went(beside), went(a), "{beside:?}");
    }
    for elsewhere in [(3, 0), (3, 12), (2, 4), (4, 4)] {
        assert_ne!(went(elsewhere), went(a), "{elsewhere:?}");
    }
    // Without a clock that goes on, every place counts.
    assert_ne!(named(&menu("1:03:22am", clock), &[]), named(&menu("1:03:22am", (3, 5)), &[]));
}

/// The cursor can go from line A to line B by itself. Both orders have the same places, and only one of them ends at A.
#[test]
fn a_cursor_with_two_places_gives_no_name() {
    let (a, b) = ((9, 5), (10, 5));
    let seen = |at: &[(usize, usize)], ticks: bool| -> Vec<Frame> {
        at.iter().enumerate().map(|(n, at)| menu(&format!("1:03:{}am", 20 + if ticks { n } else { 0 }), *at)).collect()
    };
    for ticks in [false, true] {
        for way in [vec![a, b], vec![b, a], vec![a, (3, 4), b], vec![b, (3, 4), a], vec![a, b, a, b, a], vec![a, b, b, b]] {
            let all = seen(&way, ticks);
            let now = all.last().expect("a screen");
            let around = Around { since: all.clone(), ..Around::default() };
            assert_eq!(named(now, &all.iter().collect::<Vec<_>>()), "", "{way:?}");
            assert!(!open(now, &around).calm, "{way:?}");
        }
    }
    // Looked at again from the place where it came to rest, the screen has its name.
    let settled = seen(&[b, (3, 4), b], true);
    assert!(!named(&settled[2], &settled.iter().collect::<Vec<_>>()).is_empty());
    // A cursor that was seen only on the clock has a place that nobody saw.
    let hidden = seen(&[(3, 4), (3, 4)], true);
    assert_eq!(named(&hidden[1], &[&hidden[0]]), "");
}

/// What was seen on one screen says nothing about the next one.
#[test]
fn a_clock_of_another_screen_proves_nothing_here() {
    let other = |clock: &str| Frame { cursor: (9, 5), ..screen(&[(3, 2, clock), (9, 5, "6. Void")]) };
    let first = [menu("1:03:22am", (2, 10)), menu("1:03:23am", (3, 4))];
    let since = [&first[0], &first[1]];
    assert_eq!(named(&other("1:03:24am"), &since), named(&other("1:03:24am"), &[]), "no clock and no cursor of the first one");
    let around = Around { since: first.to_vec(), ..Around::default() };
    assert!(!open(&other("1:03:24am"), &around).calm);
    assert!(open(&first[1], &around).calm);
}

/// A yes remembers where the clock was. Later the clock can stand still while the screen is looked at, and the yes still holds.
#[test]
fn a_yes_holds_while_the_clock_rests() {
    let at = (20, 5);
    let (one, two, later) = (menu("14:05:09", at), menu("14:05:10", at), menu("14:07:44", at));
    let said = open(&two, &Around { since: vec![one], ..Around::default() });
    assert_eq!(said.clocks, [(3, 2, 8)]);
    let may = |f: &Frame, clocks: &[At]| {
        let yes = vec![Yes { screen: said.screen.clone(), key: "F2".into(), clocks: clocks.to_vec() }];
        allowed(f, &table(), &key("F2"), &Around { yes, ..Around::default() }, &Form::default(), None).is_ok()
    };
    assert!(may(&later, &said.clocks) && !may(&later, &[]));
    assert!(!may(&menu("closed ", at), &said.clocks), "no time stands there any more");
}

/// A form with three boxes, each filled with a text of ours.
const FORM: [At; 3] = [(6, 14, 20), (8, 14, 20), (16, 34, 20)];

fn form_with(texts: [&str; 3]) -> Frame {
    let boxes: Vec<(usize, usize, &str)> = FORM.iter().zip(texts).map(|(b, t)| (b.0, b.1, t)).collect();
    Frame {
        cursor: (16, 40),
        ..screen(&[&[(1, 2, "INSERT"), (6, 2, "Street"), (8, 2, "Town"), (22, 2, "DEL-delete")][..], &boxes].concat())
    }
}

/// A window over this form, in its own colour, with the cursor on Save.
fn window_over(form: &Frame, (row, col): (usize, usize), lines: &[&str]) -> Frame {
    let mut f = form.clone();
    for (n, line) in lines.iter().enumerate() {
        let at = (row + n) * 80 + col;
        let bytes = line.as_bytes();
        f.cells[at..at + bytes.len()].copy_from_slice(bytes);
        f.colours[at..at + bytes.len()].fill(0x1F);
    }
    f.cursor = (row + lines.len() - 1, col + 10);
    f
}

const ASKS: [&str; 5] = ["+ Confirm --------+", "| Your choice     |", "|                 |", "|                 |", "|  Change  Save   |"];

/// The name of the screen with the window, when the form was seen alone before with these boxes proven.
fn under(now: &Frame, form: &Frame, ours: &[At]) -> String {
    let typed = |b: &At| form.letters(&table(), b.0)[b.1..b.1 + b.2].iter().collect::<String>().trim().to_owned();
    let boxes = ours.iter().map(|b| Filled { at: *b, start: form_with(["", "", ""]), done: form.clone(), typed: typed(b) });
    let under = Some(Under { screen: form.clone(), ours: ours.to_vec() });
    open(now, &Around { boxes: boxes.collect(), under, ..Around::default() }).screen
}

/// A window over the form leaves the first letters of some boxes in sight. Our own letters there ask for no new yes.
#[test]
fn our_letters_beside_a_window_do_not_count() {
    let name = |texts: [&str; 3]| {
        let form = form_with(texts);
        under(&window_over(&form, (5, 18), &ASKS), &form, &FORM)
    };
    let first = name(["62 Sample Road", "OLIVE", "97 SAMPLE"]);
    assert!(!first.is_empty());
    assert_eq!(first, name(["52 Cedar Lane", "CEDAR", "11 OTHER"]));
    // The end of a long text looks out on the right of a small window.
    let small = |text: &str| {
        let form = form_with([text, "", ""]);
        under(&window_over(&form, (5, 18), &["+----+", "|Save|", "+----+"]), &form, &FORM)
    };
    assert_eq!(small("62 Sample Road long"), small("5 Cedar Lane other x"));
    // Nobody saw the form alone, so all letters count as they always did.
    let plain = |texts| open(&window_over(&form_with(texts), (5, 18), &ASKS), &Around::default()).screen;
    assert_ne!(plain(["62 Sample Road", "OLIVE", "x"]), plain(["52 Cedar Lane", "OLIVE", "x"]));
}

#[test]
fn every_cell_of_the_window_counts() {
    let texts = ["62 Sample Road", "OLIVE", "97 SAMPLE"];
    let form = form_with(texts);
    let at = |col, lines: &[&str]| under(&window_over(&form, (5, col), lines), &form, &FORM);
    let same = at(18, &ASKS);
    assert_ne!(same, at(17, &ASKS), "one column further left");
    assert_ne!(same, at(19, &ASKS), "one column further right");
    assert_ne!(same, under(&window_over(&form, (4, 18), &ASKS), &form, &FORM), "one row higher");
    assert_ne!(same, at(18, &[ASKS[0], ASKS[1], ASKS[2], ASKS[3], "|  Change  Void   |"]), "another word");
    assert_ne!(same, at(18, &[ASKS[0], ASKS[1], ASKS[2], ASKS[3], "|  Change  Save    |"]), "a wider window");
    let mut moved = window_over(&form, (5, 18), &ASKS);
    moved.cursor.1 -= 1;
    assert_ne!(same, under(&moved, &form, &FORM), "the cursor");
    moved.cursor = (6, 15);
    let other = form_with(["52 Cedar Lane", texts[1], texts[2]]);
    let there = Frame { cursor: (6, 15), ..window_over(&other, (5, 18), &ASKS) };
    assert_ne!(under(&moved, &form, &FORM), under(&there, &other, &FORM), "the cursor stands in the letters");
}

/// The window begins with the letter that we typed in that very cell. In another colour it is a cell that changed. In the same colour
/// nothing changed there, and then the covered part is another one.
#[test]
fn a_window_cannot_hide_behind_our_letter() {
    let form = form_with(["62 Sample Road", "OLIVE", "97 SAMPLE"]);
    let (row, col) = (6, 18);
    let letter = form.cells[row * 80 + col];
    let mut window = window_over(&form, (5, col), &ASKS);
    let same = under(&window, &form, &FORM);
    window.cells[row * 80 + col] = letter;
    let coloured = under(&window, &form, &FORM);
    assert_ne!(same, coloured, "the same letter in the colour of the window");
    window.colours[row * 80 + col] = form.colours[row * 80 + col];
    assert_ne!(coloured, under(&window, &form, &FORM), "the same letter in the same colour, inside the window");
    // A window of one line, whose first cell is exactly ours: what is covered begins one cell later.
    let (line, other) = (["S Save Change"], form_with(["62 XSample Road", "OLIVE", "97 SAMPLE"]));
    let mut hides = window_over(&form, (row, 17), &line);
    hides.cells[row * 80 + 17] = form.cells[row * 80 + 17];
    hides.colours[row * 80 + 17] = form.colours[row * 80 + 17];
    assert_ne!(under(&hides, &form, &FORM), under(&window_over(&other, (row, 17), &line), &other, &FORM));
}

#[test]
fn a_box_that_was_not_proven_counts_as_screen() {
    let name = |street: &str, ours: &[At]| {
        let form = form_with([street, "OLIVE", "97 SAMPLE"]);
        under(&window_over(&form, (5, 18), &ASKS), &form, ours)
    };
    assert_ne!(name("62 Sample Road", &FORM[1..]), name("52 Sample Road", &FORM[1..]));
    assert_eq!(name("62 Sample Road", &FORM), name("52 Sample Road", &FORM));
    // And our letters must still be the ones that were proven.
    let form = form_with(["62 Sample Road", "OLIVE", "97 SAMPLE"]);
    let mut now = window_over(&form, (5, 18), &ASKS);
    let same = under(&now, &form, &FORM);
    now.cells[6 * 80 + 14] = b'9';
    assert_ne!(same, under(&now, &form, &FORM));
}

/// A text on the screen becomes private while the learner runs, and the name of this screen changes with it. A yes of this run still holds
/// for the very same screen, and for no other.
#[test]
fn a_yes_of_this_run_holds_when_a_text_becomes_private() {
    let shows = |code: &str| screen(&[(3, 2, code), (22, 2, "DEL-delete")]);
    let f = shows("MISCO");
    let private = Private { texts: vec!["MISCO".into()], salt: "abc".into(), ..Private::default() };
    let yes = vec![Yes { screen: open(&f, &Around::default()).screen, key: "Enter".into(), clocks: vec![] }];
    let around = Around { yes, private, ..Around::default() };
    let may = |f: &Frame, name: &str| allowed(f, &table(), &key(name), &around, &Form::default(), None).is_ok();
    assert!(may(&f, "Enter") && !may(&f, "F3") && !may(&shows("MISCA"), "Enter"));
}

/// The walk remembers the form as it opened and as it was after a first question. A later copy knows only the first of these.
#[test]
fn a_form_that_opens_in_two_steps_has_one_name() {
    let (empty, later) = (form_with(["", "", ""]), form_with(["51", "", ""]));
    let around =
        Around { boxes: vec![Filled { at: FORM[0], start: empty.clone(), done: later.clone(), typed: "51".into() }], ..Around::default() };
    let now = Frame { cursor: (FORM[1].0, FORM[1].1), ..later.clone() };
    let name = |opened: Vec<Frame>| {
        let form = Form { opened, ..Form::default() };
        let no = allowed(&now, &table(), &Press::Key("Enter".into()), &around, &form, Some(FORM[1]));
        no.expect_err("nobody was asked").screen
    };
    assert_eq!(name(vec![empty.clone()]), name(vec![empty, later]));
}

/// A window throws its shadow on a box below it. The text in the box is still what we typed, so another record gives no other name. The
/// shadow itself counts.
#[test]
fn the_shadow_of_a_window_on_a_box_counts_and_our_text_in_it_does_not() {
    let empty = form_with(["", "", ""]);
    let name = |words: &str, typed: &str, shadow: u8| {
        let done = form_with([words, "", ""]);
        let mut now = done.clone();
        let at = FORM[0].0 * 80 + FORM[0].1;
        now.colours[at..at + FORM[0].2].fill(shadow);
        let boxes = vec![Filled { at: FORM[0], start: empty.clone(), done, typed: typed.into() }];
        open_in(&now, &Around { boxes, ..Around::default() }, &empty, None).screen
    };
    assert_eq!(name("Cedar", "Cedar", 0x08), name("Olive", "Olive", 0x08));
    assert_ne!(name("Cedar", "Cedar", 0x08), name("Cedar", "Cedar", 0x4F));
    assert_ne!(name("Delete all", "Cedar", 0x08), name("Cedar", "Cedar", 0x08));
}
