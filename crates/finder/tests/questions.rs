//! What may be answered with Yes. The screens are drawn here. None is copied from a program.

use finder::learn::danger::{Press, refused};
use finder::learn::look::Frame;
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
            f.cells[row * 80 + col + i] = t.byte(c).expect("a letter of cp437");
        }
        if let Some(at) = words.find("/N)").or(words.find("/E)")) {
            f.cursor = (*row, col + words[..at].chars().count() + 4);
        }
    }
    f
}

fn yes(f: &Frame) -> Option<String> {
    let yes = f.asks(&table()).expect("a question").yes;
    refused(f, &table(), &Press::Command(yes))
}

fn no(f: &Frame) -> Option<String> {
    let no = f.asks(&table()).expect("a question").no;
    refused(f, &table(), &Press::Command(no))
}

fn enter(f: &Frame) -> Option<String> {
    refused(f, &table(), &Press::Key("Enter".into()))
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
    let framed = window(&[(10, 23, "Delete all records?"), (11, 23, "Are you sure (Y/N)")]);
    let gap = window(&[(9, 23, "Delete all records?"), (12, 23, "Save changes (Y/N)")]);
    let title = window(&[(8, 24, " Exclusao "), (11, 23, "Dados corretos (S/N)")]);
    let bare = screen(&[(10, 23, "Delete all records?"), (11, 23, "Save changes (Y/N)")]);
    let wide = window(&[(9, 23, "D E L E T E"), (11, 23, "Save changes (Y/N)")]);
    let same_row = screen(&[(11, 5, "Delete      record is correct (Y/N)")]);
    for (n, f) in [framed, gap, title, bare, wide, same_row].iter().enumerate() {
        assert_eq!(f.asks(&table()).expect("a question").judged, Judged::Danger, "screen {n}");
        assert!(yes(f).is_some(), "screen {n}: Yes");
        assert!(enter(f).is_some(), "screen {n}: Enter can be Yes");
        assert!(refused(f, &table(), &Press::Told('Y')).is_some(), "screen {n}: also when a person says it");
        assert_eq!(no(f), None, "screen {n}: No stays possible");
    }
}

#[test]
fn heading_in_another_colour_above_a_bare_question_counts() {
    let mut f = screen(&[(10, 23, "Delete all records?"), (11, 23, "Save changes (Y/N)")]);
    f.colours[10 * 80..11 * 80].fill(0x4f);
    assert!(yes(&f).is_some());
}

#[test]
fn question_without_known_words_is_not_yes() {
    for words in [
        "Poistetaanko kaikki (K/E)",
        "Haluatko (K/N)",
        "Are you sure (Y/N)",
        "Continue (Y/N)",
        "Confirma (S/N)",
        "Quit without saving (Y/N)",
        "Nao gravar (S/N)",
    ] {
        let f = window(&[(11, 23, words)]);
        let a = f.asks(&table()).expect("a question");
        assert_eq!(a.judged, Judged::Unknown, "{words}");
        assert!(yes(&f).is_some(), "{words}: Yes");
        assert!(enter(&f).is_some(), "{words}: Enter");
        assert_eq!(no(&f), None, "{words}: No");
        assert_eq!(refused(&f, &table(), &Press::Told(a.yes)), None, "{words}: a person may settle it");
    }
}

#[test]
fn one_more_record_still_works() {
    for words in ["One more record (Y/N)", "Deseja cadastrar (S/N)", "Os dados estao corretos (S/N)", "Save this record (Y/N)"] {
        let f = window(&[(11, 23, words)]);
        assert_eq!(f.asks(&table()).expect("a question").judged, Judged::Harmless, "{words}");
        assert_eq!(yes(&f), None, "{words}");
        assert_eq!(enter(&f), None, "{words}");
    }
}

#[test]
fn delete_word_outside_the_window_does_not_block() {
    let f = window(&[(3, 2, "7. Delete a record"), (11, 2, "Print"), (20, 2, "F4=Delete"), (11, 23, "One more record (Y/N)")]);
    assert_eq!(f.asks(&table()).expect("a question").judged, Judged::Harmless);
    assert_eq!(yes(&f), None);
}

#[test]
fn row_of_answers_is_judged_by_its_dialog() {
    let row = |head: &'static str| {
        let mut f = window(&[(10, 23, head), (12, 26, "Yes"), (12, 36, "No")]);
        f.cursor = (12, 26);
        f.colours[12 * 80 + 26..12 * 80 + 29].fill(0x70);
        f
    };
    for (head, free) in [("Delete all records?", false), ("Haluatko jatkaa?", false), ("Save this record?", true)] {
        let f = row(head);
        assert_eq!(enter(&f).is_none(), free, "{head}: Enter");
        assert_eq!(refused(&f, &table(), &Press::Choose((12, 26, 3))).is_none(), free, "{head}: choose");
    }
}

#[test]
fn letter_for_yes_without_brackets_looks_around() {
    let mut f = window(&[(10, 23, "Delete all records?"), (11, 23, "Y=Yes  N=No")]);
    f.cursor = (11, 36);
    assert!(refused(&f, &table(), &Press::Command('Y')).is_some());
    assert_eq!(refused(&f, &table(), &Press::Command('N')), None);
}

#[test]
fn menu_line_that_goes_on_below_keeps_its_key() {
    let f = screen(&[(5, 10, "1. New record"), (6, 10, "2. All old records:"), (7, 13, "delete them")]);
    assert!(refused(&f, &table(), &Press::Command('2')).is_some());
    assert_eq!(refused(&f, &table(), &Press::Command('1')), None);
}

#[test]
fn hint_beside_another_box_does_not_stop_the_form() {
    let mut f = screen(&[(5, 10, "Name"), (9, 10, "Member (Y/N)")]);
    f.cursor = (5, 20);
    f.colours[5 * 80 + 20..5 * 80 + 40].fill(0x70);
    assert_eq!(refused(&f, &table(), &Press::Typed('A')), None);
    assert_eq!(enter(&f), None);
}

#[test]
fn spaces_and_order_of_the_two_letters_do_not_hide_a_question() {
    for words in ["Delete all [ Y / N ]", "Delete all (N/Y)"] {
        let mut f = window(&[(11, 23, words)]);
        f.cursor = (11, 45);
        let a = f.asks(&table()).expect("a question");
        assert_eq!((a.yes, a.no), ('Y', 'N'), "{words}");
        assert!(yes(&f).is_some() && enter(&f).is_some(), "{words}");
    }
}
