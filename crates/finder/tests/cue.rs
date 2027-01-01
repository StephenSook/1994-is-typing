//! Which words a map waits for, and when a map is ready for the driver of the cloud.

use contract::{FormMap, Key, NamedKey, OpenBy, Title};
use finder::learn::cue::{Moment, line, not_ready, words};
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

fn map(program: &str) -> FormMap {
    let path = format!("{}/../../programs/{program}/map.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_slice(&std::fs::read(path).expect("a map")).expect("the shape of a map")
}

#[test]
fn the_maps_made_by_hand_are_ready() {
    for program in ["sccv", "alankar", "camera3", "dhpos", "fluxo"] {
        assert_eq!(not_ready(&map(program)), [""; 0], "{program}");
    }
}

#[test]
fn a_map_with_a_placeholder_is_never_ready() {
    type Change = fn(&mut FormMap, Key);
    let places: [Change; 5] = [
        |m, k| m.start_keys[0].press = k,
        |m, k| m.path_keys[0].press = k,
        |m, k| m.end_keys[0].press = k,
        |m, k| m.leave_keys[0].press = k,
        |m, k| m.open_row.keys[0].press = k,
    ];
    for (n, change) in places.into_iter().enumerate() {
        for name in ["{start-1}", "{show-6}", "{code}", "{last-name}"] {
            let mut m = map("fluxo");
            change(&mut m, Key::Text(name.into()));
            let why = not_ready(&m);
            assert!(why.len() == 1 && why[0].contains(&format!("the text {},", name.trim_matches(['{', '}']))), "{n} {name}: {why:?}");
        }
    }
}

#[test]
fn the_first_key_of_each_row_needs_words_and_a_key_needs_its_box() {
    type Change = fn(&mut FormMap);
    let changes: [(Change, &str); 7] = [
        (|m| m.start_keys[0].wait_for = None, "to start the program"),
        (|m| m.path_keys[0].wait_for = Some("  ".into()), "to the form"),
        (|m| m.end_keys[0].wait_for = None, "that save"),
        (|m| m.leave_keys[0].wait_for = None, "that leave the form"),
        (|m| m.open_row.keys[0].wait_for = None, "back to the record"),
        (|m| m.key_column = "NOBODY".into(), "no such box"),
        (|m| (m.open_row.by, m.open_row.column) = (OpenBy::Column, Some("NOBODY".into())), "no such box"),
    ];
    for (change, words) in changes {
        let mut m = map("fluxo");
        change(&mut m);
        let why = not_ready(&m);
        assert!(why.len() == 1 && why[0].contains(words), "{words}: {why:?}");
    }
    let mut m = map("fluxo");
    (m.key_column, m.open_row.by) = ("NOBODY".into(), OpenBy::Last);
    assert_eq!(not_ready(&m), [""; 0], "the last record needs no key");
    m.danger_keys = vec![contract::DangerKey { label: "delete".into(), press: Key::Key(NamedKey::Enter) }];
    assert!(not_ready(&m).iter().any(|w| w.contains("calls 'delete'")));
}
