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
