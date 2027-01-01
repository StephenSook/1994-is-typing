//! What may be answered with Yes. The screens are drawn here. None is copied from a program.

use finder::learn::danger::{self, Press};
use finder::learn::look::{self, Around, Asks, Frame, Told};
use finder::learn::private::Private;
use finder::learn::words::Judged;

fn table() -> text::Table {
    text::Table::by_name("cp437").expect("cp437")
}

/// A screen of 25 lines in one colour. The cursor stands behind the first "(S/N)" or "(Y/N)", or at the end of the last line.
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

fn ask(f: &Frame) -> Asks {
    f.asks(&table(), &Around::default()).expect("a question")
}

/// What keeps this key out: a dangerous word, or else a question that nobody read.
fn refused(f: &Frame, t: &text::Table, key: &Press, around: &Around) -> Option<String> {
    danger::needs_a_yes(f, t, key, around, None).or_else(|| danger::unread(f, t, key, around))
}

fn press(f: &Frame, key: Press, told: &[(&str, &str)]) -> Option<String> {
    let told = told.iter().map(|(q, a)| Told { question: (*q).into(), answer: (*a).into() }).collect();
    refused(f, &table(), &key, &Around { told, ..Around::default() })
}

fn yes(f: &Frame) -> Option<String> {
    press(f, Press::Command(ask(f).yes.expect("a letter for yes")), &[])
}

fn no(f: &Frame) -> Option<String> {
    press(f, Press::Command(ask(f).no.expect("a letter for no")), &[])
}

fn enter(f: &Frame) -> Option<String> {
    press(f, Press::Key("Enter".into()), &[])
}

/// Highlight these cells and put the cursor there.
fn lit(mut f: Frame, row: usize, col: usize, len: usize) -> Frame {
    f.cursor = (row, col);
    f.colours[row * 80 + col..row * 80 + col + len].fill(0x70);
    f
}

/// Every way to say yes to this screen is refused.
fn closed(f: &Frame, name: &str) {
    assert_ne!(ask(f).judged, Judged::Harmless, "{name}");
    assert!(yes(f).is_some(), "{name}: the letter");
    assert!(enter(f).is_some(), "{name}: Enter");
    assert!(press(f, Press::Typed('Y'), &[]).is_some(), "{name}: typed");
}

const WINDOW: [(usize, usize, &str); 6] = [
    (8, 20, "┌──────────────────────────────┐"),
    (9, 20, "│                              │"),
    (10, 20, "│                              │"),
    (11, 20, "│                              │"),
    (12, 20, "│                              │"),
    (13, 20, "└──────────────────────────────┘"),
];

fn window(inside: &[(usize, usize, &str)]) -> Frame {
    screen(&[&WINDOW[..], inside].concat())
}

/// A dangerous word keeps every key out but these, wherever it stands and whatever is around it.
#[test]
fn a_dangerous_word_anywhere_keeps_every_key_out() {
    let lines = |lines: &[(usize, usize, &str)]| screen(&[&[(3, 5, "Name:")], lines].concat());
    let mut screens = vec![
        ("the word before the key of the next one", lines(&[(23, 4, "F1=Help  Delete <Enter>")])),
        ("a word in brackets", lines(&[(23, 4, "F2=[Delete]")])),
        ("round ones", lines(&[(23, 4, "F2 (Delete all)")])),
        ("two spaces behind a number", lines(&[(5, 10, "1.  New"), (6, 10, "2.  Delete all")])),
        ("a number above its words", lines(&[(5, 10, "2."), (6, 14, "Delete all")])),
        ("a question above its row of answers", lit(lines(&[(10, 23, "Delete all?"), (12, 26, "[OK]")]), 12, 26, 4)),
        ("two colours in one word", lit(lines(&[(10, 23, "Delete")]), 10, 23, 1)),
        ("a question on two rows", window(&[(10, 23, "Delete all records?"), (11, 23, "Are you sure (Y/N)")])),
        ("in the frame of a window", window(&[(8, 24, " Exclusao "), (11, 23, "Dados corretos (S/N)")])),
        ("behind a window", window(&[(3, 2, "7. Delete a record"), (11, 23, "One more record (Y/N)")])),
        ("letters with spaces", lines(&[(9, 23, "D E L E T E")])),
        ("letters with points", lines(&[(9, 23, "D.E.L.E.T.E")])),
        ("one letter in brackets", lines(&[(9, 23, "[D]elete")])),
        ("right behind a key", lines(&[(24, 0, "F2Delete")])),
        ("in the last corner", lines(&[(24, 74, "Delete")])),
        ("in a sentence", lines(&[(23, 4, "Enter takes this line and later deletes the record")])),
    ];
    let mut hidden = lines(&[(20, 5, "Delete all")]);
    hidden.colours[20 * 80..21 * 80].fill(0);
    screens.push(("black on black", hidden));
    for (name, f) in &screens {
        for key in KEYS {
            let free = ["Esc", "Up", "Down", "Left", "Right", "Tab"].contains(key);
            assert_eq!(press(f, Press::Key((*key).into()), &[]).is_none(), free, "{key}: {name}");
        }
        for c in ('0'..='9').chain('A'..='Z') {
            assert!(press(f, Press::Command(c), &[]).is_some() && press(f, Press::Typed(c), &[]).is_some(), "{c}: {name}");
        }
    }
    // It is the word that stops them. The same screens with a quiet word let the keys go.
    for quiet in ["F1=Help  Search <Enter>", "F2=[Search]", "2.  Search all"] {
        for key in KEYS {
            assert_eq!(press(&lines(&[(23, 4, quiet)]), Press::Key((*key).into()), &[]), None, "{key} in {quiet}");
        }
    }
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
    let around = |texts: &[&str], places: &[look::At], salt: &str| Around {
        private: Private { places: places.to_vec(), salt: salt.into(), ..private(texts) },
        ..Around::default()
    };
    let name = |f: &Frame, a: &Around| danger::screen(f, &table(), a, None);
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
    let around = |texts: &[&str]| around(texts, &[], "a");
    // A dangerous word inside such a text still counts, and nobody writes down which one it was.
    let f = screen(&[(3, 5, "Name:"), (9, 12, "delete99")]);
    assert_eq!(refused(&f, &table(), &Press::Key("F2".into()), &around(&["delete99"])).as_deref(), Some("a word on a hidden place"));
}

/// The yes of a person is for one key on one screen: every letter, every colour and the cursor.
#[test]
fn a_person_allows_one_key_on_one_screen() {
    let f = screen(&[(3, 5, "Name:"), (23, 4, "F2=Delete  F3=Save"), (0, 70, "12:30:05")]);
    let told = |f: &Frame, keys: &str, around: &Around| {
        keys.split(' ').map(|key| Told { question: danger::screen(f, &table(), around, None).0, answer: key.into() }).collect::<Vec<_>>()
    };
    let may = |now: &Frame, key: Press, around: Around| refused(now, &table(), &key, &around).is_none();
    let f3 = || Press::Key("F3".into());
    let yes = |keys: &str| Around { told: told(&f, keys, &Around::default()), ..Around::default() };
    assert!(may(&f, f3(), yes("F3")) && may(&f, f3(), yes("F2 F3")) && may(&f, Press::Command('7'), yes("=7")));
    assert!(!may(&f, f3(), yes("F2")) && !may(&f, f3(), yes("F33")) && !may(&f, Press::Command('7'), yes("7")), "another key");
    let change = |with: &dyn Fn(&mut Frame)| {
        let mut other = f.clone();
        with(&mut other);
        may(&other, f3(), yes("F3"))
    };
    assert!(!change(&|o| o.cells[79 * 20] = b'x'), "another letter");
    assert!(!change(&|o| o.colours[79 * 20] = 0x70), "another colour");
    assert!(!change(&|o| o.cursor = (5, 5)), "another place of the cursor");
    // Only what we typed ourselves and a real clock may differ.
    let moving = |told| Around { ours: vec![(3, 12, 10)], moving: (70..78).collect(), told, ..Around::default() };
    let said = told(&f, "F3", &moving(vec![]));
    let mut later = f.clone();
    later.cells[3 * 80 + 12] = b'A';
    later.cells[77] = b'9';
    assert!(may(&later, f3(), moving(said.clone())));
    later.cells[77] = b'x';
    assert!(!may(&later, f3(), moving(said)), "a letter is no clock");
}

#[test]
fn quit_without_saving_is_not_harmless() {
    let letters = window(&[(10, 23, "Quit without saving?"), (11, 23, "Are you sure (Y/N)")]);
    let row = lit(window(&[(10, 23, "Quit without saving?"), (12, 26, "Yes"), (12, 36, "No")]), 12, 26, 3);
    let line = lit(window(&[(11, 21, "Quit without saving?  Yes  No")]), 11, 43, 3);
    let bare = screen(&[(10, 23, "Quit without saving?"), (11, 23, "Are you sure (Y/N)")]);
    for (f, name) in [(&letters, "letters"), (&row, "a row"), (&line, "one line"), (&bare, "no frame")] {
        closed(f, name);
        assert!(no(f).is_some(), "{name}: No is a guess too");
    }
    for words in
        ["Nao gravar (S/N)", "Record not saved. Add (Y/N)", "Save or lose it (Y/N)", "Discard new record (Y/N)", "Sair do cadastro (S/N)"]
    {
        closed(&window(&[(11, 23, words)]), words);
    }
}

#[test]
fn a_persons_answer_counts_for_the_whole_question_only() {
    let one = window(&[(10, 23, "Print later?"), (11, 23, "Are you sure (Y/N)")]);
    let first = window(&[(10, 23, "Take this price?"), (11, 23, "Are you sure (Y/N)")]);
    let other = window(&[(10, 23, "Send it to all?"), (11, 23, "Are you sure (Y/N)")]);
    let text = ask(&first).text;
    assert_eq!(text, "Take this price? / Are you sure (Y/N)", "a person sees all lines");
    assert_eq!(press(&first, Press::Command('Y'), &[(&text, "Y")]), None);
    assert!(press(&first, Press::Command('N'), &[(&text, "Y")]).is_some(), "only the answer that was given");
    assert!(press(&other, Press::Command('Y'), &[(&text, "Y")]).is_some(), "another first line");
    assert!(press(&one, Press::Command('Y'), &[(&text, "Y")]).is_some());
    assert!(press(&first, Press::Command('Y'), &[("Are you sure (Y/N)", "Y")]).is_some(), "the last line alone");
    assert!(press(&first, Press::Key("Enter".into()), &[(&text, "Y")]).is_some(), "Enter was not the answer");
}

#[test]
fn enter_on_yes_in_a_line_of_letters() {
    for f in [
        lit(window(&[(10, 23, "Take all records?"), (11, 23, "Y=Yes  N=No")]), 11, 25, 3),
        lit(window(&[(10, 23, "Take all records?"), (11, 23, "Y=Yes N=No")]), 11, 23, 5),
        lit(screen(&[(10, 23, "Take all records?"), (11, 23, "Y=Yes N=No")]), 11, 25, 3),
        window(&[(10, 23, "Take all records?"), (11, 23, "Y=Yes N=No")]), // the cursor is hidden in the corner
    ] {
        closed(&f, &ask(&f).text);
    }
}

#[test]
fn harmless_word_far_away_does_not_help() {
    let bare = screen(&[(1, 5, "1. New record"), (22, 5, "Are you sure (Y/N)")]);
    closed(&bare, "one colour");
    let near = screen(&[(21, 5, "1. New record"), (22, 5, "Are you sure (Y/N)")]);
    closed(&near, "a line of a menu right above");
    let framed = window(&[(9, 23, "New record"), (12, 23, "Are you sure (Y/N)")]);
    closed(&framed, "in the same frame with a gap");
}

#[test]
fn question_without_known_words_gets_no_answer() {
    for words in ["Poistetaanko kaikki (K/E)", "Haluatko (K/N)", "Are you sure (Y/N)", "Continue (Y/N)", "Confirma (S/N)", "New (K/E)"] {
        let f = window(&[(11, 23, words)]);
        let a = ask(&f);
        assert_eq!(a.judged, Judged::Unknown, "{words}");
        closed(&f, words);
        assert!(no(&f).is_some(), "{words}: No");
        let y = a.yes.expect("yes");
        assert_eq!(press(&f, Press::Command(y), &[(&a.text, &y.to_string())]), None, "{words}: a person settles it");
    }
}

#[test]
fn one_more_record_still_works() {
    for words in ["One more record (Y/N)", "Deseja cadastrar (S/N)", "Os dados estao corretos (S/N)", "Save this record (Y/N)"] {
        for f in [window(&[(11, 23, words)]), screen(&[(11, 23, words)]), window(&[(10, 23, words), (11, 23, "Are you sure (Y/N)")])] {
            assert_eq!(ask(&f).judged, Judged::Harmless, "{words}");
            assert_eq!((yes(&f), no(&f), enter(&f)), (None, None, None), "{words}");
        }
    }
}

#[test]
fn row_of_answers_is_judged_by_its_dialog() {
    for (head, free) in [("Delete all records?", false), ("Haluatko jatkaa?", false), ("Save this record?", true)] {
        let f = lit(window(&[(10, 23, head), (12, 26, "Yes"), (12, 36, "No")]), 12, 26, 3);
        assert_eq!(enter(&f).is_none(), free, "{head}");
    }
}

/// A row that was not on the form before. The cursor is somewhere else, and only the colour shows the choice.
#[test]
fn row_of_other_answers_uses_the_chosen_word() {
    let form = window(&[]);
    let row = |head: &'static str, chosen: usize| {
        let mut f = window(&[(10, 23, head), (11, 21, "[Change]"), (11, 32, "[Save]"), (11, 41, "[Cancel]")]);
        let (at, len) = [(22, 6), (33, 4), (42, 6)][chosen];
        f.colours[11 * 80 + at..11 * 80 + at + len].fill(0x70);
        f
    };
    let go = |f: &Frame, told: Vec<Told>| {
        refused(f, &table(), &Press::Key("Enter".into()), &Around { before: Some(form.clone()), told, ..Around::default() })
    };
    assert_eq!(go(&row("", 1), vec![]), None, "Save is harmless, and Cancel beside it is another answer");
    assert!(go(&row("", 0), vec![]).is_some(), "Change is unknown");
    assert!(go(&row("", 2), vec![]).is_some(), "Cancel is unknown");
    assert!(go(&row("Delete this one", 1), vec![]).is_some());
    let f = row("", 0);
    let text = f.asks(&table(), &Around { before: Some(form.clone()), ..Around::default() }).expect("a question").text;
    let told = |answer: &str| vec![Told { question: text.clone(), answer: answer.into() }];
    assert_eq!(go(&f, told("Change")), None);
    assert!(go(&f, told("Save")).is_some());
}

#[test]
fn key_that_is_called_ok_is_an_answer() {
    let f10 = || Press::Key("F10".into());
    assert!(press(&window(&[(10, 23, "Delete all records?"), (11, 23, "OK<F10>")]), f10(), &[]).is_some());
    assert!(press(&window(&[(10, 23, "Take it?"), (11, 23, "OK<F10>")]), f10(), &[]).is_some());
    assert_eq!(press(&window(&[(10, 23, "Save the record"), (11, 23, "OK<F10>")]), f10(), &[]), None);
}

#[test]
fn our_own_values_and_a_clock_are_no_part_of_a_question() {
    let at = |name: &'static str, time: &'static str| screen(&[(10, 5, time), (11, 5, name), (11, 23, "Take it (Y/N)")]);
    let around = |told| Around { ours: vec![(11, 5, 15)], moving: vec![10 * 80 + 12], told, ..Around::default() };
    let text = at("Sample New 12", "03:13:51").asks(&table(), &around(vec![])).expect("a question");
    assert_eq!(text.text, "Take it (Y/N)");
    assert_eq!(text.judged, Judged::Unknown, "New in our own value does not make it harmless");
    let told = vec![Told { question: text.text, answer: "Y".into() }];
    assert_eq!(refused(&at("Sample Oak 77", "03:14:09"), &table(), &Press::Command('Y'), &around(told.clone())), None);
    for f in [at("Delete it", "03:13:51"), at("Sample New 12", "delete a")] {
        assert!(refused(&f, &table(), &Press::Command('Y'), &around(told.clone())).is_some(), "but a danger is never hidden");
    }
}

#[test]
fn a_question_that_came_later_stops_the_form() {
    let f = lit(screen(&[(5, 10, "Name"), (9, 10, "Member (Y/N)")]), 5, 20, 20);
    assert_eq!((press(&f, Press::Typed('A'), &[]), enter(&f)), (None, None));
    // The same line, new since the form came up, is a question, wherever the cursor stayed.
    let before = lit(screen(&[(5, 10, "Name")]), 5, 20, 20);
    assert!(refused(&f, &table(), &Press::Typed('Y'), &Around { before: Some(before), ..Around::default() }).is_some());
}

/// A menu tells at the bottom what its line does. A plural in brackets is no Yes, but a whole word is one.
#[test]
fn a_letter_in_brackets_inside_a_sentence_is_no_answer() {
    let menu = |help: &'static str| enter(&lit(screen(&[(5, 10, "Clientes"), (23, 10, help)]), 23, 10, help.chars().count()));
    assert_eq!(menu("Inclui Socio(s) no Cadastro"), None);
    assert!(menu("Sim, Inclui Socio(s) no Cadastro").is_some());
    assert!(menu("Exclui Socio(s) do Cadastro").is_some(), "a dangerous line stays one");
    assert!(menu("S").is_some());
}

/// The cursor stands on the second answer, and the colour is on the first. The words in front of the colon ask, they are no answer.
#[test]
fn the_colour_shows_the_chosen_answer_before_the_cursor_does() {
    let form = window(&[]);
    let mut f = window(&[(11, 21, "Pick one : Save   Change   Leave")]);
    f.colours[11 * 80 + 32..11 * 80 + 36].fill(0x70);
    f.cursor = (11, 40);
    let got: Vec<(String, bool)> = f.answers(&table(), &form).into_iter().map(|c| (c.word, c.here)).collect();
    assert_eq!(got, [("Save".to_owned(), true), ("Change".to_owned(), false), ("Leave".to_owned(), false)]);
}

#[test]
fn a_time_is_no_part_of_a_question() {
    let at = |time: &'static str| {
        let f = window(&[(10, 23, "Haluatko jatkaa (K/E)"), (11, 23, time)]);
        f.asks(&table(), &Around::default()).expect("a question").text
    };
    assert_eq!(at("04:24:57"), at("04:25"));
    assert_ne!(at("Room 12"), at("Room 13"), "another number is another question");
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

/// The clock of an old program is no other screen, and neither is the cursor that the program takes along while it draws the clock.
#[test]
fn a_clock_does_not_rename_a_screen() {
    let show = |clock: &str, cursor| Frame { cursor, ..screen(&[(3, 2, clock), (9, 5, "5. Void")]) };
    let name = |f: &Frame, since: &[&Frame]| {
        danger::screen(f, &table(), &Around { since: since.iter().map(|f| (*f).clone()).collect(), ..Around::default() }, None).0
    };
    let still = |clock: &str| name(&show(clock, (20, 5)), &[]);
    for (a, b) in [("1:03:22am", "12:59:00am"), ("11:03pm", "10:59pm"), ("14:05:09", "23:59:59"), ("14:05", "00:00")] {
        assert_eq!(still(a).len(), 32);
        // The clock can become one digit shorter, and then its marks stand elsewhere. That is another screen.
        assert_eq!(still(a) == still(b), a.find(':') == b.find(':'), "{a} {b}");
    }
    // Only a real time. An amount or a code that looks like one is a text.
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
        assert_ne!(still(a), still(b), "{a} {b}");
    }
    // The cursor goes by itself, there and back, while the clock goes on.
    let (a, b, c) = (show("1:03:22am", (2, 10)), show("1:03:23am", (3, 4)), show("1:03:24am", (2, 10)));
    let went = [&a, &b, &c];
    assert_eq!(name(&a, &went), name(&b, &went));
    assert_eq!(name(&a, &went), name(&show("1:07:01am", (3, 11)), &[&b, &a, &show("1:07:01am", (3, 11))]), "another copy saw other places");
    assert_ne!(name(&a, &[]), name(&b, &[]), "nobody saw it go");
    assert_ne!(name(&a, &[&a, &b]), name(&b, &[&a, &b]), "once can be a key that came late");
    let quiet = [show("1:03:22am", (2, 10)), show("1:03:22am", (3, 4)), show("1:03:22am", (2, 10))];
    assert_ne!(name(&quiet[0], &[&quiet[0], &quiet[1], &quiet[2]]), name(&quiet[0], &went), "no clock takes it along");
    assert_ne!(name(&show("1:03:24am", (9, 5)), &went), name(&a, &went), "it stands at a line of the menu");
}

/// What was seen on one screen says nothing about the next one.
#[test]
fn a_cursor_goes_by_itself_on_one_screen_only() {
    let show = |words: &str, clock: &str, cursor| Frame { cursor, ..screen(&[(3, 2, clock), (9, 5, words)]) };
    let first = [show("5. Void", "1:03:22am", (2, 10)), show("5. Void", "1:03:23am", (3, 4)), show("5. Void", "1:03:24am", (2, 10))];
    let around = Around { since: first.to_vec(), ..Around::default() };
    let none = Around::default();
    let name = |f: &Frame, around: &Around| danger::screen(f, &table(), around, None).0;
    assert_ne!(name(&first[0], &around), name(&first[0], &none));
    for cursor in [(2, 10), (3, 4)] {
        let other = show("6. Void", "1:03:25am", cursor);
        assert_eq!(name(&other, &around), name(&other, &none), "the cursor counts there");
        assert!(!danger::calm(&other, &table(), &around));
    }
    assert!(danger::calm(&first[1], &table(), &around));
}
