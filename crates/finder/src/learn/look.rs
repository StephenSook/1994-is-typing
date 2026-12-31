//! What one screen shows: the box under the cursor, the boxes with their labels, the keys it offers, a question, a row of answers.
//! Nothing here knows a program. A label can hold a value of an old record, so the caller must not write whole screens down.

use super::words::{self, Judged, Role};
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
    /// Judged from the whole dialog, not from this line alone.
    pub judged: Judged,
    /// The keys go to this question, and not to a box somewhere else on the screen.
    pub active: bool,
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
        // In a list the lines above and below are other records, between the same borders. Its heading stands above a line that goes across.
        let edge = |row: usize, col: Option<usize>| col.is_none_or(|x| x >= COLS || border(self.letters(table, row)[x]));
        let bounded = |row: usize| edge(row, c.checked_sub(1)) && edge(row, Some(c + n));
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
        if r > 0 && bounded(r) && (bounded(r - 1) || across == Some(r - 1)) {
            return across.filter(|&row| row > 0).and_then(|row| above(row - 1));
        }
        (r > 0).then(|| above(r - 1)).flatten()
    }

    /// Did a window open with the cursor in it? A new corner stands left above the cursor, and one right below.
    pub fn window_since(&self, table: &Table, before: &Frame) -> bool {
        let (row, col) = self.cursor;
        let new = |r: usize, c: usize, is: &[char]| {
            let p = self.letters(table, r)[c];
            is.contains(&p) && before.letters(table, r)[c] != p
        };
        let left = (0..row.min(self.rows)).any(|r| (0..=col.min(COLS - 1)).any(|c| new(r, c, &['┌', '╔', '╒', '╓'])));
        left && (row + 1..self.rows).any(|r| (col.min(COLS - 1)..COLS).any(|c| new(r, c, &['┘', '╝', '╛', '╜'])))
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

    /// The smallest window with whole sides around a place: top, left, bottom, right, with its frame.
    /// Lines that only divide a window have no corners, so all parts of a divided window count as one.
    fn frame_around(&self, table: &Table, row: usize, col: usize) -> Option<(usize, usize, usize, usize)> {
        let lines: Vec<Vec<char>> = (0..self.rows).map(|r| self.letters(table, r)).collect();
        let side = |c: usize, t: usize, b: usize| (t + 1..b).all(|r| border(lines[r][c]));
        let mut best: Option<(usize, usize, usize, usize)> = None;
        for t in 0..row {
            for l in (0..col).filter(|&l| matches!(lines[t][l], '┌' | '╔' | '╒' | '╓')) {
                for b in (row + 1..self.rows).filter(|&b| matches!(lines[b][l], '└' | '╚' | '╘' | '╙') && side(l, t, b)) {
                    for r in (col + 1..COLS).filter(|&r| {
                        matches!(lines[t][r], '┐' | '╗' | '╕' | '╖') && matches!(lines[b][r], '┘' | '╝' | '╛' | '╜') && side(r, t, b)
                    }) {
                        if best.is_none_or(|(a, c, d, e)| (b - t) * (r - l) < (d - a) * (e - c)) {
                            best = Some((t, l, b, r));
                        }
                    }
                }
            }
        }
        best
    }

    /// Every line of the dialog that a place belongs to. With a frame: all in the frame, its title too.
    /// Without one: the whole line, the lines beside it whatever their colour, and on from there as long as the ground colour is the same.
    pub fn dialog(&self, table: &Table, row: usize, col: usize) -> Vec<String> {
        let part = |r: usize, a: usize, b: usize| -> String {
            self.letters(table, r)[a..=b].iter().map(|&c| if border(c) { ' ' } else { c }).collect::<String>().trim().to_owned()
        };
        if let Some((t, l, b, r)) = self.frame_around(table, row, col) {
            return (t..=b).map(|y| part(y, l, r)).filter(|x| !x.is_empty()).collect();
        }
        let ground = self.colour(row, col) >> 4;
        let same = |r: usize| self.colour(r, col) >> 4 == ground;
        let mut top = row.saturating_sub(1);
        while top > 0 && same(top) {
            top -= 1;
        }
        let mut end = (row + 1).min(self.rows - 1);
        while end + 1 < self.rows && same(end) {
            end += 1;
        }
        (top..=end).map(|y| part(y, 0, COLS - 1)).filter(|x| !x.is_empty()).collect()
    }

    /// All questions with two letters as answers on the screen: `(S/N)`, `[Y / N]`, `(K/E)`.
    pub fn questions(&self, table: &Table) -> Vec<Asks> {
        let mut got = Vec::new();
        let boxed = self.here(table);
        for row in 0..self.rows {
            let line = self.letters(table, row);
            for i in 0..COLS {
                if let Some((yes, no)) = two_letters(&line[i..]) {
                    let left: String = line[..i].iter().collect();
                    // Up to the last border, however wide the gaps between the words are.
                    let words = left.trim_end().rsplit(border).next().unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ");
                    got.push(Asks {
                        row,
                        more: words::asks_for_more(&words),
                        // When neither letter is N, this is a language we do not know, whatever the words look like.
                        judged: match words::judge(&self.dialog(table, row, i), &words) {
                            Judged::Harmless if !matches!(no, 'n' | 'N') => Judged::Unknown,
                            j => j,
                        },
                        words: tail(&words),
                        yes,
                        no,
                        active: boxed.is_none_or(|b| b.0 == row),
                    });
                }
            }
        }
        got
    }

    /// The question that waits for a key: the one on the line of the cursor first, then a dangerous one, then any.
    /// `(S/N)` beside a box is only a hint while the cursor stands in a box of another line.
    pub fn asks(&self, table: &Table) -> Option<Asks> {
        self.questions(table)
            .into_iter()
            .filter(|a| a.active || a.judged == Judged::Danger)
            .min_by_key(|a| (a.row != self.cursor.0, a.judged != Judged::Danger))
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
    /// A line without a key of its own belongs to the key of the line above it.
    pub fn danger_letters(&self, table: &Table) -> Vec<(char, String)> {
        let mut got = Vec::new();
        let mut above: Vec<(usize, usize, char)> = Vec::new(); // where a menu line with a key stands, and its key
        for row in 0..self.rows {
            let mut now = Vec::new();
            for (start, part) in parts(&self.letters(table, row)) {
                let end = start + part.chars().count();
                let bare = part.trim_start_matches(['[', '(', '<', ' ']);
                let first = bare.chars().next().filter(|c| c.is_alphanumeric());
                let keyed = first.filter(|_| {
                    let mark = bare.chars().nth(1);
                    bare.len() < part.len()
                        || matches!(mark, Some('.' | ')' | '-' | '=' | ':' | ']' | '>'))
                        || bare.get(1..3).is_some_and(|x| x == " -" || x == " =")
                });
                let owner = above.iter().find(|(a, b, _)| *a < end && start < *b).map(|o| o.2);
                if words::dangerous(&part) {
                    let text: String = bare.chars().take(24).collect();
                    got.extend(first.into_iter().chain(owner.filter(|_| keyed.is_none())).map(|c| (c, text.clone())));
                }
                if let Some(key) = keyed.or(owner) {
                    now.push((start, end, key));
                }
            }
            above = now;
        }
        got
    }
}

/// `(S/N)`, `[Y / N]`, `(K/E)` at the start of these cells: the letter for yes and the letter for no.
fn two_letters(cells: &[char]) -> Option<(char, char)> {
    let mut rest = cells.iter().copied().filter(|c| *c != ' ');
    let near = cells.iter().take(9).any(|c| matches!(c, ')' | ']' | '>'));
    let (open, a, slash, b, close) = (rest.next()?, rest.next()?, rest.next()?, rest.next()?, rest.next()?);
    let shape = cells[0] == open && matches!(open, '(' | '[' | '<') && slash == '/' && matches!(close, ')' | ']' | '>') && near;
    let first_no = matches!(a, 'n' | 'N') && !matches!(b, 'n' | 'N');
    (shape && a.is_alphabetic() && b.is_alphabetic()).then_some(if first_no { (b, a) } else { (a, b) })
}

/// The pieces of a line between borders and gaps, with the column where each one starts.
fn parts(line: &[char]) -> Vec<(usize, String)> {
    let mut got = Vec::new();
    let mut i = 0;
    while i < line.len() {
        if line[i] == ' ' || border(line[i]) {
            i += 1;
            continue;
        }
        let start = i;
        while i < line.len() && !border(line[i]) && !(line[i] == ' ' && line.get(i + 1).is_none_or(|&c| c == ' ')) {
            i += 1;
        }
        got.push((start, line[start..i].iter().collect()));
    }
    got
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
    // "Cat. : M": what stands behind the colon belongs to the box.
    let text = text.rsplit_once(':').map_or(text.as_str(), |(name, _)| if name.chars().any(char::is_alphabetic) { name } else { &text });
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
