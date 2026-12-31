//! What one screen shows: the box under the cursor, the boxes with their labels, the keys it offers, a question, a row of answers.
//! Nothing here knows a program. A label can hold a value of an old record, so the caller must not write whole screens down.

use super::words::{self, Role};
use contract::Rows;
use serde::{Deserialize, Serialize};
use text::Table;

const COLS: usize = Rows::COLS;

/// One screen as the hands send it. Letters and colours as hex.
#[derive(Debug, Clone, Deserialize)]
pub struct Frame {
    pub rows: usize,
    pub cursor: (usize, usize),
    #[serde(with = "hex")]
    pub cells: Vec<u8>,
    #[serde(with = "hex")]
    pub colours: Vec<u8>,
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

/// Row, column, length in cells. Counts from 0.
pub type At = (usize, usize, usize);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Shown {
    pub word: String,
    pub key: String,
    pub role: Role,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Asks {
    pub row: usize,
    pub words: String,
    pub yes: char,
    pub no: char,
    pub more: bool,
    pub danger: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Choice {
    pub word: String,
    pub at: At,
    pub role: Role,
    pub here: bool,
}

impl Frame {
    pub fn whole(&self) -> bool {
        self.cells.len() == self.rows * COLS && self.colours.len() == self.cells.len() && self.cells.len() >= COLS
    }

    pub fn letters(&self, table: &Table, row: usize) -> Vec<char> {
        self.cells[row * COLS..(row + 1) * COLS].iter().map(|&b| table.picture(b).unwrap_or(' ')).collect()
    }

    pub fn line(&self, table: &Table, row: usize) -> String {
        self.letters(table, row).into_iter().collect()
    }

    fn colour(&self, row: usize, col: usize) -> u8 {
        self.colours[row * COLS + col]
    }

    /// The run of cells with one colour around a place.
    fn run(&self, row: usize, col: usize) -> At {
        let here = self.colour(row, col);
        let start = (0..=col).rev().take_while(|&c| self.colour(row, c) == here).last().unwrap_or(col);
        let end = (col..COLS).take_while(|&c| self.colour(row, c) == here).last().unwrap_or(col);
        (row, start, end + 1 - start)
    }

    /// The box under the cursor: a run of cells in a colour of its own, without a border line in it.
    /// A cursor just behind a full box still belongs to it.
    pub fn here(&self, table: &Table) -> Option<At> {
        let (row, col) = self.cursor;
        if row >= self.rows || col >= COLS {
            return None;
        }
        let good = |(r, c, n): At| {
            let own = |x: usize| self.colour(r, x) != self.colour(r, c);
            n <= 72
                && (c == 0 || own(c - 1))
                && (c + n == COLS || own(c + n))
                && !self.letters(table, r)[c..c + n].iter().any(|&p| border(p))
                && !self.window(r, c, n)
        };
        let run = self.run(row, col);
        if good(run) {
            return Some(run);
        }
        (col > 0).then(|| self.run(row, col - 1)).filter(|r| r.1 + r.2 == col && good(*r))
    }

    /// The inside of a window has the same run of colour on the line above or below, and words that go on. Boxes stand alone.
    fn window(&self, r: usize, c: usize, n: usize) -> bool {
        let same = |row: usize| row < self.rows && self.run(row, c) == (row, c, n);
        n >= 30 && ((r > 0 && same(r - 1)) as u8 + same(r + 1) as u8) == 2
    }

    /// Words left of a box on its own line, or the heading above it.
    pub fn label(&self, table: &Table, (r, c, n): At) -> Option<String> {
        let line = self.letters(table, r);
        // Go left over cells of any colour until a border, another box's colour or a wide gap after the words.
        let mut start = c;
        let mut gap = 0;
        let mut seen = false;
        while start > 0 {
            let p = line[start - 1];
            if border(p) || (seen && self.colour(r, start - 1) == self.colour(r, c)) {
                break;
            }
            gap = if p == ' ' { gap + 1 } else { 0 };
            seen |= p.is_alphanumeric();
            if seen && gap >= 3 {
                break;
            }
            start -= 1;
        }
        if let Some(name) = name_in(&line[start..c]) {
            return Some(name);
        }
        // In a list, the heading stands above a line that goes across.
        let across = (0..r).rev().find(|&row| self.letters(table, row)[c..c + n].iter().all(|&p| border(p)));
        let above = |row: usize| {
            let line = self.letters(table, row);
            let (mut a, mut b) = (c, c + n);
            while a > 0 && !border(line[a - 1]) && line[a - 1] != ' ' {
                a -= 1;
            }
            while b < COLS && !border(line[b]) && line[b] != ' ' {
                b += 1;
            }
            name_in(&line[a..b])
        };
        across.filter(|&row| row > 0).and_then(|row| above(row - 1)).or_else(|| (r > 0).then(|| above(r - 1)).flatten())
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
                    let one = Shown { role: words::role(&word), word, key };
                    if !got.contains(&one) {
                        got.push(one);
                    }
                }
            }
        }
        got
    }

    /// A yes or no question: `(S/N)`, `[Y/N]`, `(s/n)`.
    pub fn asks(&self, table: &Table) -> Option<Asks> {
        for row in 0..self.rows {
            let line = self.letters(table, row);
            for i in 0..COLS - 4 {
                let w = &line[i..i + 5];
                let open = matches!(w[0], '(' | '[' | '<') && matches!(w[4], ')' | ']' | '>');
                if open && w[2] == '/' && w[1].is_alphabetic() && matches!(w[3], 'n' | 'N') {
                    let left: String = line[..i].iter().collect();
                    let words =
                        left.rsplit(border).next().unwrap_or_default().trim().rsplit("  ").next().unwrap_or_default().trim().to_owned();
                    return Some(Asks {
                        row,
                        more: words::asks_for_more(&words),
                        danger: words::dangerous(&words),
                        words: tail(&words),
                        yes: w[1],
                        no: w[3],
                    });
                }
            }
        }
        None
    }

    /// Answers that stand apart on one line, in brackets or in their own colour, with the cursor or the odd colour on one of them.
    /// One of them must be a word for save, yes or leave: a title is not a row of answers.
    pub fn answers(&self, table: &Table, before: &Frame) -> Vec<Choice> {
        for row in 0..self.rows {
            let (line, was) = (self.letters(table, row), before.letters(table, row));
            if line == was {
                continue;
            }
            let mut words: Vec<(usize, usize)> = Vec::new();
            let mut i = 0;
            while i < COLS {
                if !line[i].is_alphanumeric() {
                    i += 1;
                    continue;
                }
                let start = i;
                while i < COLS && (line[i].is_alphanumeric() || (line[i] == ' ' && i + 1 < COLS && line[i + 1].is_alphanumeric())) {
                    i += 1;
                }
                if line[start..i] != was[start..i] && line[start].is_alphabetic() {
                    words.push((start, i));
                }
            }
            if words.len() < 2 || words.len() > 6 {
                continue;
            }
            let colours: Vec<u8> = words.iter().map(|w| self.colour(row, w.0)).collect();
            let odd = colours
                .iter()
                .position(|c| colours.iter().filter(|x| *x == c).count() == 1)
                .filter(|_| colours.len() > 2 || colours[0] != colours[1]);
            let on = |w: &(usize, usize)| self.cursor.0 == row && w.0 <= self.cursor.1 + 1 && self.cursor.1 <= w.1;
            let current = words.iter().position(on).or(if colours.len() > 2 { odd } else { None });
            let got: Vec<Choice> = words
                .iter()
                .enumerate()
                .map(|(n, w)| {
                    let word: String = line[w.0..w.1].iter().collect();
                    Choice { role: answer_role(&word), word, at: (row, w.0, w.1 - w.0), here: current == Some(n) }
                })
                .collect();
            if current.is_some() && got.iter().any(|c| c.role == Role::Save) {
                return got;
            }
        }
        Vec::new()
    }

    /// The words under a highlight. Enter chooses them, so Enter needs a look at them first.
    pub fn highlight(&self, table: &Table) -> Option<String> {
        let (row, col) = self.cursor;
        if row >= self.rows || col >= COLS {
            return None;
        }
        let (r, c, n) = self.run(row, col);
        let inside = |row: usize| row < self.rows && self.run(row, c) == (row, c, n);
        if (r > 0 && inside(r - 1)) && inside(r + 1) {
            return None; // the plain inside of a window
        }
        Some(self.letters(table, r)[c..c + n].iter().collect::<String>().trim().to_owned()).filter(|w| w.chars().any(char::is_alphabetic))
    }

    /// Menu lines that name a danger and the key in front of them: `7. Close Register`, `E - Exclui`, `[D]elete`.
    pub fn danger_letters(&self, table: &Table) -> Vec<(char, String)> {
        let mut got = Vec::new();
        for row in 0..self.rows {
            let line: String = self.line(table, row).chars().map(|c| if border(c) { '|' } else { c }).collect();
            for part in line.split('|').flat_map(|p| p.split("  ")).map(str::trim).filter(|p| words::dangerous(p)) {
                let part = part.trim_start_matches(['[', '(', '<', ' ']);
                if let Some(c) = part.chars().next().filter(|c| c.is_alphanumeric()) {
                    got.push((c, part.chars().take(24).collect()));
                }
            }
        }
        got
    }
}

fn answer_role(word: &str) -> Role {
    match words::role(word) {
        Role::Other if matches!(words::plain(word).as_str(), "sim" | "si" | "yes" | "ja" | "oui") => Role::Save,
        r => r,
    }
}

fn tail(words: &str) -> String {
    let n = words.chars().count();
    words.chars().skip(n.saturating_sub(40)).collect::<String>().trim().to_owned()
}

pub fn border(c: char) -> bool {
    matches!(c, '─'..='▟' | '|')
}

fn name_in(cells: &[char]) -> Option<String> {
    let text: String = cells.iter().map(|&c| if border(c) { ' ' } else { c }).collect();
    let text = text.trim_matches(|c: char| !c.is_alphanumeric() && c != '.').trim_end_matches(['.', ':', ' ']);
    let last = text.rsplit("   ").next().unwrap_or_default().trim();
    last.chars().any(char::is_alphabetic).then(|| last.split_whitespace().collect::<Vec<_>>().join(" "))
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
