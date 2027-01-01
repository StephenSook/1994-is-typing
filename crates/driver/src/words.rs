//! Words that old programs use for the keys and questions that we must not touch, in six languages.
//! `crates/finder` has a longer list for learning a map. Here a map exists, so only the dangerous words are needed.

use std::ops::Range;

/// Delete, purge, close: a word that begins like this.
const DANGER: &[&str] = &[
    // delete
    "delet",
    "erase",
    "remov",
    "exclu",
    "apag",
    "elimin",
    "cancella",
    "borra",
    "suprim",
    "supprim",
    "effac",
    "losch",
    "loesch",
    "entfern",
    // purge
    "purg",
    "wipe",
    "zera",
    "azzer",
    "vacia",
    "svuota",
    "format", // close the day
    "close",
    "closing",
    "fecha",
    "chiud",
    "chius",
    "cerrar",
    "cierre",
    "clotur",
    "abschluss",
    "tagesabschluss",
    "schliess",
];
/// Whole words. "Post" posts a day, "postcode" does not.
const DANGER_WHOLE: &[&str] = &["del", "pack", "post", "posting", "postar", "buchen", "verbuchen", "contabilizar", "contabilizza"];
const PRINTER: &[&str] = &["print", "imprim", "impress", "stampa", "druck", "ausdruck"];

fn plain(text: &str) -> String {
    text.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            c => c,
        })
        // "<E>xclui" is one word.
        .filter(|c| !"<>[]()".contains(*c))
        .collect()
}

fn begins(text: &str, list: &[&str], whole: &[&str]) -> bool {
    plain(text).split(|c: char| !c.is_alphanumeric()).any(|w| whole.contains(&w) || list.iter().any(|s| w.starts_with(s)))
}

/// Is this about deleting, posting, closing the day or purging?
pub fn dangerous(text: &str) -> bool {
    begins(text, DANGER, DANGER_WHOLE)
}

pub fn about_printing(text: &str) -> bool {
    begins(text, PRINTER, &[])
}

/// Where the words stand in a line, however many spaces the program leaves between them.
pub fn locate(line: &[char], cue: &str) -> Option<Range<usize>> {
    let cue: Vec<char> = squeezed(cue).chars().collect();
    (0..line.len()).filter(|&from| line[from] != ' ').find_map(|from| {
        let mut at = from;
        for &c in &cue {
            if line.get(at) != Some(&c) {
                return None;
            }
            at += 1;
            while c == ' ' && line.get(at) == Some(&' ') {
                at += 1;
            }
        }
        Some(from..at)
    })
}

pub fn mentions(line: &str, cue: &str) -> bool {
    locate(&line.chars().collect::<Vec<_>>(), cue).is_some()
}

pub fn squeezed(line: &str) -> String {
    line.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The word that a line gives to a key: "exclui" for F6 in "F5-Altera  F6-Exclui", and for E in "<E>xclui".
fn called(line: &str, key: &str) -> impl Iterator<Item = String> {
    let (line, key): (Vec<char>, Vec<char>) = (line.to_lowercase().chars().collect(), key.to_lowercase().chars().collect());
    let mut names = Vec::new();
    for at in 0..line.len().saturating_sub(key.len()) {
        let after = at + key.len();
        let alone = (at == 0 || !line[at - 1].is_alphanumeric()) && !line[after].is_alphanumeric();
        if !alone || line[at..after] != key[..] {
            continue;
        }
        let rest = &line[after..];
        let gap = rest.iter().take_while(|c| !c.is_alphanumeric()).count();
        // Another key or another column of the menu begins after a wide gap.
        if rest[..gap].windows(3).any(|w| w == [' ', ' ', ' ']) {
            continue;
        }
        let word: String = rest[gap..].iter().take_while(|c| c.is_alphanumeric()).collect();
        let inside = gap == 1 && key.len() == 1 && ">])".contains(rest[0]);
        names.push(if inside { key.iter().collect::<String>() + &word } else { word });
    }
    names.into_iter()
}

/// The screen itself says that this key deletes, posts, closes the day or purges.
pub fn screen_calls_it_danger(line: &str, key: &str) -> bool {
    called(line, key).any(|word| dangerous(&word))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn danger_is_a_word_and_not_a_part_of_one() {
        for bad in ["Confirma exclusão ?", "<E>xclui", "Delete?", "DEL-delete", "Close the day", "Post now", "Tabelle löschen?", "Purge"]
        {
            assert!(dangerous(bad), "{bad}");
        }
        for fine in [
            "Confirma Inclusão ? SimNao",
            "Os dados estao corretos (S/N)?",
            "Postcode",
            "Enclosed",
            "Deseja continuar (S/N)?",
            "is not found",
        ] {
            assert!(!dangerous(fine), "{fine}");
        }
        assert!(about_printing("Prepare a Impressora") && !about_printing("APRINT6.EXE is running"));
    }

    #[test]
    fn a_line_gives_a_word_to_a_key() {
        let fluxo = "Esc-Sair  Enter-Confirma  F2-Consulta  F5-Altera  F6-Exclui";
        assert!(screen_calls_it_danger(fluxo, "F6"));
        for key in ["Esc", "Enter", "F5", "F2"] {
            assert!(!screen_calls_it_danger(fluxo, key), "{key}");
        }
        let sccv = "Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui R";
        assert!(screen_calls_it_danger(sccv, "E") && !screen_calls_it_danger(sccv, "R") && !screen_calls_it_danger(sccv, "A"));
        let alankar = "  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu";
        assert!(
            screen_calls_it_danger(alankar, "Del") && !screen_calls_it_danger(alankar, "Ins") && !screen_calls_it_danger(alankar, "F7")
        );
        assert!(screen_calls_it_danger("6. Purge old sales", "6") && screen_calls_it_danger("[D] Delete", "D"));
        assert!(!screen_calls_it_danger("Clientes 6     Exclui", "6"));
    }
}
