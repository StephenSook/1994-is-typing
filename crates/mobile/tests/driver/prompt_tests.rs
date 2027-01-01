//! Test the gate alone, without starting a session or claiming that the whole key path works.
#![allow(clippy::unwrap_used)]
use super::*;
use crate::gate::{Known, Others, Rules, check};

fn plan(json: &str) -> Plan {
    Plan { map: contract::read(json).unwrap(), boxes: vec![], open_by: None, holes: vec![] }
}

fn page(plan: &Plan, row: u8, col: u8, message: &str) -> Screen {
    let table = text::Table::by_name(&plan.map.text.screen.table).unwrap();
    let mut cells = [b' '; 2000];
    let title = &plan.map.expect_title;
    for (r, c, words) in [(title.row, title.col, title.text.as_str()), (row, col, message)] {
        let start = usize::from(r) * 80 + usize::from(c);
        for (cell, ch) in cells[start..].iter_mut().zip(words.chars()) {
            *cell = table.byte(ch).unwrap();
        }
    }
    Screen::from_parts(&cells, &[7; 2000], Rows::R25, (0, 0), &table).unwrap()
}

fn rules(plan: &Plan, cue: Option<String>) -> Rules {
    Rules {
        line: cue.as_ref().and_then(|cue| {
            plan.map
                .end_keys
                .iter()
                .find(|s| s.wait_for.as_ref() == Some(cue))
                .and_then(|s| s.line.clone())
                .or_else(|| plan.map.after_save_answers.iter().find(|a| a.when_shown == *cue).and_then(|a| a.line.clone()))
        }),
        own: cue,
        known: Known::Form(page(plan, 0, 0, ""), Others::Same),
        form: Some(0..0),
        gone: Default::default(),
    }
}

fn verify_line(plan: &Plan, cue: &str, row: u8, col: u8, words: &str) {
    let rules = rules(plan, Some(cue.into()));
    assert!(check(plan, &page(plan, row, col, words), &rules).is_ok(), "{words}");
    for (r, c, line) in [
        (row - 1, col, words.into()),
        (row, col + 1, words.into()),
        (row, col, format!("{words} X")),
        (row, col, format!("{words} Esc?")),
        (row, col, words.chars().take(words.chars().count() - 1).collect()),
    ] {
        assert!(check(plan, &page(plan, r, c, &line), &rules).is_err(), "{line}");
    }
}

#[test]
fn picks_from_a_list() {
    // The choices are in found.json. The next question is in spikes/2d/control/camera3.txt.
    let camera = plan(include_str!("../../../../programs/camera3/map.json"));
    let save = camera.map.end_keys[0].wait_for.as_deref().unwrap();
    verify_line(&camera, save, 23, 2, "Escolha a Opção :  Confirmar   Modificar   Abandonar");
    verify_line(&camera, &camera.map.after_save_answers[0].when_shown, 23, 13, "DESEJA CADASTRAR MAIS UM SOCIO ?  Sim ou Não");
}

#[test]
fn the_cash_book_puts_the_two_choices_side_by_side() {
    // FUNCOES.PRG puts the question at 2, Sim at 23 and Nao at 26.
    let fluxo = plan(include_str!("../../../../programs/fluxo/map.json"));
    verify_line(&fluxo, fluxo.map.end_keys[0].wait_for.as_deref().unwrap(), 22, 2, "Confirma Inclusão ?  SimNao");
}

#[test]
fn the_two_recorded_choices_must_match_in_full() {
    // The maps of the product leave these places out. This driver is not in the product, so its test brings them.
    let at = |row, col, width, text: &str| Some(contract::QuestionLine { row, col, width, text: text.into() });
    let mut book = plan(include_str!("../../../../programs/alankar/map.json"));
    book.map.end_keys[0].line = at(14, 22, 39, "[Change it] [Save] [Cancel]");
    verify_line(&book, "[Save]", 14, 22, "[Change it]    [Save]    [Cancel]");
    let mut stock = plan(include_str!("../../../../programs/dhpos/map.json"));
    stock.map.after_save_answers[0].line = at(12, 19, 56, "1. APRINT6.EXE is running, continue.");
    verify_line(&stock, "APRINT6.EXE is running", 12, 19, "1. APRINT6.EXE is running, continue.");
}

#[test]
fn the_stock_heading_is_fixed_even_when_it_is_the_save_cue() {
    let stock = plan(include_str!("../../../../programs/dhpos/map.json"));
    let title = page(&stock, 0, 0, "");
    for cue in [None, stock.map.end_keys[0].wait_for.clone()] {
        let rules = rules(&stock, cue);
        assert!(check(&stock, &title, &rules).is_ok());
        assert!(check(&stock, &page(&stock, 1, 35, "change"), &rules).is_err());
    }
}

#[test]
fn a_line_on_a_heading_does_not_make_it_a_clearable_message() {
    let mut stock = plan(include_str!("../../../../programs/dhpos/map.json"));
    let title = &stock.map.expect_title;
    stock.map.end_keys[0].line = Some(contract::QuestionLine { row: title.row, col: title.col, width: 79, text: title.text.clone() });
    let screen = page(&stock, 0, 0, "");
    let save = rules(&stock, Some(title.text.clone()));
    assert!(matches!(check(&stock, &screen, &save), Ok(None)));
    assert!(check(&stock, &screen, &rules(&stock, None)).is_ok());
}
