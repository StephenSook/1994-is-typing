//! What one screen shows: the box under the cursor, the boxes with their labels, the keys it offers, a question, a row of answers.
//! Nothing here knows a program. A label can hold a value of an old record, so the caller must not write whole screens down.

use super::words::{self, Judged, Role};
use contract::Rows;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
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
    pub at: (usize, usize),
    pub word: String,
    pub key: String,
    pub role: Role,
}

/// Words that name a danger, and the letter that can start it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DangerLine {
    pub letter: char,
    pub words: String,
    pub at: At,
    /// The letter stands in front of the words as a key. Without it, it is only their first letter.
    pub keyed: bool,
}

/// What we know about a screen besides the screen.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Around {
    /// The form before anything was asked. A line that stood there is a hint of the form, not a new question.
    pub before: Option<Frame>,
    /// Boxes that still show what we typed. Our own values are no part of a question.
    pub ours: Vec<At>,
    /// Places of a clock.
    pub moving: Vec<usize>,
    /// What a person said, each for the full text of one question.
    pub told: Vec<Told>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Told {
    pub question: String,
    pub answer: String,
}

/// One question with everything that belongs to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Asks {
    pub row: usize,
    /// The line that asks.
    pub words: String,
    /// All its lines. A person sees this, and an answer counts for exactly this text.
    pub text: String,
    /// The letters for yes and no. A row of other answers has none.
    pub yes: Option<char>,
    pub no: Option<char>,
    /// The answer that Enter takes, when the screen shows it.
    pub chosen: Option<String>,
    pub more: bool,
    pub judged: Judged,
    /// The keys go to this question, and not to a box somewhere else on the screen.
    pub active: bool,
    /// A dangerous word stands in the question itself, not only somewhere on the screen.
    pub near: bool,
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
        let good = |at: At| self.alone(table, at);
        let run = self.run(row, col);
        // What stands on both sides of a full box is no box of its own, but the ground that it lies on. Between two boxes it is the other
        // way round, so the ground is the colour that has more of the screen.
        let full = (col > 0 && run.1 == col).then(|| self.run(row, col - 1)).filter(|b| b.1 > 0 && good(*b));
        let size = |c: usize| self.colours.iter().filter(|x| **x == self.colour(row, c)).count();
        if let Some(b) = full.filter(|b| self.colour(row, b.1 - 1) == self.colour(row, col) && size(col) > size(b.1)) {
            return Some(b);
        }
        if good(run) {
            return Some(run);
        }
        (col > 0).then(|| self.run(row, col - 1)).filter(|r| r.1 + r.2 == col && good(*r))
    }

    /// A run in a colour of its own that can be a box.
    fn alone(&self, table: &Table, (r, c, n): At) -> bool {
        let own = |x: usize| self.colour(r, x) != self.colour(r, c);
        n <= 72
            && (c == 0 || own(c - 1))
            && (c + n == COLS || own(c + n))
            && !self.letters(table, r)[c..c + n].iter().any(|&p| border(p))
            && !self.window(table, r, c, n)
    }

    /// The box behind the words that end at this column: the next run in this colour, with nothing but fill between, and not far away.
    /// A bar that goes on in lines without words is no box, and words in this colour are none either.
    pub fn box_behind(&self, table: &Table, row: usize, end: usize, lit: u8) -> Option<At> {
        let line = self.letters(table, row);
        let c = (end..COLS.min(end + 40)).find(|&c| self.colour(row, c) == lit)?;
        let run = self.run(row, c);
        let named = |r: usize| line_has_words(&self.letters(table, r)[..c]);
        let bar = |rows: &mut dyn Iterator<Item = usize>| rows.take_while(|r| self.run(*r, c) == (*r, c, run.2)).any(|r| !named(r));
        let fine = run.1 == c && line[end..c].iter().all(|p| matches!(p, ' ' | '.' | ':' | '_')) && self.alone(table, run);
        (fine && !bar(&mut (0..row).rev()) && !bar(&mut (row + 1..self.rows))).then_some(run)
    }

    /// The inside of a window has the same run of colour on the line above or below, and words that go on. Boxes stand alone.
    /// Wide boxes one under the other have a name in front of each of them.
    fn window(&self, table: &Table, r: usize, c: usize, n: usize) -> bool {
        let same = |row: usize| row < self.rows && self.run(row, c) == (row, c, n);
        let named = |row: usize| {
            let line = self.letters(table, row);
            let near = (0..c).rev().find(|x| line[*x] != ' ');
            near.is_some_and(|x| !border(line[x]) && self.colour(row, x) != self.colour(row, c)) && name_in(&line[..c]).is_some()
        };
        if r > 0 && r + 1 < self.rows && (r - 1..=r + 1).all(named) {
            return false;
        }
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

    /// Keys that the screen itself names: `OK<F10>`, `F2-print`, `[F1]=Search`, `ESC-go to main menu`, `Delete <Enter>`.
    /// When a line can be read in two ways, a dangerous word counts for the key in both.
    pub fn keys(&self, table: &Table) -> Vec<Shown> {
        let mut got: Vec<Shown> = Vec::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let mut left_of = 0; // where the words in front of the next key can begin
            let mut own = true; // do they belong to that key, and not to the one before it?
            for KeyName { at, len, key, sure } in key_names(&line) {
                let after: String = line[at + len..].iter().collect();
                let before: String = line[..at].iter().collect();
                let closed = after.trim_start_matches([' ', '>', ')', ']', '}']);
                let mark = closed.starts_with(['-', '=', ':', '─']);
                let left = before.trim_end();
                let framed = left.ends_with(['<', '(', '[', '{']);
                let right = phrase(if mark { closed.trim_start_matches(['-', '=', ':', '─', ' ']) } else { closed });
                let mut words: Vec<(String, bool)> = Vec::new(); // what the key can be called, and whether only a danger counts
                // Word<F10> has its word on the left, with no space before the bracket. All others have it on the right.
                if framed && !mark && before.chars().rev().nth(1).is_some_and(char::is_alphanumeric) {
                    let near = left.trim_end_matches(['<', '(', '[', '{', ' ']);
                    words.push((near.rsplit([' ', '│', '║', '█', '▄']).next().unwrap_or_default().to_owned(), false));
                } else {
                    words.push((right.clone(), !(mark || framed || at == 0 || line[at - 1] == ' ')));
                }
                let (front, gap) = words_in_front(&line[left_of.min(at)..at]);
                if !mark && own {
                    let alone = framed && gap < 2 && !right.chars().any(char::is_alphabetic);
                    words.push((front.clone(), !alone));
                }
                for (word, only_danger) in words {
                    let danger = words::dangerous(&word) || words::dangerous_leaving(&word);
                    if !word.chars().any(char::is_alphabetic) || ((only_danger || !sure) && !danger) {
                        continue;
                    }
                    let one = Shown { at: (row, at), role: words::role(&word), word, key: key.clone() };
                    if !got.iter().any(|s| (&s.word, &s.key) == (&one.word, &one.key)) {
                        got.push(one);
                    }
                }
                // "Delete" is the name of a key too. Bare in front of another key it is a word, so the words go on.
                if mark || framed || !words::dangerous(&line[at..at + len].iter().collect::<String>()) {
                    own = framed && !mark && own && front.chars().any(char::is_alphabetic);
                    left_of = at + len;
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

    /// Reads one question whole and judges it. Every way to answer goes through this. Closed by default.
    ///
    /// Its lines: all lines inside the frame around it, or without a frame the asking line and the two lines that touch it.
    /// Danger: a dangerous word in the frame or on a line that touches the frame, and without a frame anywhere on the screen.
    /// Harmless: a word for saving or adding on the asking line or on a line that belongs to it, and no word that turns the meaning in any line.
    fn read(&self, table: &Table, around: &Around, (row, col): (usize, usize), chosen: Option<(usize, usize)>) -> Asks {
        let window = self.frame_around(table, row, col);
        let (t, l, b, r) = window.unwrap_or((row.saturating_sub(1), 0, (row + 1).min(self.rows - 1), COLS - 1));
        let hidden = self.hidden(table, around);
        let cut = |y: usize, all: bool| -> Vec<char> {
            let line = self.letters(table, y);
            (l..=r).map(|x| if border(line[x]) || (!all && hidden.contains(&(y * COLS + x))) { ' ' } else { line[x] }).collect()
        };
        let flat = |v: &[char]| v.iter().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
        let lines: Vec<(usize, Vec<char>)> = (t..=b).map(|y| (y, cut(y, false))).collect();

        let reach = if window.is_some() { t.saturating_sub(1)..=(b + 1).min(self.rows - 1) } else { t..=b };
        let near = reach.clone().any(|y| words::dangerous(&flat(&cut(y, true))));
        let danger = near || (window.is_none() && (0..self.rows).any(|y| words::dangerous(&self.line(table, y))));

        let turned = lines.iter().any(|(y, line)| {
            let legend = key_names(line).iter().any(|k| k.sure);
            pieces(line).into_iter().any(|(start, piece)| {
                let beside = chosen.is_some_and(|(c, _)| *y == row && l + start != c);
                (words::turned(&piece) && !words::only_answers(&piece)) || (words::leaving(&piece) && !legend && !beside)
            })
        });
        // The lines that belong to the asking line. When it holds nothing but answers, the question stands above it, maybe after a gap.
        let bare = |y: usize| cut(y, false);
        let answers_only = pieces(&bare(row)).iter().all(|(_, p)| words::only_answers(p) || p.chars().count() < 2);
        let mut own = vec![row];
        let mut y = row;
        let mut gap = answers_only;
        while y > t {
            y -= 1;
            match (flat(&bare(y)).is_empty(), gap) {
                (true, true) => {}
                (true, false) => break,
                (false, _) => {
                    own.push(y);
                    gap = false;
                }
            }
        }
        own.extend((row < b && !flat(&bare(row + 1)).is_empty()).then_some(row + 1));
        let harmless = own.iter().any(|&y| {
            let line = bare(y);
            pieces(&line).into_iter().any(|(start, piece)| {
                // "1. New record" is a line of a menu. "[Save]" helps only when it is the answer that is taken.
                let other = chosen.is_some_and(|(c, _)| y == row && l + start != c) && !piece.contains(['?', ':']);
                words::harmless(&piece) && !other && keyed(&piece).is_none()
            })
        });
        let asking = flat(&bare(row));
        // Our own value in a box of this line, or a clock, makes no new question.
        let differs = |f: &Frame| (row * COLS..(row + 1) * COLS).any(|i| f.cells[i] != self.cells[i] && !hidden.contains(&i));
        let fresh = around.before.as_ref().is_some_and(|f| f.whole() && f.rows == self.rows && differs(f));
        Asks {
            row,
            more: words::asks_for_more(&asking),
            words: tail(&asking),
            text: lines.iter().map(|(_, v)| flat(v)).filter(|x| !x.is_empty()).collect::<Vec<_>>().join(" / "),
            yes: None,
            no: None,
            chosen: chosen.map(|(c, n)| self.letters(table, row)[c..c + n].iter().collect::<String>().trim().to_owned()),
            judged: if danger {
                Judged::Danger
            } else if harmless && !turned {
                Judged::Harmless
            } else {
                Judged::Unknown
            },
            active: chosen.is_some() || fresh || self.here(table).is_none_or(|b| b.0 == row),
            near,
        }
    }

    /// The question around a place that is not a question by its looks, like a key that is called OK.
    pub fn question_at(&self, table: &Table, around: &Around, at: (usize, usize)) -> Asks {
        self.read(table, around, at, None)
    }

    /// Cells that hold our own values or a clock, with the whole word of the clock.
    pub fn hidden(&self, table: &Table, around: &Around) -> BTreeSet<usize> {
        let mut got: BTreeSet<usize> = around.ours.iter().flat_map(|(r, c, n)| (0..*n).map(move |i| r * COLS + c + i)).collect();
        for &m in around.moving.iter().filter(|&&m| m < self.cells.len()) {
            let line = self.letters(table, m / COLS);
            // A clock has digits and marks. A letter that came into its place is no clock, and it is never hidden.
            let word = |x: &usize| line[*x] != ' ' && !border(line[*x]) && !line[*x].is_alphabetic() && line[*x] != '?';
            let base = m / COLS * COLS;
            if line[m % COLS].is_alphabetic() || line[m % COLS] == '?' {
                continue;
            }
            got.insert(m);
            got.extend((0..m % COLS).rev().take_while(word).chain((m % COLS + 1..COLS).take_while(word)).map(|x| base + x));
        }
        // A time like 04:24:57 is a clock, also when nobody saw it move yet. A question must read the same a minute later.
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let mut start = 0;
            for word in line.split(|c| !c.is_ascii_digit() && *c != ':') {
                let parts: Vec<&[char]> = word.split(|c| *c == ':').collect();
                if matches!(parts.len(), 2 | 3) && parts.iter().all(|p| p.len() == 2) {
                    got.extend((start..start + word.len()).map(|x| row * COLS + x));
                }
                start += word.len() + 1;
            }
        }
        got
    }

    /// All questions on the screen: `(S/N)`, `[Y / N]`, `(K/E)`, a line with a yes and a no on it, and a row of answers with one chosen.
    pub fn questions(&self, table: &Table, around: &Around) -> Vec<Asks> {
        let mut got = Vec::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            for i in 0..COLS {
                if let Some((yes, no)) = two_letters(&line[i..]) {
                    let mut one = self.read(table, around, (row, i), None);
                    // When neither letter is N, this is a language we do not know, whatever the words look like.
                    if one.judged == Judged::Harmless && !matches!(no, 'n' | 'N') {
                        one.judged = Judged::Unknown;
                    }
                    got.push(Asks { yes: Some(yes), no: Some(no), ..one });
                }
            }
            if got.last().is_some_and(|a| a.row == row) {
                continue;
            }
            let all = pieces(&line);
            let first =
                |yes: bool| all.iter().find(|(_, p)| words::only_answers(p) && if yes { words::says_yes(p) } else { words::says_no(p) });
            let split =
                all.iter().find(|(_, p)| words::only_answers(p) && words::says_yes(p) && words::says_no(p) && p.chars().count() > 3);
            if let Some((at, yes, no)) = split
                .map(|(at, p)| (*at, p.as_str(), p.rsplit(|c: char| !c.is_alphanumeric()).find(|w| words::says_no(w)).unwrap_or(p)))
                .or_else(|| first(true).zip(first(false)).map(|(y, n)| (y.0, y.1.as_str(), n.1.as_str())))
            {
                let letter = |w: &str| w.chars().find(|c| c.is_alphabetic());
                got.push(Asks { yes: letter(yes), no: letter(no), ..self.read(table, around, (row, at), None) });
            }
        }
        // Which answer would Enter take? The one under the cursor, or the one in its own colour in a row that was not there before.
        let row = around.before.as_ref().filter(|b| b.whole() && b.rows == self.rows).map(|b| self.answers(table, b)).unwrap_or_default();
        let own = |r: usize, c: usize| around.ours.iter().any(|(y, x, n)| *y == r && (*x..x + n).contains(&c));
        let lit = self
            .lit(table)
            .filter(|(r, c, _)| !own(*r, *c))
            // One letter in a sentence is no Yes: "Inclui Sócio(s) no Cadastro". A whole word like Sim counts anywhere.
            .filter(|(r, c, n)| {
                let text: String = self.letters(table, *r)[*c..c + n].iter().collect();
                let word = |w: &str| w.chars().count() > 1 && words::says_yes(w);
                words::says_yes(&text) && (words::only_answers(&text) || text.split(|c: char| !c.is_alphanumeric()).any(word))
            });
        if let Some((r, c, n)) = row.iter().find(|c| c.here).map(|c| c.at).or(lit) {
            match got.iter_mut().find(|a| a.row == r) {
                // Yes and No in a row: it is judged already, and now we know what Enter takes.
                Some(a) => a.chosen = Some(self.letters(table, r)[c..c + n].iter().collect::<String>().trim().to_owned()),
                None => got.push(self.read(table, around, (r, c), Some((c, n)))),
            }
        }
        got
    }

    /// The question that waits for a key: on the line of the cursor first, then a dangerous one, then any.
    /// `(S/N)` beside a box is only a hint while the cursor stands in a box of another line and the line was there before.
    pub fn asks(&self, table: &Table, around: &Around) -> Option<Asks> {
        self.questions(table, around)
            .into_iter()
            .filter(|a| a.active || a.near)
            .min_by_key(|a| (!a.active, a.row != self.cursor.0, a.judged != Judged::Danger))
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
                // "Choose one:" is what the row asks, and no answer.
                let head = line[i..].iter().find(|c| **c != ' ') == Some(&':');
                if line[start..i] != was[start..i] && line[start].is_alphabetic() && !head {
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
            // A program can leave the cursor anywhere, so one word in its own colour counts before the cursor.
            let current = odd.filter(|_| colours.len() > 2).or_else(|| words.iter().position(on));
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
        self.lit(table).map(|(r, c, n)| self.letters(table, r)[c..c + n].iter().collect::<String>().trim().to_owned())
    }

    /// Where the highlight is, without the spaces around its words.
    fn lit(&self, table: &Table) -> Option<At> {
        let (row, col) = self.cursor;
        if row >= self.rows || col >= COLS {
            return None;
        }
        let (r, c, n) = self.run(row, col);
        let inside = |row: usize| row < self.rows && self.run(row, c) == (row, c, n);
        if (r > 0 && inside(r - 1)) && inside(r + 1) {
            return None; // the plain inside of a window
        }
        let line = self.letters(table, r);
        let from = (c..c + n).find(|&x| line[x] != ' ' && !border(line[x]))?;
        let to = (c..c + n).rev().find(|&x| line[x] != ' ' && !border(line[x]))?;
        line[from..=to].iter().any(|c| c.is_alphabetic()).then_some((r, from, to + 1 - from))
    }

    /// Where the pieces of a line end that have a key in front of their words, like `2. Delete`.
    pub fn keyed_words(&self, table: &Table, row: usize) -> Vec<usize> {
        parts(&self.letters(table, row))
            .iter()
            .filter(|(_, p)| keyed(p).is_some() && p.chars().filter(|c| c.is_alphabetic()).count() >= 3)
            .map(|(start, p)| start + p.chars().count())
            .collect()
    }

    /// Where the pieces of a line end that hold words.
    pub fn word_ends(&self, table: &Table, row: usize) -> Vec<usize> {
        let words = parts(&self.letters(table, row)).into_iter().filter(|p| p.1.chars().any(char::is_alphabetic));
        words.map(|(start, p)| start + p.chars().count()).collect()
    }

    /// The words right in front of a place, in whatever colour they are.
    pub fn words_before(&self, table: &Table, (r, c, _): At) -> String {
        parts(&self.letters(table, r)[..c]).pop().map(|p| p.1).unwrap_or_default()
    }

    /// Menu lines that name a danger and the key in front of them: `7. Close Register`, `E - Exclui`, `[D]elete`.
    /// A line without a key of its own belongs to the key of the line above it.
    pub fn danger_letters(&self, table: &Table) -> Vec<(char, String)> {
        self.danger_lines(table).into_iter().map(|d| (d.letter, d.words)).collect()
    }

    /// The same with the place of the words, for the first letter of a text.
    pub fn danger_lines(&self, table: &Table) -> Vec<DangerLine> {
        let mut got = Vec::new();
        let mut above: Vec<(usize, usize, char)> = Vec::new(); // where a menu line with a key stands, and its key
        for row in 0..self.rows {
            let mut now = Vec::new();
            for (start, part) in parts(&self.letters(table, row)) {
                let end = start + part.chars().count();
                let bare = part.trim_start_matches(['[', '(', '<', ' ']);
                let first = bare.chars().next().filter(|c| c.is_alphanumeric());
                let keyed = keyed(&part);
                let owner = above.iter().find(|(a, b, _)| *a < end && start < *b).map(|o| o.2);
                if words::dangerous(&part) {
                    let text: String = bare.chars().take(24).collect();
                    let line =
                        |letter: char, own: bool| DangerLine { letter, words: text.clone(), at: (row, start, end - start), keyed: own };
                    got.extend(first.map(|c| line(c, keyed.is_some())));
                    got.extend(owner.filter(|_| keyed.is_none()).map(|c| line(c, true)));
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

/// The key in front of a menu line: `7. Close`, `E - Exclui`, `[D]elete`.
fn keyed(part: &str) -> Option<char> {
    let bare = part.trim_start_matches(['[', '(', '<', ' ']);
    let first = bare.chars().next().filter(|c| c.is_alphanumeric())?;
    let mut after = bare.chars().skip(1).skip_while(|c| *c == ' ');
    let mark = after.next().is_some_and(|c| matches!(c, '.' | ')' | '-' | '=' | ':' | ']' | '>'));
    mark.then_some(first)
}

/// Like `parts`, with the words between brackets and slashes as pieces of their own, so "[Yes] [No]" is two.
fn pieces(line: &[char]) -> Vec<(usize, String)> {
    let split = |c: char| matches!(c, '[' | ']' | '(' | ')' | '<' | '>' | '/');
    let bare: Vec<char> = line.iter().map(|&c| if split(c) { ' ' } else { c }).collect();
    let mut got = Vec::new();
    for (start, part) in parts(&bare) {
        // "Yes No" with one space is still two answers.
        if words::only_answers(&part) && !part.contains('=') {
            let mut at = start;
            for w in part.split(' ') {
                got.push((at, w.to_owned()));
                at += w.chars().count() + 1;
            }
        } else {
            got.push((start, part));
        }
    }
    got
}

fn line_has_words(line: &[char]) -> bool {
    line.iter().any(|p| p.is_alphabetic())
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

/// The words up to a wide gap, a border or the next key. Cut when they are long, but never so that a danger is lost.
fn phrase(text: &str) -> String {
    let end = text.find("  ").unwrap_or(text.len());
    let whole = text[..end].split(|c: char| border(c) || matches!(c, '<' | '[' | '(' | '>')).next().unwrap_or_default().trim();
    let short: String = whole.chars().take(24).collect();
    if words::dangerous(whole) && !words::dangerous(&short) { whole.to_owned() } else { short }
}

/// The words that end in front of a key, back to a wide gap or a border, and how many cells lie between them and the key.
fn words_in_front(line: &[char]) -> (String, usize) {
    let text: String = line.iter().collect();
    let bare = text.trim_end().trim_end_matches(['<', '(', '[', '{']);
    let words = bare.trim_end();
    let gap = bare.chars().count() - words.chars().count();
    let from = words.rfind("  ").map_or(0, |i| i + 2);
    let last = words[from..].rsplit(|c: char| border(c) || matches!(c, '<' | '[' | '(' | '>' | ']' | ')')).next().unwrap_or_default();
    (last.trim().to_owned(), gap)
}

/// Every key that our hands can send, on both sides. A key without a line here is a key whose danger nobody sees.
const NAMES: &[(&str, &str)] = &[
    ("ENTER", "Enter"),
    ("INVIO", "Enter"),
    ("RETURN", "Enter"),
    ("EINGABE", "Enter"),
    ("ESC", "Esc"),
    ("ESCAPE", "Esc"),
    ("PGDN", "PageDown"),
    ("PAGEDOWN", "PageDown"),
    ("PGUP", "PageUp"),
    ("PAGEUP", "PageUp"),
    ("END", "End"),
    ("HOME", "Home"),
    ("INS", "Insert"),
    ("INSERT", "Insert"),
    ("EINFG", "Insert"),
    ("DEL", "Delete"),
    ("DELETE", "Delete"),
    ("CANC", "Delete"),
    ("SUPR", "Delete"),
    ("ENTF", "Delete"),
    ("BACKSPACE", "Backspace"),
    ("BKSP", "Backspace"),
    ("BKSPC", "Backspace"),
    ("CTRLW", "CtrlW"),
    ("CTRLEND", "CtrlEnd"),
    ("CTRLENTER", "CtrlEnter"),
    ("ALTX", "AltX"),
    ("BACKTAB", "BackTab"),
];
/// Two words, or a word and a letter: `Ctrl-End`, `Page Up`. They go before the single words.
const PAIRS: &[(&str, &str, &str)] = &[
    ("CTRL", "W", "CtrlW"),
    ("CTRL", "END", "CtrlEnd"),
    ("CTRL", "ENTER", "CtrlEnter"),
    ("ALT", "X", "AltX"),
    ("SHIFT", "TAB", "BackTab"),
    ("BACK", "TAB", "BackTab"),
    ("BACK", "SPACE", "Backspace"),
    ("PAGE", "UP", "PageUp"),
    ("PAGE", "DOWN", "PageDown"),
    ("PG", "UP", "PageUp"),
    ("PG", "DN", "PageDown"),
];
/// Words that say other things as well, "Down payment". They are keys only in brackets, or right before "=".
/// Without that they count only beside a dangerous word.
const WEAK: &[(&str, &str)] =
    &[("TAB", "Tab"), ("BS", "Backspace"), ("UP", "Up"), ("DOWN", "Down"), ("LEFT", "Left"), ("RIGHT", "Right"), ("INTRO", "Enter")];
const ARROWS: &[(char, &[&str])] =
    &[('↑', &["Up"]), ('↓', &["Down"]), ('→', &["Right"]), ('←', &["Left", "Backspace"]), ('◄', &["Enter", "Left", "Backspace"])];

/// A place where the line names a key.
struct KeyName {
    at: usize,
    len: usize,
    key: String,
    /// False: the word can mean something else here.
    sure: bool,
}

fn key_names(line: &[char]) -> Vec<KeyName> {
    let mut words: Vec<(usize, String)> = Vec::new();
    let mut got = Vec::new();
    let mut i = 0;
    while i < line.len() {
        let start = i;
        while i < line.len() && line[i].is_ascii_alphanumeric() {
            i += 1;
        }
        if i > start {
            words.push((start, line[start..i].iter().collect::<String>().to_ascii_uppercase()));
            continue;
        }
        for key in ARROWS.iter().filter(|(c, _)| *c == line[i]).flat_map(|(_, keys)| *keys) {
            got.push(KeyName { at: i, len: 1, key: (*key).to_owned(), sure: false });
        }
        i += 1;
    }
    let mut n = 0;
    while let Some((at, word)) = words.get(n) {
        let (at, len) = (*at, word.len());
        n += 1;
        let next = words.get(n).filter(|(b, _)| *b == at + len + 1 && matches!(line[at + len], ' ' | '-' | '+'));
        if let Some((b, second)) = next
            && let Some((_, _, key)) = PAIRS.iter().find(|(x, y, _)| x == word && y == second)
        {
            got.push(KeyName { at, len: b + second.len() - at, key: (*key).to_owned(), sure: true });
            n += 1;
            continue;
        }
        let one = |key: &str, sure: bool| KeyName { at, len, key: key.to_owned(), sure };
        if word == "W" && at > 0 && line[at - 1] == '^' {
            got.push(KeyName { at: at - 1, len: 2, key: "CtrlW".to_owned(), sure: true });
        } else if let Some(f) = word.strip_prefix('F').and_then(|f| f.parse::<u8>().ok()).filter(|f| (1..=12).contains(f)) {
            got.push(one(&format!("F{f}"), true));
        } else if let Some((_, key)) = NAMES.iter().find(|(name, _)| name == word) {
            got.push(one(key, true));
        } else if let Some((_, key)) = WEAK.iter().find(|(name, _)| name == word) {
            let framed = at > 0 && matches!(line[at - 1], '<' | '(' | '[' | '{');
            let equals = line[at + len..].iter().find(|c| !matches!(c, ' ' | '>' | ')' | ']' | '}')) == Some(&'=');
            got.push(one(key, framed || equals));
        }
    }
    got.sort_by_key(|k| k.at);
    got
}
