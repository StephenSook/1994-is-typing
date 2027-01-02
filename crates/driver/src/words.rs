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
    "encerr", // write over, void
    "overwrit",
    "replac",
    "substitu",
    "sobrescrev",
    "sobrescrib",
    "reemplaz",
    "sostitu",
    "sovrascriv",
    "remplac",
    "ecras",
    "ersetz",
    "uberschreib",
    "ueberschreib",
    "void",
    "anula",
    "storn",
];
/// Whole words. "Post" posts a day, "postcode" does not.
const DANGER_WHOLE: &[&str] = &["del", "pack", "post", "posting", "postar", "buchen", "verbuchen", "contabilizar", "contabilizza"];
const DANGER_PHRASES: &[&str] = &["end of day", "day end", "fim do dia", "fim de dia", "fin del dia", "fin de dia"];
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
    let words = format!(" {} ", squeezed(&plain(text)));
    begins(text, DANGER, DANGER_WHOLE) || DANGER_PHRASES.iter().any(|p| words.contains(&format!(" {p} ")))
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

const KEY_NAMES: &[&str] = &["esc", "enter", "ins", "del", "pgup", "pgdn", "tab"];
/// These join a key to its label: "F6-Exclui", "Delete=F6", "3. Day close".
const JOINS: &str = "-=:.)>";

fn is_key_name(word: &str) -> bool {
    KEY_NAMES.contains(&word) || word.strip_prefix('f').is_some_and(|n| n.parse::<u8>().is_ok_and(|n| (1..=12).contains(&n)))
}

/// The keys that a line names, with the brackets around them: "F6", "<E>", "3.". `key` counts wherever it stands alone.
fn keys_in(line: &[char], key: &str) -> Vec<(Range<usize>, bool)> {
    let mut keys = Vec::new();
    let mut from = 0;
    while from < line.len() {
        if !line[from].is_alphanumeric() {
            from += 1;
            continue;
        }
        let to = from + line[from..].iter().take_while(|c| c.is_alphanumeric()).count();
        let word: String = line[from..to].iter().collect();
        let behind = line.get(to).copied().unwrap_or(' ');
        let bracketed = from > 0 && matches!((line[from - 1], behind), ('<', '>') | ('[', ']') | ('(', ')'));
        let single = to - from == 1 && (bracketed || JOINS.contains(behind));
        let wanted = word == key;
        if wanted || single || is_key_name(&word) {
            let around = if bracketed { from - 1..to + 1 } else { from..to };
            keys.push((around, wanted));
        }
        from = to;
    }
    keys
}

/// The text between a key and the next one, or up to a gap of three spaces or a line of a frame, in reading order from the key.
/// Between two keys it belongs to the nearer one, and a join counts as no distance.
fn side(text: &[char], open: bool) -> &[char] {
    let blank = |c: char| c == ' ';
    let wall = |i: usize| ('\u{2500}'..='\u{257f}').contains(&text[i]) || (text[i..].len() > 2 && text[i..i + 3].iter().all(|c| blank(*c)));
    let far = |mut cells: Box<dyn Iterator<Item = &char> + '_>| {
        let mut n = 0;
        cells
            .find(|c| {
                !blank(**c) || {
                    n += 1;
                    false
                }
            })
            .map_or(n, |c| if JOINS.contains(*c) { 0 } else { n })
    };
    match (0..text.len()).find(|&i| wall(i)) {
        Some(end) => &text[..end],
        None if open || far(Box::new(text.iter())) <= far(Box::new(text.iter().rev())) => text,
        None => &[],
    }
}

/// The screen itself says that this key deletes, posts, closes the day or purges.
pub fn screen_calls_it_danger(line: &str, key: &str) -> bool {
    let line: Vec<char> = line.to_lowercase().chars().collect();
    let keys = keys_in(&line, &key.to_lowercase());
    (0..keys.len()).filter(|&i| keys[i].1).any(|i| {
        let at = &keys[i].0;
        let before = i.checked_sub(1).map(|b| keys[b].0.end);
        let after = keys.get(i + 1).map(|k| k.0.start);
        let left: Vec<char> = line[before.unwrap_or(0)..at.start].iter().rev().copied().collect();
        let left: String = side(&left, before.is_none()).iter().rev().collect();
        // "<E>xclui" is one word, so the key itself belongs to its label.
        let name: String = line[at.clone()].iter().collect();
        let right: String = side(&line[at.end..after.unwrap_or(line.len())], after.is_none()).iter().collect();
        dangerous(&left) || dangerous(&(name + &right))
    })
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
        // The whole label counts, before the key and behind it.
        for (line, key) in [
            ("F5 Satz aendern  F6 Satz loeschen", "F6"),
            ("Delete=F6  Edit=F7", "F6"),
            ("1. Sales   3. Day close", "3"),
            ("Delete this record? Enter", "Enter"),
            ("F2 Edit  F6 End of day", "F6"),
        ] {
            assert!(screen_calls_it_danger(line, key), "{line}: {key}");
        }
        for (line, key) in [
            ("F5 Satz aendern  F6 Satz loeschen", "F5"),
            ("Delete=F6  Edit=F7", "F7"),
            ("1. Sales   3. Day close", "1"),
            ("│ 3 │ Delete", "3"),
        ] {
            assert!(!screen_calls_it_danger(line, key), "{line}: {key}");
        }
    }
}
