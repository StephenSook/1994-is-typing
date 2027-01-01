//! What a screen asks, and which keys it names. The screens are drawn here. None is copied from a program.

use finder::learn::look::{Around, Asks, Frame};
use finder::learn::words::{Judged, Role};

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

/// The learner gives no answer to a question that it cannot read, and a person answers it.
#[test]
fn only_known_words_are_harmless() {
    for words in ["Poistetaanko kaikki (K/E)", "Haluatko (K/N)", "Are you sure (Y/N)", "Continue (Y/N)", "Confirma (S/N)", "New (K/E)"] {
        assert_eq!(ask(&window(&[(11, 23, words)])).judged, Judged::Unknown, "{words}");
    }
    for words in ["One more record (Y/N)", "Deseja cadastrar (S/N)", "Os dados estao corretos (S/N)", "Save this record (Y/N)"] {
        for f in [window(&[(11, 23, words)]), screen(&[(11, 23, words)]), window(&[(10, 23, words), (11, 23, "Are you sure (Y/N)")])] {
            assert_eq!(ask(&f).judged, Judged::Harmless, "{words}");
        }
    }
    for words in
        ["Nao gravar (S/N)", "Record not saved. Add (Y/N)", "Save or lose it (Y/N)", "Discard new record (Y/N)", "Sair do cadastro (S/N)"]
    {
        assert_ne!(ask(&window(&[(11, 23, words)])).judged, Judged::Harmless, "{words}");
    }
    for f in [
        window(&[(10, 23, "Quit without saving?"), (11, 23, "Are you sure (Y/N)")]),
        screen(&[(1, 5, "1. New record"), (22, 5, "Are you sure (Y/N)")]),
        screen(&[(21, 5, "1. New record"), (22, 5, "Are you sure (Y/N)")]),
        window(&[(9, 23, "New record"), (12, 23, "Are you sure (Y/N)")]),
    ] {
        assert_ne!(ask(&f).judged, Judged::Harmless, "{}", ask(&f).text);
    }
}

#[test]
fn our_own_values_and_a_clock_are_no_part_of_a_question() {
    let at = |name: &'static str, time: &'static str| screen(&[(10, 5, time), (11, 5, name), (11, 23, "Take it (Y/N)")]);
    let around = Around { ours: vec![(11, 5, 15)], moving: vec![10 * 80 + 12], ..Around::default() };
    let asks = at("Sample New 12", "03:13:51").asks(&table(), &around).expect("a question");
    assert_eq!(asks.text, "Take it (Y/N)");
    assert_eq!(asks.judged, Judged::Unknown, "New in our own value does not make it harmless");
}
