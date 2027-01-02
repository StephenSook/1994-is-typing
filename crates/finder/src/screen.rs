//! What one screen says about its keys. Nothing here knows a program.

use contract::Rows;
use serde::{Deserialize, Serialize};
use text::Table;

const COLS: usize = Rows::COLS;

/// The letters of one screen, as hex.
#[derive(Debug, Clone, Deserialize)]
pub struct Frame {
    pub rows: usize,
    #[serde(with = "hex")]
    pub cells: Vec<u8>,
}

mod hex {
    use serde::{Deserialize, Deserializer, de::Error};
    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<u8>, D::Error> {
        let s = String::deserialize(d)?;
        if !s.len().is_multiple_of(2) || !s.is_ascii() {
            return Err(D::Error::custom("not hex"));
        }
        (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).map_err(D::Error::custom)).collect()
    }
}

/// A key with the word beside it. Row and column count from 0.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Shown {
    pub at: (usize, usize),
    pub word: String,
    pub key: String,
}

impl Frame {
    pub fn whole(&self) -> bool {
        self.cells.len() == self.rows * COLS && self.cells.len() >= COLS
    }

    fn letters(&self, table: &Table, row: usize) -> Vec<char> {
        self.cells[row * COLS..(row + 1) * COLS].iter().map(|&b| table.picture(b).unwrap_or(' ')).collect()
    }

    pub fn line(&self, table: &Table, row: usize) -> String {
        self.letters(table, row).into_iter().collect()
    }

    /// Keys that the screen itself names: `OK<F10>`, `F2-print`, `[F1]=Search`, `ESC-go to main menu`.
    pub fn keys(&self, table: &Table) -> Vec<Shown> {
        let mut got: Vec<Shown> = Vec::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            for (at, len, key) in key_names(&line) {
                let after: String = line[at + len..].iter().collect();
                let before: String = line[..at].iter().collect();
                let closed = after.trim_start_matches([' ', '>', ')', ']', '}']);
                let mark = closed.starts_with(['-', '=', ':', '─']);
                let left = before.trim_end();
                let framed = left.ends_with(['<', '(', '[', '{']);
                let near = left.trim_end_matches(['<', '(', '[', '{', ' ']);
                // Word<F10> has its word on the left, with no space before the bracket. All others have it on the right.
                let word = if framed && !mark && before.chars().rev().nth(1).is_some_and(char::is_alphanumeric) {
                    near.rsplit([' ', '│', '║', '█', '▄']).next().unwrap_or_default().to_owned()
                } else if mark {
                    phrase(closed.trim_start_matches(['-', '=', ':', '─', ' ']))
                } else if framed || at == 0 || line[at - 1] == ' ' {
                    phrase(closed)
                } else {
                    continue;
                };
                if word.chars().any(char::is_alphabetic) {
                    let one = Shown { at: (row, at), word, key };
                    if !got.iter().any(|s| (&s.word, &s.key) == (&one.word, &one.key)) {
                        got.push(one);
                    }
                }
            }
        }
        got
    }
}

fn border(c: char) -> bool {
    matches!(c, '─'..='▟' | '|')
}

/// The words up to a wide gap, a border or the next key.
fn phrase(text: &str) -> String {
    let end = text.find("  ").unwrap_or(text.len());
    text[..end]
        .split(|c: char| border(c) || matches!(c, '<' | '[' | '(' | '>'))
        .next()
        .unwrap_or_default()
        .trim()
        .chars()
        .take(24)
        .collect()
}

const NAMES: &[(&str, &str)] = &[
    ("ENTER", "Enter"),
    ("INVIO", "Enter"),
    ("RETURN", "Enter"),
    ("ESC", "Esc"),
    ("PGDN", "PageDown"),
    ("PGUP", "PageUp"),
    ("END", "End"),
    ("HOME", "Home"),
    ("INS", "Insert"),
    ("INSERT", "Insert"),
    ("DEL", "Delete"),
    ("DELETE", "Delete"),
    ("CANC", "Delete"),
];

/// Places where the line names a key: (column, letters, name of the key).
fn key_names(line: &[char]) -> Vec<(usize, usize, String)> {
    let mut got = Vec::new();
    let mut i = 0;
    while i < line.len() {
        if !line[i].is_ascii_alphanumeric() {
            i += 1;
            continue;
        }
        let start = i;
        while i < line.len() && line[i].is_ascii_alphanumeric() {
            i += 1;
        }
        let word: String = line[start..i].iter().collect::<String>().to_ascii_uppercase();
        let function = word.strip_prefix('F').and_then(|n| n.parse::<u8>().ok()).filter(|n| (1..=12).contains(n)).map(|n| format!("F{n}"));
        if let Some(key) = function.or_else(|| NAMES.iter().find(|(n, _)| *n == word).map(|(_, k)| (*k).to_owned())) {
            got.push((start, i - start, key));
        }
    }
    got
}
