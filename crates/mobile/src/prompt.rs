//! A map names a cue. It can point us to a question, but cannot establish the rest of its wording.
use crate::form::Plan;
use std::ops::Range;

fn words(line: &str) -> impl Iterator<Item = &str> {
    line.split(' ').filter(|word| !word.is_empty())
}

/// Find candidates even when the program leaves extra spaces between words.
pub fn mentions(line: &str, cue: &str) -> bool {
    line.contains(cue)
        || cue.split_once(' ').is_some_and(|(first, _)| line.contains(first) && words(line).collect::<Vec<_>>().join(" ").contains(cue))
}

/// Only these cells of a verified prompt may replace the previous help text.
#[derive(Clone)]
pub struct Prompt {
    pub row: u8,
    columns: Range<u8>,
}

impl Prompt {
    pub fn covers(&self, row: u8, col: u8) -> bool {
        self.row == row && self.columns.contains(&col)
    }

    pub fn read(plan: &Plan, cue: &str, row: u8, line: &str, answered: bool) -> Option<Self> {
        let map = &plan.map;
        // FormMap has no coordinates for questions. Keep the program's message area and
        // its full words together. Unchanged labels and window borders still go through the gate.
        let (columns, expected) = match (map.program_id.as_str(), row, cue) {
            // packages/contract/recorded/flows/sccv-add-customer.json
            ("sccv", 23, "Codigo novo! Deseja cadastrar") => (14..80, "Codigo novo! Deseja cadastrar (S/N)?"),
            ("sccv", 23, "Os dados estao corretos") => (14..80, "Os dados estao corretos (S/N)?"),
            ("sccv", 23, "Deseja continuar") => (14..80, "Deseja continuar (S/N)?"),
            // A second save step can put a status message in the cleared message area.
            ("sccv", 23, _) if answered && map.end_keys.iter().skip(1).any(|s| s.wait_for.as_deref() == Some(cue)) => (13..80, cue),
            // Camera 3's choice line and next member question are in found.json and spikes/2d/control/camera3.txt.
            ("camera3", 23, "Confirmar") => (2..79, "Escolha a Opção : Confirmar Modificar Abandonar"),
            ("camera3", 23, "MAIS UM SOCIO") => (13..79, "DESEJA CADASTRAR MAIS UM SOCIO ? Sim ou Não"),
            // programs/fluxo/source/FUNCOES.PRG prints the choices at 23 and 26 with no gap.
            ("fluxo", 22, "Confirma Inclusão") => (2..79, "Confirma Inclusão ? SimNao"),
            _ => return None,
        };
        let visible: String = (0u8..).zip(line.chars()).map(|(col, c)| if plan.is_masked(row, col) { ' ' } else { c }).collect();
        if map.program_id == "sccv" && !visible.starts_with("Mensagens..: ") {
            return None;
        }
        let body: String = visible.chars().skip(columns.start as usize).take(columns.len()).collect();
        if body.starts_with(' ') || !words(&body).eq(words(expected)) {
            return None;
        }
        Some(Self { row, columns })
    }
}
