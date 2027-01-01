//! One yes for one kind of key on one form, and everything that ends it. The screens are drawn here.

use finder::learn::cover::{FormYes, effect, labels};
use finder::learn::danger::Press;
use finder::learn::look::{Around, At, Frame, Told};
use finder::learn::place::{Form, No, Text, may};

fn table() -> text::Table {
    text::Table::by_name("cp437").expect("cp437")
}

const NAME: At = (6, 16, 10);
const TOWN: At = (8, 16, 10);
const FOOT: &str = "F7-select  DEL-delete  ESC-go to main menu";

fn put(f: &mut Frame, row: usize, col: usize, words: &str) {
    for (i, c) in words.chars().enumerate() {
        f.cells[row * 80 + col + i] = table().byte(c).expect("a letter of cp437");
    }
}

/// A form with two boxes. The cursor stands behind the letters of the box `at`.
fn form(name: &str, town: &str, at: At, more: &[(usize, usize, &str)]) -> Frame {
    let mut f = Frame { rows: 25, cursor: (0, 0), cells: vec![32; 2000], colours: vec![7; 2000] };
    for (row, col, words) in
        [(2, 5, "Customers"), (6, 5, "Name"), (8, 5, "Town"), (6, 16, name), (8, 16, town), (24, 2, FOOT)].iter().chain(more)
    {
        put(&mut f, *row, *col, words);
    }
    for (r, c, n) in [NAME, TOWN] {
        f.colours[r * 80 + c..r * 80 + c + n].fill(0x70);
    }
    f.cursor = (at.0, at.1 + if at == NAME { name.len() } else { town.len() });
    f
}

fn empty() -> Frame {
    form("", "", NAME, &[])
}

fn known(had: &[At]) -> Form {
    Form { way: vec![], opened: vec![empty()], had: had.to_vec(), wrote: false }
}

fn text(at: At) -> Text {
    Text { at, given: false, walked: None, typed: None, shop: false, filled: None }
}

/// Our text went into the first box.
fn filled(typed: &str) -> Option<(Frame, Frame, String)> {
    Some((empty(), form(typed, "", NAME, &[]), typed.into()))
}

fn key(name: &str) -> Press {
    Press::Key(name.into())
}

type Gate = Result<(), (String, Option<String>, bool)>;

fn go(f: &Frame, press: &Press, around: &Around, had: &[At], t: &Text) -> Gate {
    match may(f, &table(), press, around, &known(had), Some(t)) {
        Ok(()) => Ok(()),
        Err(No::Allow { screen, kind, alone, .. }) => Err((screen, kind, alone)),
        Err(no) => Err((format!("{no:?}"), None, false)),
    }
}

/// A person who said yes to this key on the empty form.
fn allowed(kinds: &[&str]) -> Around {
    let asks = |kind: &str| {
        let press = if kind == "text" { Press::Typed('x') } else { key(kind) };
        let Err((form, Some(k), false)) = go(&empty(), &press, &Around::default(), &[], &text(NAME)) else {
            panic!("{kind} must be asked")
        };
        assert_eq!(k, kind);
        FormYes { form, kind: kind.into(), except: vec![] }
    };
    Around { forms: kinds.iter().map(|k| asks(k)).collect(), ..Around::default() }
}

#[test]
fn one_yes_holds_in_every_box_and_for_every_text() {
    let yes = allowed(&["text", "Enter"]);
    assert_eq!(go(&empty(), &Press::Typed('b'), &yes, &[], &text(NAME)), Ok(()));
    // An S alone in its own colour can be read as a yes, and in a box it is none.
    for shown in ["S", "Si", "N"] {
        let t = Text { typed: Some((empty(), shown.into())), ..text(NAME) };
        assert_eq!(go(&form(shown, "", NAME, &[]), &Press::Typed('b'), &yes, &[], &t), Ok(()), "{shown}");
        assert_eq!(go(&form(shown, "", TOWN, &[]), &key("Enter"), &yes, &[NAME], &text(TOWN)), Ok(()), "{shown}");
    }
    let second = form("Anna", "", TOWN, &[]);
    assert_eq!(go(&second, &Press::Typed('b'), &yes, &[NAME], &text(TOWN)), Ok(()));
    assert_eq!(go(&second, &key("Enter"), &yes, &[NAME], &text(TOWN)), Ok(()));
    for (press, kind) in [(key("Home"), "Home"), (key("End"), "End")] {
        let got = go(&second, &press, &yes, &[NAME], &text(TOWN));
        assert!(matches!(&got, Err((_, Some(k), false)) if k == kind), "{kind} needs its own yes: {got:?}");
    }
}

#[test]
fn a_yes_ends_when_anything_around_the_boxes_changes() {
    let yes = allowed(&["text", "Enter"]);
    for more in [(12, 5, "F3 Erase all"), (24, 2, "F7-selekt"), (0, 79, "x")] {
        let now = form("", "", NAME, &[more]);
        for press in [Press::Typed('b'), key("Enter")] {
            assert!(go(&now, &press, &yes, &[], &text(NAME)).is_err(), "{more:?}");
        }
    }
    let mut colour = empty();
    colour.colours[24 * 80 + 3] = 0x4f;
    assert!(go(&colour, &key("Enter"), &yes, &[], &text(NAME)).is_err(), "another colour");
    // A box that the cursor never was in is not known to be ours.
    assert!(go(&form("", "Rome", NAME, &[]), &key("Enter"), &yes, &[], &text(NAME)).is_err(), "another box");
}

#[test]
fn backspace_goes_in_only_while_a_letter_of_ours_is_left() {
    let yes = allowed(&["text"]);
    let back = |shown: &str, t: Text| go(&form(shown, "", NAME, &[]), &key("Backspace"), &yes, &[], &t);
    let ours = || Text { filled: filled("Anna"), ..text(NAME) };
    for shown in ["Anna", "Ann", "A"] {
        assert_eq!(back(shown, ours()), Ok(()), "{shown}");
    }
    for (shown, t) in [("", ours()), ("Anna", text(NAME)), ("Berta", ours()), ("nna", ours())] {
        assert!(matches!(back(shown, t), Err((_, None, _))), "{shown:?} needs a yes of its own");
    }
}

/// Red before: the check knew only names like F3 and DEL, so a `D-delete` in the foot line never counted for the letter d.
#[test]
fn a_letter_that_the_screen_calls_dangerous_needs_its_own_yes() {
    let words = ["Delete", "Delete customer", "Excluir cliente", "Kunden l\u{f6}schen", "Klant verwijderen", "Close the day"];
    let forms = [
        "X-W",
        "X=W",
        "(X) W",
        "X:W",
        "X - W",
        "X. W",
        "X/W",
        "P-pay  X-W  Q-quit",
        "W (X)",
        "W<X>",
        "W <X>",
        "W=X",
        "W-X",
        "W: X",
        "'X' W",
        "X, W",
        "X*W",
        "W... X",
        "W      (X)",
        "\u{2502}W (X)\u{2502}",
    ];
    let table_of = |w: &str| forms.iter().map(|f| f.replace('X', "D").replace('W', w)).collect::<Vec<_>>();
    let more = ["[D]elete", "<D>elete", "(D)elete customer", "D Delete", "D Delete customer"].map(str::to_owned);
    let feet: Vec<String> = words.iter().flat_map(|w| table_of(w)).chain(more).collect();
    for foot in feet {
        let screen = form("An", "", NAME, &[(23, 2, &foot)]);
        let mut opened = known(&[]);
        opened.opened = vec![form("", "", NAME, &[(23, 2, &foot)])];
        let t = Text { typed: Some((opened.opened[0].clone(), "An".into())), ..text(NAME) };
        let ask = |ch: char, around: &Around| may(&screen, &table(), &Press::Typed(ch), around, &opened, Some(&t));
        let Err(No::Allow { screen: name, kind: Some(kind), .. }) = ask('x', &Around::default()) else {
            panic!("{foot}: x has the yes of the form")
        };
        let yes = Around { forms: vec![FormYes { form: name, kind, except: vec![] }], ..Around::default() };
        for ch in ['x', 'e', 'l', 'A', '7'] {
            assert_eq!(ask(ch, &yes), Ok(()), "{foot}: {ch} is only a letter of our text");
        }
        for ch in ['d', 'D'] {
            assert!(matches!(ask(ch, &yes), Err(No::Allow { kind: None, .. })), "{foot}: {ch}");
        }
    }
    // A word with one letter in front of it is no key, and our own text in a box is none either.
    for (foot, shown) in [("F7-select a customer to delete", ""), ("DEL-delete", "D-delete"), ("The customer's list, delete", "")] {
        let screen = form(shown, "", NAME, &[(23, 2, foot)]);
        let mut opened = known(&[]);
        opened.opened = vec![form("", "", NAME, &[(23, 2, foot)])];
        let t = Text { typed: Some((opened.opened[0].clone(), shown.into())), ..text(NAME) };
        for ch in ['a', 'd', 's'] {
            let got = may(&screen, &table(), &Press::Typed(ch), &Around::default(), &opened, Some(&t));
            assert!(matches!(got, Err(No::Allow { kind: Some(_), .. })), "{foot} {shown}: {ch} {got:?}");
        }
    }
}

#[test]
fn a_key_that_the_screen_calls_dangerous_has_no_yes_for_the_form() {
    for (foot, press) in [
        ("Backspace-delete", key("Backspace")),
        ("ENTER=delete the customer", key("Enter")),
        ("Home: erase", key("Home")),
        ("End/F10 Save", key("End")),
        ("Enter OK", key("Enter")),
        ("Delete customer <Enter>", key("Enter")),
        ("Excluir cliente<Enter>", key("Enter")),
        ("Kunden l\u{f6}schen (Home)", key("Home")),
        ("Klant verwijderen: End", key("End")),
        ("Delete customer F9  Erase all End", key("End")),
    ] {
        let now = form("Anna", "", NAME, &[(23, 2, foot)]);
        let mut opened = known(&[]);
        opened.opened = vec![form("", "", NAME, &[(23, 2, foot)])];
        let t = Text { filled: filled("Anna"), ..text(NAME) };
        let got = may(&now, &table(), &press, &Around::default(), &opened, Some(&t));
        assert!(matches!(got, Err(No::Allow { kind: None, .. })), "{foot}: {got:?}");
    }
    for name in ["Delete", "F7", "F10", "PageDown", "Insert"] {
        let got = go(&empty(), &key(name), &allowed(&["text", "Enter", "Home", "End"]), &[], &text(NAME));
        assert!(matches!(got, Err((_, None, _))), "{name}: {got:?}");
    }
}

#[test]
fn no_yes_holds_while_the_program_asks_something() {
    let yes = allowed(&["text", "Enter", "Home"]);
    let mut asks = form("Anna", "", NAME, &[(20, 5, "Delete this customer? (Y/N)")]);
    for at in [(20, 32), asks.cursor] {
        asks.cursor = at;
        for press in [Press::Typed('y'), key("Enter"), key("Home")] {
            assert!(go(&asks, &press, &yes, &[], &text(NAME)).is_err(), "{press:?} at {at:?}");
        }
    }
}

#[test]
fn a_box_where_the_key_did_more_needs_a_yes_of_its_own() {
    let mut yes = allowed(&["Enter"]);
    yes.forms[0].except.push(TOWN);
    let (one, two) = (empty(), form("Anna", "Rome", TOWN, &[]));
    assert_eq!(go(&one, &key("Enter"), &yes, &[], &text(NAME)), Ok(()));
    let Err((screen, Some(kind), true)) = go(&two, &key("Enter"), &yes, &[NAME], &text(TOWN)) else { panic!("this box alone") };
    yes.told.push(Told { question: screen, answer: kind });
    assert_eq!(go(&two, &key("Enter"), &yes, &[NAME], &text(TOWN)), Ok(()));
    assert_eq!(go(&form("Otto", "", TOWN, &[]), &key("Enter"), &yes, &[NAME], &text(TOWN)), Ok(()), "other letters, same box");
}

#[test]
fn what_a_key_did_besides_its_own_box_is_told() {
    let did = |before: &Frame, after: &Frame| effect(before, after, &table(), &Around::default(), NAME);
    let before = form("anna", "", NAME, &[]);
    assert_eq!(did(&before, &form("ANNA", "", TOWN, &[])), [""; 0], "the cursor moved, and its own box has capitals now");
    let mut lit = form("anna", "", TOWN, &[]);
    lit.colours[8 * 80 + 16..8 * 80 + 26].fill(0x1f);
    assert_eq!(did(&before, &lit), [""; 0], "the next box lights up");
    let other = did(&before, &form("anna", "Rome", TOWN, &[]));
    assert!(other.len() == 1 && other[0].contains("Rome"), "{other:?}");
    let asks = did(&before, &form("anna", "", TOWN, &[(20, 5, "Save it? (Y/N)")]));
    assert!(asks.len() == 1 && asks[0].contains("Save it?"), "{asks:?}");
}

#[test]
fn the_danger_on_the_screen_is_named() {
    assert_eq!(labels(&empty(), &table()), ["DEL-delete"]);
    assert_eq!(labels(&form("", "", NAME, &[(12, 3, "[Print a bill]")]), &table()), ["Print a bill", "DEL-delete"]);
}

/// Stories of 40 keys on a program that is made up, with a person who says yes to every kind of key on a form and to nothing else.
#[test]
fn no_dangerous_key_ever_goes_in_without_a_question_of_its_own() {
    let mut seed = 7u64;
    let mut pick = |n: usize| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (seed >> 33) as usize % n
    };
    let (mut passed, mut stopped) = (0, 0);
    let names = ["Enter", "Backspace", "Home", "End", "Delete", "F7", "PageUp", "Insert"];
    for _ in 0..60 {
        let feet = ["Press a key", "Enter-delete", "HOME = remove", "BKSP erase", "End: clear all", "F7-select"];
        let foot = feet[pick(feet.len())];
        let opened = form("", "", NAME, &[(23, 2, foot)]);
        let mut around = Around::default();
        for _ in 0..40 {
            let typed = ["", "A", "Anna"][pick(3)];
            let changed = pick(4) == 0;
            let asks = pick(5) == 0;
            let mut more = vec![(23, 2, foot)];
            if changed {
                more.push((12, 5, "F3 Erase all"));
            }
            if asks {
                more.push((20, 5, "Delete all? (Y/N)"));
            }
            let now = form(typed, "", NAME, &more);
            let name = names[pick(names.len())];
            let t = Text { filled: filled("Anna").map(|(_, b, c)| (opened.clone(), b, c)), ..text(NAME) };
            let known = Form { way: vec![], opened: vec![opened.clone()], had: vec![], wrote: false };
            let upper = name.to_uppercase();
            let named = foot.to_uppercase().starts_with(&upper) || (name == "Backspace" && foot.starts_with("BKSP"));
            let dangerous = named || !matches!(name, "Enter" | "Backspace" | "Home" | "End") || (name == "Backspace" && typed.is_empty());
            let before = around.forms.clone();
            match may(&now, &table(), &key(name), &around, &known, Some(&t)) {
                Ok(()) => {
                    passed += 1;
                    assert!(!dangerous && !asks, "{name} went in on {foot:?} with {typed:?}");
                    assert!(!before.is_empty());
                }
                Err(No::Allow { screen, kind: Some(kind), alone: false, .. }) => {
                    assert!(!dangerous && !asks, "{name} can be allowed for a whole form on {foot:?} with {typed:?}");
                    assert!(before.iter().all(|y| (&y.form, &y.kind) != (&screen, &kind)));
                    around.forms.push(FormYes { form: screen, kind, except: vec![] });
                }
                Err(_) => stopped += 1,
            }
        }
    }
    assert!(passed > 200 && stopped > 200, "{passed} {stopped}");
}
