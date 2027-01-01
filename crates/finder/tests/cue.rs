//! Which words a map waits for, and the line of a question.

use contract::Title;
use finder::learn::cue::{Moment, line, words};
use finder::learn::look::Frame;

fn table() -> text::Table {
    text::Table::by_name("cp437").expect("cp437")
}

fn screen(lines: &[(usize, usize, &str)]) -> Frame {
    let mut f = Frame { rows: 25, cursor: (24, 79), cells: vec![32; 2000], colours: vec![7; 2000] };
    for (row, col, words) in lines {
        for (i, c) in words.chars().enumerate() {
            f.cells[row * 80 + col + i] = table().byte(c).expect("a letter of cp437");
        }
    }
    f
}

fn moment(on: &[&[(usize, usize, &str)]]) -> Moment {
    Moment { on: on.iter().map(|l| screen(l)).collect(), before: vec![], gone: vec![], boxes: vec![], title: None }
}

fn all(m: &Moment) -> Vec<String> {
    let got = words(m, &table());
    got.new.into_iter().chain(got.old).collect()
}

#[test]
fn words_count_only_where_every_record_showed_them() {
    let m = moment(&[&[(2, 5, "Customers"), (4, 5, "Anna Apple")], &[(2, 5, "Customers"), (4, 5, "Bruno Bean")]]);
    assert_eq!(all(&m), ["Customers"]);
    assert_eq!(all(&moment(&[&[(2, 5, "Customers")], &[(2, 6, "Customers")]])), [""; 0], "another place");
    assert_eq!(all(&moment(&[])), [""; 0]);
}

#[test]
fn a_question_has_a_line_only_when_it_is_alone_on_one_row() {
    const BOX: (u8, u8, u8) = (4, 10, 8);
    let empty: &[(usize, usize, &str)] = &[(2, 5, "Customers"), (4, 2, "Name:"), (23, 0, "Message:  <Esc>-Back")];
    let ask = |more: &[(usize, usize, &str)]| {
        let mut all = vec![(2, 5, "Customers"), (4, 2, "Name:"), (23, 0, "Message:")];
        all.extend_from_slice(more);
        screen(&all)
    };
    let found = |on: &[Frame]| line(&screen(empty), on, "New number!", &[BOX], &table());
    let plain = |name| ask(&[(4, 10, name), (23, 9, "New number!  Add (Y/N)?")]);
    let got = found(&[plain("Anna"), plain("Bruno")]).expect("one line");
    assert_eq!((got.row, got.col, got.width, got.text.as_str()), (23, 9, 71, "New number! Add (Y/N)?"));
    assert_eq!(found(&[]), None);
    assert_eq!(found(&[plain("Anna"), ask(&[(23, 10, "New number!  Add (Y/N)?")])]), None, "another place");
    assert_eq!(found(&[plain("Anna"), ask(&[(23, 9, "New number!  Add Bruno (Y/N)?")])]), None, "other words");
    assert_eq!(found(&[ask(&[(23, 9, "New number!  Add (Y/N)?"), (12, 20, "Help")])]), None, "something else came too");
    let window = [(9, 20, "┌─────────────┐"), (10, 20, "│ New number! │"), (11, 20, "└─────────────┘")];
    assert_eq!(found(&[ask(&window)]), None, "a window");
    assert_eq!(found(&[ask(&[(4, 2, "Name: New number!")])]), None, "over a box");
    assert_eq!(found(&[ask(&[(23, 0, "Warning: New number!")])]).map(|l| l.col), Some(0), "the line begins where it is different");
    assert_eq!(found(&[ask(&[(23, 9, "Another question?")])]), None);
}

#[test]
fn a_line_in_a_frame_ends_at_the_frame() {
    let row = |words: &str| screen(&[(2, 5, "Customers"), (22, 0, &format!("│ {words:<76} │"))]);
    let got = line(&row(""), &[row("Choose : Keep Change")], "Choose", &[], &table()).expect("one line");
    assert_eq!((got.col, got.width, got.text.as_str()), (2, 77, "Choose : Keep Change"));
}

#[test]
fn a_box_a_number_a_short_or_a_dangerous_word_is_no_word_to_wait_for() {
    let title = Title { row: 2, col: 5, text: "Customers".into() };
    let lines: &[(usize, usize, &str)] =
        &[(2, 5, "Customers"), (4, 10, "Street"), (5, 5, "Page 17 of all"), (6, 5, "Name"), (7, 5, "Delete customer"), (8, 5, "F7-select")];
    let mut m = moment(&[lines, lines]);
    m.boxes = vec![(4, 8, 20)];
    assert!(all(&m).contains(&"Street".to_owned()), "without the title it is another screen, and nothing there is a box");
    m.title = Some(title);
    assert_eq!(all(&m), ["Customers"]);
}

#[test]
fn what_came_with_the_screen_stands_first_and_what_stays_after_the_key_is_out() {
    let mut m = moment(&[&[(1, 1, "The long name of the shop"), (20, 5, "Are they right")]]);
    m.before = vec![screen(&[(1, 1, "The long name of the shop")])];
    let got = words(&m, &table());
    assert_eq!((got.new, got.old), (vec!["Are they right".to_owned()], vec!["The long name of the shop".to_owned()]));
    m.gone = vec![screen(&[(1, 1, "The long name of the shop")])];
    assert_eq!(all(&m), ["Are they right"]);
}

#[test]
fn a_title_below_the_last_row_is_no_title() {
    let mut m = moment(&[&[(2, 5, "Customers")]]);
    m.title = Some(Title { row: 30, col: 5, text: "Customers".into() });
    assert_eq!(all(&m), ["Customers"]);
}
