//! Where free text may go in. The screens are drawn here, and none is copied from a program.

use finder::learn::danger::Press;
use finder::learn::look::{Around, At, Frame};
use finder::learn::place::{Form, No, Text, may};
use std::slice::from_ref;

const PLAIN: u8 = 0x07;
const LIT: u8 = 0x70;

fn table() -> text::Table {
    text::Table::by_name("cp437").expect("cp437")
}

fn screen(lines: &[(usize, usize, &str)]) -> Frame {
    let mut f = Frame { rows: 25, cursor: (24, 0), cells: vec![32; 2000], colours: vec![PLAIN; 2000] };
    for (row, col, words) in lines {
        for (i, c) in words.chars().enumerate() {
            f.cells[row * 80 + col + i] = table().byte(c).expect("a letter of cp437");
        }
    }
    f
}

/// These cells in the colour of a box, with the cursor on the first one.
fn at(mut f: Frame, (r, c, n): At) -> Frame {
    f.colours[r * 80 + c..r * 80 + c + n].fill(LIT);
    f.cursor = (r, c);
    f
}

fn cursor(mut f: Frame, row: usize, col: usize) -> Frame {
    f.cursor = (row, col);
    f
}

const LINES: [(usize, usize, &str); 3] = [(4, 5, "Add a boat     "), (5, 5, "Rent a boat    "), (6, 5, "Scrap all boats")];
const LINE: At = (4, 5, 15);

fn menu(line: usize) -> Frame {
    at(screen(&LINES), (4 + line, 5, 15))
}

const LABELS: [(usize, usize, &str); 2] = [(10, 40, "Boat name"), (12, 40, "Colour")];
const NAME: At = (10, 52, 20);
const COLOUR: At = (12, 52, 10);

/// The form beside its menu. Every box has its colour from the first moment, and the menu stays on the screen.
fn form() -> Frame {
    cursor(at(at(screen(&[&LINES[..], &LABELS[..]].concat()), COLOUR), NAME), 10, 52)
}

fn seen(way: &[Frame], opened: &[Frame], had: usize, wrote: bool) -> Form {
    let had = [NAME, COLOUR][..had].to_vec();
    Form { way: way.to_vec(), opened: opened.to_vec(), had, wrote }
}

fn text(at: At) -> Text {
    Text { at, given: false, walked: None, first: None }
}

fn typed(f: &Frame, form: &Form, t: &Text) -> Result<(), No> {
    may(f, &table(), &Press::Typed('S'), &Around::default(), form, Some(t))
}

fn enter(f: &Frame, form: &Form) -> Result<(), No> {
    may(f, &table(), &Press::Key("Enter".into()), &Around::default(), form, None)
}

fn ended(got: Result<(), No>) -> bool {
    matches!(got, Err(No::Ended(_)))
}

fn unknown(got: Result<(), No>) -> bool {
    matches!(got, Err(No::Unknown(_)))
}

#[test]
fn a_box_of_the_form_takes_text() {
    let s = seen(&[menu(0)], &[form()], 0, false);
    assert_eq!(typed(&form(), &s, &text(NAME)), Ok(()));
    let next = cursor(form(), 12, 52);
    assert_eq!(typed(&next, &Form { had: vec![NAME], ..s }, &text(COLOUR)), Ok(()));
}

#[test]
fn nothing_goes_in_without_a_proof() {
    let f = form();
    assert!(unknown(may(&f, &table(), &Press::Typed('S'), &Around::default(), &seen(&[menu(0)], &[form()], 0, false), None)), "no place");
    assert!(unknown(typed(&f, &Form::default(), &text(NAME))), "nobody saw the form open");
    let s = seen(&[menu(0)], &[form()], 0, false);
    assert!(unknown(typed(&cursor(form(), 0, 0), &s, &text(NAME))), "the cursor is somewhere else");
    assert!(unknown(typed(&f, &s, &text((10, 53, 5)))), "a part of a box");
    assert!(unknown(typed(&f, &s, &text((25, 0, 5)))) && unknown(typed(&f, &s, &text((3, 78, 5)))), "outside the screen");
    let half = Frame { cells: vec![32; 80], ..form() };
    assert!(unknown(typed(&f, &seen(&[half], &[form()], 0, false), &text(NAME))), "a screen that is not whole");
}

#[test]
fn the_lit_line_of_a_menu_never_takes_text() {
    // The form is over and the same line is lit again. The menu stood beside the form the whole time.
    let back = at(screen(&[&LINES[..], &LABELS[..]].concat()), LINE);
    for wrote in [false, true] {
        assert!(ended(typed(&back, &seen(&[menu(0)], &[form()], 2, wrote), &text(LINE))), "file changed: {wrote}");
    }
    // The next line is lit. Its words stood there before. A changed file says that the form is over, else nobody can tell.
    let next = at(screen(&LINES), (5, 5, 15));
    assert!(ended(typed(&next, &seen(&[menu(0)], &[form()], 2, true), &text((5, 5, 15)))));
    assert!(unknown(typed(&next, &seen(&[menu(0)], &[form()], 2, false), &text((5, 5, 15)))));
    // A key was lost on the way, and the learner still stands in the menu. Or the keys lead to another menu.
    assert!(ended(typed(&menu(0), &seen(&[menu(0)], &[menu(0)], 0, false), &text(LINE))));
    assert!(matches!(typed(&menu(0), &seen(&[screen(&[])], &[menu(0)], 0, false), &text(LINE)), Err(No::Walk(_))));
}

#[test]
fn the_small_box_of_a_menu_never_takes_text() {
    let lines = [(4, 5, "1. Add a boat"), (5, 5, "2. Rent a boat"), (6, 5, "3. Scrap all boats"), (9, 5, "Number:")];
    let small: At = (9, 13, 2);
    let first = at(screen(&lines), small);
    let mut again = first.clone();
    again.cells[9 * 80 + 13] = b'1'; // the last choice still stands in it
    for back in [&first, &again] {
        assert!(ended(typed(back, &seen(from_ref(&first), &[form()], 2, false), &text(small))), "it waited there before");
    }
    // Another menu than the ones on the way: after the form, and right where the form should open.
    assert!(unknown(typed(&first, &seen(&[menu(0)], &[form()], 2, false), &text(small))));
    assert!(unknown(typed(&first, &seen(&[menu(0)], from_ref(&first), 0, false), &text(small))));
    let asks = at(screen(&[(9, 5, "Your choice")]), (9, 18, 1));
    assert!(unknown(typed(&asks, &seen(&[menu(0)], from_ref(&asks), 0, false), &text((9, 18, 1)))));
}

#[test]
fn a_changed_file_ends_the_form() {
    let place: At = (20, 30, 12);
    let new = at(screen(&[&LINES[..], &LABELS[..], &[(20, 20, "Find")]].concat()), place);
    let s = |wrote| seen(&[menu(0)], &[form()], 2, wrote);
    assert!(ended(typed(&new, &s(true), &text(place))), "a place that the form did not show at first");
    assert_eq!(typed(&new, &s(false), &text(place)), Ok(()), "a form that draws its boxes one by one");
    // A program that writes after each box goes on with a box that the form showed from its first moment.
    assert_eq!(typed(&cursor(form(), 12, 52), &s(true), &text(COLOUR)), Ok(()));
}

#[test]
fn a_row_of_a_list_goes_on_after_a_changed_file() {
    // The program writes each box at once. The next one has no name, and its part of the line is as it was.
    let row = |cell: &str| screen(&[(3, 0, "Boat   │   │"), (4, 0, "       │"), (4, 8, cell), (4, 11, "│")]);
    let place: At = (4, 9, 1);
    let open = at(row(" 0 "), (4, 0, 7));
    let first = Form { had: vec![(4, 0, 7)], ..seen(&[menu(0)], &[open], 0, true) };
    let other = Form { had: vec![NAME], ..first.clone() };
    let next = |cell: &str| at(row(cell), place);
    assert_eq!(typed(&next("   "), &other, &text(place)), Ok(()), "its part of the line is as it was");
    assert!(ended(typed(&next("?  "), &other, &text(place))), "something new stands beside it");
    assert_eq!(typed(&next("?  "), &first, &text(place)), Ok(()), "a hint in the row that is being filled");
    let mut no_grid = next("?  ");
    no_grid.cells[4 * 80 + 7] = 32;
    assert!(ended(typed(&no_grid, &first, &text(place))), "the row is gone");
}

#[test]
fn new_words_under_the_cursor_are_no_box() {
    let list = at(screen(&[&LABELS[..], &[(16, 40, "Store it "), (17, 40, "Scrap it ")]].concat()), (16, 40, 9));
    assert!(unknown(typed(&list, &seen(&[menu(0)], &[form()], 2, false), &text((16, 40, 9)))));
}

#[test]
fn words_in_a_box_need_a_cursor_that_walks() {
    let red = |col: usize| cursor(at(screen(&[&LABELS[..], &[(12, 52, "Red")]].concat()), COLOUR), 12, col);
    let s = seen(&[menu(0)], &[red(52)], 1, false);
    let walked = |a: Frame, b: Frame, c: Frame| Text { walked: Some((a, b, c)), ..text(COLOUR) };
    assert!(matches!(typed(&red(52), &s, &text(COLOUR)), Err(No::Walk(_))));
    assert_eq!(typed(&red(52), &s, &walked(red(52), red(53), red(52))), Ok(()));
    assert!(unknown(typed(&red(52), &s, &walked(red(52), red(52), red(52)))), "it does not move");
    assert!(unknown(typed(&red(52), &s, &walked(red(52), red(56), red(52)))), "it jumps to another word");
    assert!(unknown(typed(&red(52), &s, &walked(red(52), cursor(form(), 12, 53), red(52)))), "something else changed");
    // Letters that we typed there ourselves are no words of the program.
    let ours = Around { ours: vec![COLOUR], ..Around::default() };
    assert_eq!(may(&red(52), &table(), &Press::Typed('S'), &ours, &seen(&[menu(0)], &[form()], 1, false), Some(&text(COLOUR))), Ok(()));
}

#[test]
fn one_lit_letter_needs_a_name_and_no_other_letters_around() {
    let one: At = (8, 20, 1);
    let ask = |lines: &[(usize, usize, &str)]| {
        let f = at(screen(lines), one);
        typed(&f, &seen(&[menu(0)], from_ref(&f), 1, false), &text(one))
    };
    assert_eq!(ask(&[(8, 10, "Rented"), (8, 20, "N")]), Ok(()));
    assert!(unknown(ask(&[(8, 20, "A")])));
    assert!(unknown(ask(&[(8, 10, "Drive"), (8, 20, "A"), (9, 20, "B")])));
}

#[test]
fn the_rest_waits_for_the_first_letter() {
    let after = |letter: &str| cursor(at(at(screen(&[&LINES[..], &LABELS[..], &[(10, 52, letter)]].concat()), COLOUR), NAME), 10, 53);
    let s = seen(&[menu(0)], &[form()], 0, false);
    let rest = |now: &Frame| typed(now, &s, &Text { first: Some((form(), 's')), ..text(NAME) });
    assert_eq!(rest(&after("s")), Ok(()));
    assert_eq!(rest(&after("S")), Ok(()), "a box can make capitals");
    assert!(matches!(rest(&form()), Err(No::Nothing(_))), "nothing happened");
    assert!(unknown(rest(&after("x"))), "another letter");
    assert!(unknown(rest(&cursor(after("s"), 12, 52))), "the cursor went away");
    let mut other = after("s");
    other.cells[20 * 80] = b'!';
    assert!(unknown(rest(&other)), "something else changed");
    let clock = Around { moving: vec![20 * 80], ..Around::default() };
    let t = Text { first: Some((form(), 's')), ..text(NAME) };
    assert_eq!(may(&other, &table(), &Press::Typed('S'), &clock, &s, Some(&t)), Ok(()), "a clock is nothing");
}

#[test]
fn a_given_text_stays_out_of_a_menu_too() {
    let given = |at| Text { given: true, ..text(at) };
    let word = cursor(screen(&[(9, 5, "Password")]), 9, 15);
    assert_eq!(typed(&word, &Form::default(), &given((9, 15, 60))), Ok(()));
    assert!(unknown(typed(&menu(0), &Form::default(), &given(LINE))));
    let mut star = cursor(word.clone(), 9, 16);
    star.cells[9 * 80 + 15] = b'*';
    let rest = |now: &Frame| typed(now, &Form::default(), &Text { first: Some((word.clone(), 'x')), ..given((9, 15, 60)) });
    assert_eq!(rest(&star), Ok(()));
    assert!(matches!(rest(&word), Err(No::Nothing(_))));
    assert!(unknown(rest(&cursor(star, 3, 3))));
}

#[test]
fn enter_takes_no_line_of_a_menu_after_the_form() {
    let s = seen(&[menu(0)], &[form()], 2, false);
    let back = at(screen(&[&LINES[..], &LABELS[..]].concat()), LINE);
    assert!(ended(enter(&back, &s)));
    assert_eq!(enter(&form(), &s), Ok(()));
    assert_eq!(enter(&back, &seen(&[menu(0)], &[], 0, false)), Ok(()), "on the way to the form a person said it");
}

#[test]
fn after_the_form_opened_a_letter_is_only_an_answer() {
    let letter = |f: &Frame, form: &Form| may(f, &table(), &Press::Command('S'), &Around::default(), form, None);
    let s = seen(&[menu(0)], &[form()], 2, false);
    // "Scrap all boats" is no word that we know as dangerous, and S starts it.
    assert!(unknown(letter(&menu(0), &s)));
    assert_eq!(letter(&menu(0), &seen(&[], &[], 0, false)), Ok(()), "on the way to the form a person said it");
    let asks = cursor(screen(&[(20, 5, "Save this boat? (S/N)")]), 20, 27);
    assert_eq!(letter(&asks, &s), Ok(()));
}

#[test]
fn a_box_that_was_emptied_for_a_new_record_is_a_box() {
    let old = |name: &str| at(screen(&[&LABELS[..], &[(10, 52, name)]].concat()), NAME);
    assert_eq!(typed(&old(""), &seen(&[old("Marlin")], &[old("")], 0, false), &text(NAME)), Ok(()));
    // The same words stay: a list or a menu can do that too.
    assert!(ended(typed(&old("Marlin"), &seen(&[old("Marlin")], &[old("Marlin")], 0, false), &text(NAME))));
}

#[test]
fn a_dangerous_word_still_comes_first() {
    let f = at(screen(&[(4, 5, "Delete a boat")]), (4, 5, 13));
    assert!(matches!(typed(&f, &seen(&[screen(&[])], from_ref(&f), 0, false), &text((4, 5, 13))), Err(No::Danger(_))));
}
