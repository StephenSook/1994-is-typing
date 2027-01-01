//! What a second reader of the driver found. Each test is one way in which it typed, saved or reported wrongly.
#![allow(clippy::unwrap_used)]
mod old;

use contract::{Key, NamedKey, Vals};
use driver::Action;
use old::*;

const RIGHT: Key = Key::Key(NamedKey::Right);

/// The sample of a program with some values changed.
fn sample_with(program: &str, changed: &[(&str, &str)]) -> Vals {
    let mut values = sample(program);
    values.extend(vals(changed));
    values
}

fn unsure(end: &Action, words: &str) {
    assert!(matches!(end, Action::Unsure(why) if why.contains(words)), "{words}: {end:?}");
}

/// The real form of Alankar with DRAWN values and windows. Its last box is full, so the question comes before anybody read it.
#[test]
fn a_box_that_nobody_read_is_never_saved() {
    let values = sample_with("alankar", &[("about", "HEADOFFICE")]);
    let run = |page: &dyn Fn(Page) -> Page| {
        let (mut w, full) = drawn_form("alankar", &values);
        w.until(&page(full))
    };
    assert_eq!(run(&|full| save_window(&full, 0)), Action::Key(RIGHT));
    unsure(&run(&|full| save_window(&full.put(16, 34, "HEADOFFICF"), 0)), "about");
    // The window itself lies over the box that nobody read.
    unsure(&run(&|full| window(&full, (12, 18), 44, "- Confirm Changes", &["What is Your Choice", "", "[Save]", ""])), "");
    // A box that was read right is let off only when the window hides what changed in it.
    unsure(&run(&|full| save_window(&full.put(11, 70, "X"), 0)), "place");
}

/// The same form. A message on line 2 and the window are two areas, and the name between them belongs to neither.
#[test]
fn two_changes_are_not_one_window() {
    let (mut w, full) = drawn_form("alankar", &sample("alankar"));
    unsure(&w.until(&save_window(&full.clone().put(8, 14, "SAMPLE, MARIO").put(1, 30, "Disk full"), 0)), "");
    let (mut w, _) = drawn_form("alankar", &sample("alankar"));
    unsure(&w.until(&save_window(&full.clone().put(1, 30, "Disk full"), 0)), "Disk full");
    // Words without a frame are one line. What stands below them is not part of the question.
    let (mut w, _) = drawn_form("alankar", &sample("alankar"));
    unsure(&w.until(&full.clone().put(18, 30, "[Save]  [Cancel]").put(19, 30, "Disk full")), "Disk full");
    let (mut w, _) = drawn_form("alankar", &sample("alankar"));
    assert_eq!(w.until(&full.put(18, 30, "[Save]  [Cancel]")), Action::Key(RIGHT));
}

/// SCCV up to the key that leaves, for a customer who is in a group.
fn saved_member() -> Watch {
    let mut w = Watch::sccv_with(map("sccv"), &with(&[("group", "S")]));
    let mut path = to_the_save_question();
    path.pop();
    w.walk(&path);
    assert_eq!(w.until(&recorded(11961)), Action::Key(text("S")));
    assert_eq!(w.until(&recorded(12423).put(16, 64, "S")), Action::Key(text("S")));
    let more = recorded(13080).put(16, 64, "S");
    assert_eq!(w.until(&more), Action::StartChecking);
    assert_eq!(w.until(&more), Action::Key(text("N")));
    w
}

/// Recorded menu, with the next form of SCCV DRAWN over it from its source (CVMTCON.PRG). The menu bar with "Clientes" stays on
/// every screen of this program, so the word alone does not prove the menu.
#[test]
fn files_are_checked_only_at_a_screen_that_we_know() {
    let mut next = recorded(13416).put(7, 27, "C o n s o r c i o s").put(10, 11, "Codigo do Cliente:").at(10, 30);
    next = next.put(11, 11, "Nome.............:").put(23, 19, "<ESC>-Retorna ; <ENTER>-Tabela de codigos");
    unsure(&saved_member().until(&next), "the form did not close");
    unsure(&saved_member().until(&recorded(13416).put(12, 30, "Disco cheio")), "the form did not close");
    assert_eq!(saved_member().until(&recorded(13416)), Action::CheckFiles);

    // The cash register shows something after Esc, and it is not its menu. DRAWN.
    let left = || {
        let (mut w, full) = drawn_form("dhpos", &sample("dhpos"));
        assert_eq!(w.until(&full.at(4, 60)), Action::Key(Key::Key(NamedKey::Esc)));
        let gone = menu("dhpos", "Runtime error 61");
        assert_eq!(w.until(&gone), Action::StartChecking);
        (w, gone)
    };
    let (mut w, gone) = left();
    unsure(&w.until(&gone), "the form did not close");
    assert_eq!(left().0.until(&menu("dhpos", "File Maintenance").put(9, 9, "1. Sales")), Action::CheckFiles);
}
