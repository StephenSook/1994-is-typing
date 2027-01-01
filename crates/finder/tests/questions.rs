//! What may be answered with Yes. The screens are drawn here. None is copied from a program.

use finder::learn::danger::{Press, refused};
use finder::learn::look::{Around, Asks, Frame, Told};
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

#[test]
fn delete_question_on_two_rows_is_never_yes() {
    for (n, f) in [
        window(&[(10, 23, "Delete all records?"), (11, 23, "Are you sure (Y/N)")]),
        window(&[(9, 23, "Delete all records?"), (12, 23, "Save changes (Y/N)")]),
        window(&[(8, 24, " Exclusao "), (11, 23, "Dados corretos (S/N)")]),
        window(&[(7, 24, "DELETE"), (11, 23, "Save changes (Y/N)")]),
        screen(&[(10, 23, "Delete all records?"), (11, 23, "Save changes (Y/N)")]),
        window(&[(9, 23, "D E L E T E"), (11, 23, "Save changes (Y/N)")]),
        screen(&[(11, 5, "Delete      record is correct (Y/N)")]),
        screen(&[(2, 5, "Delete a record"), (20, 5, "Record is correct (Y/N)")]),
        window(&[(11, 23, "Delete all [ Y / N ]")]),
        window(&[(11, 23, "Delete all (N/Y)")]),
    ]
    .iter()
    .enumerate()
    {
        let name = format!("screen {n}");
        closed(f, &name);
        assert_eq!(ask(f).judged, Judged::Danger, "{name}");
        assert_eq!(no(f), None, "{name}: No stays possible");
        let text = ask(f).text;
        assert!(press(f, Press::Command('Y'), &[(&text, "Y")]).is_some(), "{name}: also when a person says it");
    }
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
        lit(window(&[(10, 23, "Delete all records?"), (11, 23, "Y=Yes  N=No")]), 11, 25, 3),
        lit(window(&[(10, 23, "Delete all records?"), (11, 23, "Y=Yes N=No")]), 11, 23, 5),
        lit(screen(&[(10, 23, "Delete all records?"), (11, 23, "Y=Yes N=No")]), 11, 25, 3),
        window(&[(10, 23, "Delete all records?"), (11, 23, "Y=Yes N=No")]), // the cursor is hidden in the corner
    ] {
        closed(&f, &ask(&f).text);
        assert_eq!(no(&f), None);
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
fn delete_word_outside_the_window_does_not_block() {
    let f = window(&[(3, 2, "7. Delete a record"), (11, 2, "Print"), (20, 2, "F4=Delete"), (11, 23, "One more record (Y/N)")]);
    assert_eq!(ask(&f).judged, Judged::Harmless);
    assert_eq!(yes(&f), None);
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
    assert_eq!(refused(&at("Sample Oak 77", "03:14:09"), &table(), &Press::Command('Y'), &around(told)), None);
    let bad = at("Delete it", "03:13:51").asks(&table(), &around(vec![])).expect("a question");
    assert_eq!(bad.judged, Judged::Danger, "but a danger is never hidden");
    let framed = window(&[(10, 23, "Delete it"), (11, 23, "New record (Y/N)")]);
    let own = Around { ours: vec![(10, 23, 15)], ..Around::default() };
    assert_eq!(framed.asks(&table(), &own).expect("a question").judged, Judged::Danger, "in a frame too");
}

#[test]
fn menu_line_that_goes_on_below_keeps_its_key() {
    let f = screen(&[(5, 10, "1. New record"), (6, 10, "2. All old records:"), (7, 13, "delete them")]);
    assert!(press(&f, Press::Command('2'), &[]).is_some());
    assert_eq!(press(&f, Press::Command('1'), &[]), None);
}

#[test]
fn hint_beside_another_box_does_not_stop_the_form() {
    let f = lit(screen(&[(5, 10, "Name"), (9, 10, "Member (Y/N)"), (22, 5, "F4=Delete")]), 5, 20, 20);
    assert_eq!(press(&f, Press::Typed('A'), &[]), None);
    assert_eq!(enter(&f), None);
    // The same line, new since the form came up, is a question, wherever the cursor stayed.
    let before = lit(screen(&[(5, 10, "Name"), (22, 5, "F4=Delete")]), 5, 20, 20);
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

/// Each key that our hands can send, as old screens write it. The second one is the name that the hands use.
const KEYS: &[(&str, &str)] = &[
    ("Enter", "Enter"),
    ("Return", "Enter"),
    ("Esc", "Esc"),
    ("Escape", "Esc"),
    ("Tab", "Tab"),
    ("Shift-Tab", "BackTab"),
    ("Backspace", "Backspace"),
    ("BkSp", "Backspace"),
    ("Back Space", "Backspace"),
    ("Ins", "Insert"),
    ("Del", "Delete"),
    ("Home", "Home"),
    ("End", "End"),
    ("PgUp", "PageUp"),
    ("PageUp", "PageUp"),
    ("Page Up", "PageUp"),
    ("PgDn", "PageDown"),
    ("Page Down", "PageDown"),
    ("Up", "Up"),
    ("Down", "Down"),
    ("Left", "Left"),
    ("Right", "Right"),
    ("Ctrl-W", "CtrlW"),
    ("Ctrl+W", "CtrlW"),
    ("^W", "CtrlW"),
    ("Ctrl-Enter", "CtrlEnter"),
    ("Ctrl-End", "CtrlEnd"),
    ("Ctrl End", "CtrlEnd"),
    ("Alt-X", "AltX"),
    ("F1", "F1"),
    ("F2", "F2"),
    ("F10", "F10"),
    ("F11", "F11"),
    ("F12", "F12"),
];

/// Ways to write a key beside the word for what it does. `#` is the key, `@` the word.
const WAYS: &[&str] =
    &["#=@", "# = @", "# - @", "#: @", "<#> @", "<#>=@", "[#] @", "@<#>", "@ <#>", "@  <#>", "@ [#]", "@ record <#>", "@ record<#>"];

#[test]
fn every_key_of_our_hands_is_seen_beside_a_dangerous_word() {
    let mut open = Vec::new();
    for (shown, key) in KEYS {
        for way in WAYS {
            let say = |word: &str| screen(&[(3, 5, "Name:"), (23, 4, &way.replace('#', shown).replace('@', word))]);
            if press(&say("Delete"), Press::Key((*key).into()), &[]).is_none() {
                open.push(format!("{key}: {}", way.replace('#', shown).replace('@', "Delete")));
            }
            // The same screen with a quiet word lets the key go, so it is the word that stops it.
            let quiet = press(&say("Search"), Press::Key((*key).into()), &[]);
            assert_eq!(quiet, None, "{key} in {way}");
        }
    }
    assert!(open.is_empty(), "{} of {} go through: {open:#?}", open.len(), KEYS.len() * WAYS.len());
}

#[test]
fn a_dangerous_word_belongs_to_its_own_key() {
    let line = |text: &str, key: &str| press(&screen(&[(3, 5, "Name:"), (23, 4, text)]), Press::Key(key.into()), &[]).is_some();
    for (text, stopped, free) in [
        ("<F2> Delete <F3> Save <F4> Quit", "F2", "F3"),
        ("F2=Delete Enter=Save", "F2", "Enter"),
        // Nobody can tell which side the words of this line stand on, so both keys are stopped.
        ("Save <F2> Delete <Enter>", "Enter", "F3"),
        ("Save <F2> Delete <Enter>", "F2", "F3"),
        ("Save<F2> Delete<Enter>", "Enter", "F2"),
        ("Ctrl-End=Delete  End=Last", "CtrlEnd", "End"),
        ("To delete press Enter", "Enter", "F2"),
        ("Enter takes this line and later deletes the record", "Enter", "F2"),
        ("\u{2191} Delete", "Up", "Down"),
        ("\u{2190} Delete", "Backspace", "Up"),
        ("(F2/Enter) Delete", "Enter", "F3"),
    ] {
        assert!(line(text, stopped), "{stopped} in {text}");
        assert!(!line(text, free), "{free} in {text}");
    }
}

#[test]
fn words_that_only_look_like_keys_make_no_legend() {
    for text in ["Down payment", "Left over: 5", "Up to 10 boxes", "Right", "\u{2191} Search", "\u{2192} 5"] {
        assert!(screen(&[(5, 4, text)]).keys(&table()).is_empty(), "{text}");
    }
}
