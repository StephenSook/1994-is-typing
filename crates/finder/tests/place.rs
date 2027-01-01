//! Where free text may go in. The screens are drawn here, and none is copied from a program.

use finder::learn::danger::Press;
use finder::learn::look::{Around, At, Frame};
use finder::learn::place::{Form, No, Text, may, shows};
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
    Text { at, given: false, walked: None, typed: None, shop: false, filled: None }
}

fn typed(f: &Frame, form: &Form, t: &Text) -> Result<(), No> {
    may(f, &table(), &Press::Typed('S'), &Around::default(), form, Some(t))
}

fn enter(f: &Frame, form: &Form) -> Result<(), No> {
    may(f, &table(), &Press::Key("Enter".into()), &Around::default(), form, None)
}

#[test]
fn the_ground_between_two_boxes_is_no_box() {
    let two = at(at(screen(&[(9, 5, "Code"), (9, 40, "Section")]), (9, 12, 6)), (9, 50, 8));
    assert_eq!(two.here(&table()), Some((9, 50, 8)), "the cursor is in the second box");
    assert_eq!(cursor(two.clone(), 9, 18).here(&table()), Some((9, 12, 6)), "just behind the first one");
}

#[test]
fn our_own_question_mark_is_no_question() {
    let lines = [&LINES[..], &LABELS[..], &[(11, 40, "Street"), (11, 52, "why?")]].concat();
    let f = cursor(at(at(at(screen(&lines), (11, 52, 20)), NAME), COLOUR), 12, 52);
    let form = seen(&[menu(0)], &[cursor(form(), 10, 52)], 1, false);
    let go = |ours: Vec<At>| may(&f, &table(), &Press::Typed('S'), &Around { ours, ..Around::default() }, &form, Some(&text(COLOUR)));
    assert!(unknown(go(vec![])), "nobody typed it, so the program asks");
    assert_eq!(go(vec![(11, 52, 20)]), Ok(()));
}

fn ended(got: Result<(), No>) -> bool {
    matches!(got, Err(No::Ended(_)))
}

fn unknown(got: Result<(), No>) -> bool {
    matches!(got, Err(No::Unknown(_)))
}

fn differs(got: Result<(), No>) -> bool {
    matches!(got, Err(No::Differs(_)))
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
    // Another menu than the ones on the way, right where the form should open.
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
    let rest = |now: &Frame| typed(now, &s, &Text { typed: Some((form(), "s".into())), ..text(NAME) });
    assert_eq!(rest(&after("s")), Ok(()));
    assert_eq!(rest(&after("S")), Ok(()), "a box can make capitals");
    assert!(matches!(rest(&form()), Err(No::Nothing(_))), "nothing happened");
    assert!(differs(rest(&after("x"))), "another letter");
    assert!(unknown(rest(&cursor(after("s"), 12, 52))), "the cursor went away");
    let mut other = after("s");
    other.cells[20 * 80] = b'!';
    assert!(unknown(rest(&other)), "something else changed");
    let clock = Around { moving: vec![20 * 80], ..Around::default() };
    let t = Text { typed: Some((form(), "s".into())), ..text(NAME) };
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
    let rest = |now: &Frame| typed(now, &Form::default(), &Text { typed: Some((word.clone(), "x".into())), ..given((9, 15, 60)) });
    assert_eq!(rest(&star), Ok(()));
    assert!(matches!(rest(&word), Err(No::Nothing(_))));
    assert!(unknown(rest(&cursor(star, 3, 3))));
    let mut words = word.clone();
    words.cells[9 * 80 + 15..9 * 80 + 19].copy_from_slice(b"View");
    assert!(differs(rest(&words)), "words that nobody typed");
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
    assert!(matches!(typed(&f, &seen(&[screen(&[])], from_ref(&f), 0, false), &text((4, 5, 13))), Err(No::Allow { .. })));
}

const CHOICE: [(usize, usize, &str); 3] = [(4, 5, "A. Add"), (5, 5, "D. Delete all"), (9, 5, "Choice:")];

/// The place as the first one of a form that just opened.
fn first(lines: &[(usize, usize, &str)], place: At) -> Result<(), No> {
    let f = at(screen(lines), place);
    typed(&f, &seen(&[screen(&[])], from_ref(&f), 0, false), &text(place))
}

#[test]
fn a_place_for_a_choice_takes_no_text_whatever_its_width() {
    for n in [1, 2, 3, 4, 20] {
        assert!(
            matches!(first(&[CHOICE[0], CHOICE[1], (9, 5, "Number:")], (9, 16, n)), Err(No::Allow { .. })),
            "a dangerous line, {n} cells"
        );
        assert!(unknown(first(&[CHOICE[0], CHOICE[2]], (9, 16, n))), "the name of the place, {n} cells");
        assert!(unknown(first(&[(9, 5, "Your choice")], (9, 18, n))), "the words, {n} cells");
    }
    // Numbers in front of the names of boxes are no menu.
    let f = at(at(at(screen(&[(4, 5, "1. Name"), (5, 5, "2. Street"), (6, 5, "3. Town")]), (6, 16, 9)), (5, 16, 9)), (4, 16, 9));
    assert_eq!(typed(&f, &seen(&[screen(&[])], from_ref(&f), 0, false), &text((4, 16, 9))), Ok(()));
}

#[test]
fn a_row_of_numbers_needs_a_cursor_that_walks() {
    assert!(matches!(first(&[(4, 5, "1001"), (5, 5, "1002")], (4, 5, 4)), Err(No::Walk(_))));
    assert_eq!(first(&[(4, 5, "Price"), (4, 16, "   0.00")], (4, 16, 7)), Ok(()), "zeros are an empty box");
}

#[test]
fn a_question_takes_no_text() {
    for words in ["Overwrite all?", "Save?", "Save? (Y/N)", "Go on?", "Really go on? (Y/N)", "Save (Y/N)", "Delete it (Y/N)"] {
        for n in [1, 4] {
            assert!(first(&[(9, 5, words)], (9, 30, n)).is_err(), "{words} {n}");
        }
    }
    assert!(first(&[(8, 5, "Go on with all of it?")], (9, 5, 1)).is_err(), "the question stands above");
}

#[test]
fn a_yes_or_no_of_the_form_is_a_box() {
    let ask = |words: &str, after: bool| {
        let f = screen(&[(9, 5, words), (11, 5, "Town")]);
        let f = at(if after { at(f, (11, 30, 9)) } else { f }, (9, 30, 1));
        let around = Around { before: Some(f.clone()), ..Around::default() };
        may(&f, &table(), &Press::Typed('N'), &around, &seen(&[screen(&[])], from_ref(&f), 0, false), Some(&text((9, 30, 1))))
    };
    assert_eq!(ask("Active (Y/N)", true), Ok(()));
    assert!(ask("Active (Y/N)", false).is_err(), "nothing comes after it, so it can be the last question");
    for words in ["Active? (Y/N)", "Save (Y/N)", "Delete (Y/N)"] {
        assert!(ask(words, true).is_err(), "{words}");
    }
}

#[test]
fn the_place_shows_exactly_what_was_typed() {
    let before = at(screen(&[(9, 5, "Name")]), (9, 16, 8));
    let now = |shown: &str| cursor(at(screen(&[(9, 5, "Name"), (9, 16, shown)]), (9, 16, 8)), 9, 16 + shown.len().min(7));
    let after = |typed_so_far: &str, shown: &str| {
        let t = Text { typed: Some((before.clone(), typed_so_far.into())), ..text((9, 16, 8)) };
        typed(&now(shown), &seen(&[], from_ref(&before), 0, false), &t)
    };
    assert_eq!(after("A", "A"), Ok(()));
    let filled = at(screen(&[(9, 5, "Name"), (9, 16, "________")]), (9, 16, 8));
    let one = cursor(at(screen(&[(9, 5, "Name"), (9, 16, "______19")]), (9, 16, 8)), 9, 23);
    assert!(shows(&filled, &one, &table(), (9, 16, 8), "19") && !shows(&filled, &one, &table(), (9, 16, 8), "1"));
    assert_eq!(after("del", "DEL"), Ok(()), "our own letters are no danger");
    for (typed_so_far, shown) in [("A", "Add"), ("AB", "Delete"), ("AB", "A"), ("AB", "ABC"), ("AB", "ab"), ("X", "View"), ("1", "Add")] {
        assert!(differs(after(typed_so_far, shown)), "{typed_so_far} and {shown}");
    }
}

#[test]
fn numbers_dates_and_sums_run_along() {
    let step = |old: &str, typed_so_far: &str, shown: &str, sum: (&str, &str)| {
        let f = |shown: &str, sum: &str| at(screen(&[(9, 5, "Price"), (9, 16, shown), (20, 5, sum)]), (9, 16, 8));
        let (before, now) = (f(old, sum.0), cursor(f(shown, sum.1), 9, 20));
        let t = Text { typed: Some((before.clone(), typed_so_far.into())), ..text((9, 16, 8)) };
        typed(&now, &seen(&[], from_ref(&before), 0, false), &t)
    };
    assert_eq!(step("    0.00", "12.5", "   12.5 ", ("Total    0.00", "Total   12.50")), Ok(()));
    assert_eq!(step("  /  /  ", "05", "05/  /  ", ("", "")), Ok(()));
    assert!(step("    0.00", "1", "    1.00", ("Total    0.00", "Delete   0.00")).is_err());
    assert!(step("    0.00", "1", "    1.00", ("Total", "Total   1 2 3")).is_err(), "no number stood there");
    assert!(step("    0.00", "1", "    1.00", ("Part A1", "Part 51")).is_err(), "a letter is no part of a number");
}

#[test]
fn a_place_that_is_emptied_shows_less_and_nothing_new() {
    let f = |shown: &str| at(screen(&[(9, 5, "Name"), (9, 16, shown)]), (9, 16, 4));
    let after = |shown: &str| {
        let t = Text { typed: Some((f("1234"), String::new())), ..text((9, 16, 4)) };
        typed(&f(shown), &seen(&[], &[f("1234")], 0, false), &t)
    };
    assert_eq!((after("123"), after("234"), after("")), (Ok(()), Ok(()), Ok(())));
    assert!(differs(after("View")) && differs(after("DEL")));
}

#[test]
fn a_letter_in_the_place_of_a_clock_is_no_clock() {
    let f = at(screen(&[(9, 0, "Delete? (Y/N)")]), (9, 16, 1));
    let around = Around { moving: (9 * 80..9 * 80 + 13).collect(), ..Around::default() };
    assert!(f.hidden(&table(), &around).iter().all(|i| !f.letters(&table(), 9)[i - 720].is_alphabetic()));
}

#[test]
fn a_short_key_that_was_emptied_is_a_box() {
    let place: At = (9, 16, 3);
    let f = |shown: &str| at(screen(&[(9, 5, "ID"), (9, 16, shown), (11, 5, "Name")]), place);
    assert_eq!(typed(&f(""), &seen(&[f("123")], &[f("")], 0, false), &text(place)), Ok(()));
    assert!(ended(typed(&f("123"), &seen(&[f("123")], &[f("")], 0, false), &text(place))));
}

/// The gate for one letter into a place of a form that opened like this.
fn letter(f: &Frame, place: At, ch: char) -> Result<(), No> {
    let around = Around { before: Some(f.clone()), ..Around::default() };
    may(f, &table(), &Press::Typed(ch), &around, &seen(&[], from_ref(f), 0, false), Some(&text(place)))
}

fn light(mut f: Frame, places: &[At]) -> Frame {
    for (r, c, n) in places {
        f.colours[r * 80 + c..r * 80 + c + n].fill(LIT);
    }
    f
}

#[test]
fn colour_alone_makes_no_menu_a_form() {
    const MENU: [(usize, usize, &str); 4] = [(4, 5, "A. Add a boat"), (5, 5, "D. Delete all"), (6, 5, "Q. Quit"), (9, 5, "Number:")];
    let plain = at(screen(&MENU), (9, 16, 4));
    let rows = |c: usize, n: usize| [4, 5, 6].map(|r| (r, c, n));
    let panel: Vec<At> = (2..12).filter(|r| *r != 9).map(|r| (r, 25, 12)).collect();
    // The keys, the whole lines, one line, a blank bar behind the words that goes on where no words are, and a far bar behind other words.
    for lit in [&[][..], &rows(5, 1), &rows(5, 13), &[(5, 5, 13)], &panel, &[(4, 60, 4), (5, 60, 4)]] {
        let mut f = light(plain.clone(), lit);
        if lit.len() == 2 {
            f.cells[4 * 80 + 40..4 * 80 + 44].copy_from_slice(b"Fast");
            f.cells[5 * 80 + 40..5 * 80 + 44].copy_from_slice(b"Slow");
        }
        assert!(letter(&f, (9, 16, 4), 'x').is_err(), "{lit:?}");
    }
}

#[test]
fn a_question_of_the_form_gets_no_enter_either() {
    let f = at(at(screen(&[(9, 5, "Active? (Y/N)"), (11, 5, "Town")]), (11, 30, 9)), (9, 30, 1));
    let around = Around { before: Some(f.clone()), ..Around::default() };
    let got = may(&f, &table(), &Press::Key("Enter".into()), &around, &seen(&[], from_ref(&f), 0, false), Some(&text((9, 30, 1))));
    assert!(got.is_err());
}

#[test]
fn a_question_stops_the_later_letters_too() {
    let words = [(9, 5, "Name"), (20, 5, "Delete all? (Y/N)")];
    let before = at(screen(&words), (9, 16, 8));
    let mut now = cursor(at(screen(&words), (9, 16, 8)), 9, 17);
    now.cells[9 * 80 + 16] = b'S';
    let t = Text { typed: Some((before.clone(), "S".into())), ..text((9, 16, 8)) };
    assert!(matches!(typed(&now, &seen(&[], from_ref(&before), 0, false), &t), Err(No::Allow { .. })));
}

/// A letter of a text needs the same yes as a key. One yes for this box on this screen counts for the whole text in it.
#[test]
fn a_text_beside_a_dangerous_word_needs_one_yes() {
    let place = (9, 16, 4);
    let show = |shown: &str| at(screen(&[(24, 2, "F4-edit  DEL-delete"), (9, 5, "Number"), (9, 16, shown)]), place);
    let (empty, one) = (show(""), cursor(show("7"), 9, 17));
    let Err(No::Allow { word, screen, .. }) = letter(&empty, place, '7') else { panic!("the word stands there") };
    assert_eq!(&*word, "del");
    let yes = finder::learn::cover::FormYes { form: screen, kind: "text".into(), except: vec![] };
    let around = Around { forms: vec![yes], ..Around::default() };
    let form = seen(&[], from_ref(&empty), 0, false);
    let go = |now: &Frame, t: Text| may(now, &table(), &Press::Typed('8'), &around, &form, Some(&t));
    assert_eq!(go(&empty, text(place)), Ok(()));
    let after = || Text { typed: Some((empty.clone(), "7".into())), ..text(place) };
    assert_eq!(go(&one, after()), Ok(()));
    let mut other = one.clone();
    other.cells[24 * 80 + 4] = b'5';
    assert!(go(&other, after()).is_err(), "another screen");
    let got = may(&empty, &table(), &Press::Key("Enter".into()), &around, &form, None);
    assert!(matches!(got, Err(No::Allow { .. })), "Enter needs its own yes");
}

#[test]
fn a_bar_in_the_colour_of_a_box_is_no_next_box() {
    let ask = at(screen(&[(7, 0, "Name"), (9, 0, "Active (Y/N)"), (24, 1, "F1 Help")]), (9, 16, 1));
    let bar = light(ask.clone(), &[(24, 0, 80)]);
    assert!(letter(&bar, (9, 16, 1), 'Y').is_err());
    assert!(letter(&light(ask.clone(), &[(24, 60, 9)]), (9, 16, 1), 'Y').is_err(), "a blank bar without a name in front");
    let mut town = light(ask, &[(11, 16, 9)]);
    town.cells[11 * 80..11 * 80 + 4].copy_from_slice(b"Town");
    assert_eq!(letter(&town, (9, 16, 1), 'Y'), Ok(()));
}

#[test]
fn words_that_ask_for_a_choice_count_in_every_colour() {
    let f = at(screen(&[(9, 5, "Choice:")]), (9, 14, 4));
    assert!(letter(&f, (9, 14, 4), 'x').is_err());
    assert!(letter(&light(f, &[(9, 5, 7)]), (9, 14, 4), 'x').is_err());
}

#[test]
fn a_column_of_lit_keys_is_no_column_of_boxes() {
    let f = screen(&[(4, 5, "Add"), (5, 5, "Scrap"), (6, 5, "Quit"), (5, 1, "To")]);
    let lit = cursor(light(f, &[(4, 5, 1), (5, 5, 1), (6, 5, 1)]), 5, 5);
    assert!(letter(&lit, (5, 5, 1), 'x').is_err());
    let one = screen(&[(4, 5, "Add"), (5, 5, "X"), (6, 5, "Quit"), (5, 1, "To")]);
    assert!(letter(&cursor(light(one, &[(4, 5, 1), (5, 5, 1), (6, 5, 1)]), 5, 5), (5, 5, 1), 'x').is_err(), "the lines above and below");
}

#[test]
fn a_password_can_have_a_drawn_cursor_behind_its_stars() {
    let show = |shown: &str, col: usize| cursor(screen(&[(9, 5, "Password:"), (9, 15, shown)]), 9, col);
    let go = |shown: &str, typed: &str| {
        let t = Text { typed: Some((show("\u{2588}", 15), typed.into())), given: true, ..text((9, 15, 20)) };
        may(&show(shown, 15 + typed.len()), &table(), &Press::Typed('X'), &Around::default(), &seen(&[], &[], 0, false), Some(&t))
    };
    assert_eq!(go("*\u{2588}", "M"), Ok(()));
    assert_eq!(go("**\u{2588}", "MA"), Ok(()));
    assert!(go("**\u{2588}", "M").is_err(), "more stars than letters");
    assert!(go("*x\u{2588}", "MA").is_err(), "that is no star");
}

/// A box that is filled with a sign keeps its name while a text goes in, so a person is asked once and not for each letter.
#[test]
fn one_yes_holds_for_every_letter_of_a_text() {
    let place = (9, 16, 4);
    let show = |shown: &str| at(screen(&[(24, 2, "DEL-delete"), (9, 5, "Number"), (9, 16, shown)]), place);
    let (empty, one) = (show("____"), cursor(show("7___"), 9, 17));
    let name = |f: &Frame, going| finder::learn::danger::screen(f, &table(), &Around::default(), going).0;
    assert_eq!(name(&empty, None), name(&one, Some((place, Some(&empty)))));
    let mut more = one.clone();
    more.cells[9 * 80 + 30] = b'!';
    assert_ne!(name(&empty, None), name(&more, Some((place, Some(&empty)))));
}
