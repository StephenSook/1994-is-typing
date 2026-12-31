//! Rules inside the rules. Each test here was missing when the rule was taken out on purpose and nothing failed.
#![allow(clippy::unwrap_used)]
mod old;

use driver::Action;
use old::*;

fn before(at: u64) -> Watch {
    let mut w = Watch::sccv();
    w.walk(&to_the_save_question().into_iter().take_while(|(ms, _)| *ms < at).collect::<Vec<_>>());
    w
}

fn reopened() -> Watch {
    let mut w = before(12423);
    w.walk(&to_the_file_check());
    w
}

fn unsure(end: &Action, words: &str) {
    assert!(matches!(end, Action::Unsure(why) if why.contains(words)), "{words}: {end:?}");
}

/// Recorded pages with a change. A question that we know gets no answer on a form that we do not know.
#[test]
fn known_question_on_a_wrong_form_gets_no_answer() {
    assert_eq!(before(1831).until(&recorded(1831)), Action::Key(text("S")));
    unsure(&before(1831).until(&recorded(1831).put(8, 26, "4")), "code");
    unsure(&before(1831).until(&recorded(1831).put(9, 2, "Saldo")), "Saldo");
}

/// Recorded page with one mark of the pattern changed. The digits alone are right.
#[test]
fn marks_of_a_pattern_must_be_in_their_places() {
    let phone = map("sccv").boxes.into_iter().find(|b| b.key == "phone").unwrap().at;
    let page = recorded(12423);
    assert!(page.screen().row_text(phone.0).unwrap().contains("(0019)555-0199"));
    unsure(&before(12423).until(&page.put(phone.0.into(), phone.1.into(), "(0019)555+0199")), "phone");
}

/// Recorded pages in a wrong order: the old program is still, or again, in the form when the record should be opened.
#[test]
fn reopening_never_begins_in_the_typed_form() {
    // "Clientes" stands in the title of the form too. Enter would go into the form.
    unsure(&reopened().until(&recorded(12423)), "still open");
    // Every value stands there before the number was asked for. That proves nothing.
    let mut w = reopened();
    w.walk(&[(13416, Action::Key(ENTER))]);
    let code = map("sccv").boxes[0].at;
    unsure(&w.until(&recorded(15217).at(code.0, code.1)), "still open");
    // The number came out wrong, so another record would open.
    let mut w = reopened();
    w.walk(&[(13416, Action::Key(ENTER)), (14545, Action::Key(text("23")))]);
    unsure(&w.until(&recorded(15158).put(code.0.into(), code.1.into(), "24")), "code");
}

fn address_book(second: &str) -> contract::Vals {
    let mut values = sample("alankar");
    values.insert("address2".into(), second.into());
    values
}

/// DRAWN screens. The map of this program waits for "is not found" anywhere, and here a person typed these very words.
#[test]
fn typed_words_are_no_question() {
    let (mut w, full) = drawn_form("alankar", &address_book("is not found"));
    let ask = |words: &str| full.clone().put(20, 20, words).put(22, 20, "[Change it]  [Save]  [Cancel]").at(22, 20);
    assert!(matches!(w.until(&ask("What is Your Choice")), Action::Key(_)));
    // The map knows "[Save]". It does not know what else stands in that window.
    let (mut w, _) = drawn_form("alankar", &address_book("is not found"));
    let end = w.until(&ask("Delete this record ?"));
    assert!(matches!(&end, Action::NeedsPerson(why) if why.contains("Delete this record ?")), "{end:?}");
    // The same for an answer that the map gives by its words.
    let (mut w, _) = drawn_form("alankar", &address_book(""));
    let end =
        w.until(&full.clone().put(17, 18, " ".repeat(20).as_str()).put(20, 20, "Client is not found").put(21, 20, "Erase the client ?"));
    assert!(matches!(&end, Action::NeedsPerson(why) if why.contains("Erase the client ?")), "{end:?}");
}

/// DRAWN screens. Esc leaves this form, but it would also answer a question that stands on it.
#[test]
fn the_key_that_leaves_answers_no_question() {
    let values = sample("fluxo");
    let saved = |then: &str| {
        let (mut w, full) = drawn_form("fluxo", &values);
        assert_eq!(w.until(&full.put(22, 2, "Confirma Inclusão ?  SimNao").at(22, 23)), Action::Key(ENTER));
        let again = drawn_empty("fluxo").put(22, 2, then).at(22, 40);
        assert_eq!(w.until(&again), Action::StartChecking);
        w.until(&again)
    };
    assert!(matches!(saved(""), Action::Key(_)));
    unsure(&saved("Cadastra outra conta ?  SimNao"), "Cadastra outra conta ?");
    unsure(&saved("Confirma Inclusão ?  SimNao"), "the save question did not go away");
}
