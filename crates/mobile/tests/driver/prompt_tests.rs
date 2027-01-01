//! The words of a question against the line that the map names. A picture that fails here starts no session.
#![allow(clippy::unwrap_used)]
use super::*;
use crate::prompt::Prompt;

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

fn verify_line(plan: &Plan, cue: &str, row: u8, col: u8, words: &str) {
    let ends = plan.map.end_keys.iter().find(|s| s.wait_for.as_deref() == Some(cue)).and_then(|s| s.line.as_ref());
    let line = ends.or_else(|| plan.map.after_save_answers.iter().find(|a| a.when_shown == cue).and_then(|a| a.line.as_ref())).unwrap();
    let fits = |r: u8, c: u8, words: &str| {
        let screen = page(plan, r, c, words);
        (0..25).any(|at| Prompt::fits(plan, line, at, &screen.row_text(at).unwrap()))
    };
    assert!(fits(row, col, words), "{words}");
    for (r, c, line) in [
        (row - 1, col, words.into()),
        (row, col + 1, words.into()),
        (row, col, format!("{words} X")),
        (row, col, format!("{words} Esc?")),
        (row, col, words.chars().take(words.chars().count() - 1).collect()),
    ] {
        assert!(!fits(r, c, &line), "{line}");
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
    let book = plan(include_str!("../../../../programs/alankar/map.json"));
    verify_line(&book, "[Save]", 14, 22, "[Change it]    [Save]    [Cancel]");
    let stock = plan(include_str!("../../../../programs/dhpos/map.json"));
    verify_line(&stock, "APRINT6.EXE is running", 12, 19, "1. APRINT6.EXE is running, continue.");
}
