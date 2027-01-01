//! What may be answered with Yes. The screens are drawn here. None is copied from a program.

use finder::learn::danger::{self, Press};
use finder::learn::look::{self, Around, Asks, At, Frame, Told, Under};
use finder::learn::private::Private;
use finder::learn::words::{Judged, Role, dangerous as dangerous_word};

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

/// The word behind one key can be the name of another key. A key that deletes, erases or leaves is never the key for a new record.
#[test]
fn the_word_of_a_key_is_no_key() {
    let all =
        |line: &str| -> Vec<(String, String)> { screen(&[(24, 2, line)]).keys(&table()).into_iter().map(|s| (s.key, s.word)).collect() };
    let is = |key: &str, word: &str| (key.to_owned(), word.to_owned());
    // The foot line of Alankar.
    assert_eq!(
        all("F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu"),
        [
            is("F2", "print"),
            is("F4", "edit"),
            is("F7", "select"),
            is("Delete", "delete"),
            is("Insert", "insert"),
            is("Esc", "go to main menu")
        ]
    );
    assert_eq!(all("F3=End  INS=New"), [is("F3", "End"), is("Insert", "New")]);
    let add = |lines: &[(usize, usize, &str)]| -> Vec<String> {
        screen(lines).keys(&table()).into_iter().filter(|s| s.role == Role::Add).map(|s| s.key).collect()
    };
    for (line, key) in [
        ("DEL-delete  INS-insert", "Insert"),
        ("INS=insert DEL=delete", "Insert"),
        ("DEL=delete INS=insert", "Insert"),
        ("INS: insert  DEL: delete", "Insert"),
        ("Del Delete  Ins Insert", "Insert"),
        ("F2-delete F3-new", "F3"),
        ("F3-new F2-delete", "F3"),
        ("F2=Insert  F3=Delete", "F2"),
        ("F2=Delete  F3=Insert", "F3"),
        ("F8-erase F9=Add  F10:quit", "F9"),
        ("<Del> Delete  <Ins> Insert", "Insert"),
    ] {
        assert_eq!(add(&[(24, 2, line)]), [key], "{line}");
    }
    // No key at all is better than one of these.
    for line in [
        "DEL-delete New",
        "DEL=New",
        "Delete  INS",
        "Delete New",
        "ESC-new",
        "F2=New or delete",
        "F2-quit new",
        "F3=erase  New",
        "F3-Delete Insert",
    ] {
        assert!(add(&[(24, 2, line)]).is_empty(), "{line}: {:?}", add(&[(24, 2, line)]));
    }
    // The same key says two things on two lines.
    assert!(add(&[(3, 2, "F5=New"), (24, 2, "F5=Delete")]).is_empty());
    assert!(add(&[(3, 2, "F5=Quit"), (24, 2, "F5=New")]).is_empty());
}

/// A question that nobody can read, and this foot line.
fn foot(line: &str) -> Frame {
    let mut f = screen(&[(11, 23, "Poistetaanko kaikki (K/E)"), (24, 2, line)]);
    f.cursor = (11, 49);
    f
}

/// Two keys with one word. Each of them is an answer.
#[test]
fn keys_that_stand_together_share_their_word() {
    let out = |line: &str, key: &str| danger::unread(&foot(line), &table(), &Press::Key(key.into()), &Around::default()).is_some();
    let words =
        ["OK", "Yes", "Sim", "Si", "Ja", "Oui", "Confirma", "Conferma", "Confirmar", "Aceptar", "Aceitar", "Accetta", "Akzeptieren"];
    for (word, away) in words
        .iter()
        .map(|w| (w, false))
        .chain(["Delete", "Sair", "Salir", "Abbruch, exit", "Excluir", "Borrar", "Loeschen", "Quit"].iter().map(|w| (w, true)))
    {
        for line in [
            format!("F10 or Enter: {word}"),
            format!("F10/Enter={word}"),
            format!("F10 - Enter = {word}"),
            format!("Enter, F10 = {word}"),
            format!("F10 ou Enter - {word}"),
            format!("F10 o Enter: {word}"),
            format!("F10 oder Enter: {word}"),
            format!("<F10> <Enter> {word}"),
            format!("[F10]/[Enter] {word}"),
            format!("F10   Enter   {word}"),
            format!("{word}<F10>"),
        ] {
            assert!(out(&line, "F10"), "F10 in {line}");
            assert!(out(&line, "Enter") || !line.contains("Enter"), "Enter in {line}");
            assert!(away || !out(&line, "F9"), "F9 in {line}");
        }
        // The same for the keys that a map names as dangerous.
        let all: Vec<String> = foot(&format!("F5 or F6: {word}")).dangerous_keys(&table()).into_iter().map(|s| s.key).collect();
        let both = |key: &str| all.iter().any(|k| k == key) == dangerous_word(word);
        assert!(both("F5") && both("F6"), "{word}: {all:?}");
    }
    // A person answered this question with this word. Then both keys go in, and no third one.
    let f = foot("F10 or Enter: OK  F9=Yes");
    let text = ask(&f).text;
    let told = [(text.as_str(), "OK")];
    assert!(press(&f, Press::Key("F9".into()), &told).is_some());
}

/// The reading of c4fe243 and later, before the word of a key could end at the next key. It is written down here to compare with.
fn before(line: &str) -> Vec<(String, String)> {
    const NAMES: [(&str, &str); 12] = [
        ("ENTER", "Enter"),
        ("ESC", "Esc"),
        ("END", "End"),
        ("INS", "Insert"),
        ("INSERT", "Insert"),
        ("DEL", "Delete"),
        ("DELETE", "Delete"),
        ("F2", "F2"),
        ("F3", "F3"),
        ("F9", "F9"),
        ("F10", "F10"),
        ("HOME", "Home"),
    ];
    let border = |c: char| matches!(c, '─'..='▟' | '|');
    let line: Vec<char> = line.chars().collect();
    let (mut got, mut i) = (Vec::new(), 0);
    while i < line.len() {
        let at = i;
        while i < line.len() && line[i].is_ascii_alphanumeric() {
            i += 1;
        }
        let name = line[at..i].iter().collect::<String>().to_ascii_uppercase();
        if let Some((_, key)) = NAMES.iter().find(|(n, _)| *n == name) {
            let (before, after): (String, String) = (line[..at].iter().collect(), line[i..].iter().collect());
            let closed = after.trim_start_matches([' ', '>', ')', ']', '}']);
            let named = closed.trim_start_matches(['-', '=', ':', '─', ' ']);
            let left = before.trim_end_matches(['<', '(', '[', '{']);
            let word: String = if named == closed && left != before && left.ends_with(char::is_alphanumeric) {
                left.rsplit(|c: char| c == ' ' || border(c)).next().unwrap_or_default().to_owned()
            } else {
                let whole = named.split("  ").next().unwrap_or_default();
                let words = whole.split(|c: char| border(c) || matches!(c, '<' | '[' | '(' | '>')).next().unwrap_or_default();
                words.trim().chars().take(24).collect()
            };
            got.push(((*key).to_owned(), word));
        }
        i += usize::from(i == at);
    }
    got
}

/// Invented foot lines: no key that the reading before kept out may go in now.
#[test]
fn the_new_reading_keeps_out_every_key_that_the_old_one_kept_out() {
    let keys = ["F2", "F3", "F9", "F10", "Enter", "ESC", "END", "INS", "Insert", "DEL", "Delete", "Home", "<F10>", "[F2]", "(Enter)"];
    let words = [
        "OK",
        "Yes",
        "Sim",
        "Ja",
        "Conferma",
        "Aceptar",
        "delete",
        "Excluir",
        "Drucken",
        "new",
        "insert",
        "quit",
        "Sair",
        "menu",
        "go to main menu",
        "Hilfe",
    ];
    let between = [" ", "  ", "   ", "-", "=", ": ", " - ", " = ", "/", ", ", " or ", " oder ", " ou ", "|", "", "<", "> "];
    let mut seed = 0x1994_u64;
    let mut pick = |n: usize| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        usize::try_from(seed >> 33).expect("31 bits") % n
    };
    let (mut kept, mut dangerous) = (0, 0);
    for _ in 0..2500 {
        let mut line = String::new();
        for _ in 0..2 + pick(8) {
            let piece = if pick(3) < 2 { keys[pick(keys.len())] } else { words[pick(words.len())] };
            let next = format!("{line}{piece}{}", between[pick(between.len())]);
            if next.chars().count() > 76 {
                break;
            }
            line = next;
        }
        let f = foot(&line);
        let danger: Vec<String> = f.dangerous_keys(&table()).into_iter().map(|s| s.key).collect();
        for (key, word) in before(&line) {
            if finder::learn::words::says_yes(&word) {
                kept += 1;
                assert!(danger::unread(&f, &table(), &Press::Key(key.clone()), &Around::default()).is_some(), "{key} ({word}) in {line:?}");
            }
            if dangerous_word(&word) {
                dangerous += 1;
                assert!(danger.contains(&key), "{key} ({word}) in {line:?}");
            }
        }
    }
    assert!(kept > 800 && dangerous > 800, "{kept} {dangerous}: the lines say too little");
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
    // Only what we typed ourselves and a clock that was seen going on may differ.
    let moving = |now: &Frame, told| {
        let mut before = now.clone();
        before.cells[77] = b'1';
        Around { ours: vec![(3, 12, 10)], since: vec![before], told, ..Around::default() }
    };
    let said = told(&f, "F3", &moving(&f, vec![]));
    let mut later = f.clone();
    later.cells[3 * 80 + 12] = b'A';
    later.cells[77] = b'9';
    assert!(may(&later, f3(), moving(&later, said.clone())));
    let still = Around { since: vec![later.clone()], ..moving(&later, said.clone()) };
    assert!(!may(&later, f3(), still), "nobody saw this time go on");
    later.cells[77] = b'x';
    assert!(!may(&later, f3(), moving(&later, said)), "a letter is no clock");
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

fn named(f: &Frame, since: &[&Frame]) -> String {
    danger::screen(f, &table(), &Around { since: since.iter().map(|f| (*f).clone()).collect(), ..Around::default() }, None).0
}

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
        assert!(!danger::calm(&menu(a, at), &table(), &around), "{a} {b}");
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
            assert!(!danger::calm(now, &table(), &around), "{way:?}");
            // Not even a yes without a screen fits it.
            let told = vec![Told { question: String::new(), answer: "F3".into() }];
            assert!(refused(now, &table(), &Press::Key("F3".into()), &Around { told, ..around }).is_some());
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
    assert!(!danger::calm(&other("1:03:24am"), &table(), &around));
    assert!(danger::calm(&first[1], &table(), &around));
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
    let whole = |b: &&At| (0..b.2).all(|i| now.cells[b.0 * 80 + b.1 + i] == form.cells[b.0 * 80 + b.1 + i]);
    let around = Around {
        ours: ours.iter().filter(whole).copied().collect(),
        under: Some(Under { screen: form.clone(), ours: ours.to_vec() }),
        ..Around::default()
    };
    danger::screen(now, &table(), &around, None).0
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
    // Nobody saw the form alone, so all letters count as they always did.
    let plain = |texts| danger::screen(&window_over(&form_with(texts), (5, 18), &ASKS), &table(), &Around::default(), None).0;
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
    let (f, enter) = (shows("MISCO"), Press::Key("Enter".into()));
    let said = vec![Told { question: danger::screen(&f, &table(), &Around::default(), None).0, answer: "Enter".into() }];
    let private = || Private { texts: vec!["MISCO".into()], salt: "abc".into(), ..Private::default() };
    let may = |f: &Frame, press: &Press, around: Around| refused(f, &table(), press, &around).is_none();
    assert!(may(&f, &enter, Around { told: said.clone(), ..Around::default() }));
    assert!(!may(&f, &enter, Around { told: said.clone(), private: private(), ..Around::default() }), "a yes of an earlier run");
    assert!(may(&f, &enter, Around { said: said.clone(), private: private(), ..Around::default() }));
    assert!(!may(&f, &Press::Key("F3".into()), Around { said: said.clone(), private: private(), ..Around::default() }));
    assert!(!may(&shows("MISCA"), &enter, Around { said, private: private(), ..Around::default() }), "another screen");
}
