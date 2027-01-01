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
    /// What the screen showed since the last key, in order, with what it shows now.
    pub since: Vec<Frame>,
    /// What a person said, each for the full text of one question.
    pub told: Vec<Told>,
    /// What a person said in this run, before a text on that screen became private. The same screen has another name since then.
    pub said: Vec<Told>,
    /// The last screen before a window can have opened over the form.
    pub under: Option<Under>,
    /// What a person allowed for a whole form.
    pub forms: Vec<super::cover::FormYes>,
    /// What a person typed on the way, and where.
    pub private: super::private::Private,
}

/// A screen of the form, and its boxes that were proven to hold our own text there, each as a whole.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Under {
    pub screen: Frame,
    pub ours: Vec<At>,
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

    /// The keys that the screen names, each with its own word: `F10=Save`, `<F10> Save`, `Save<F10>`. This is the short reading. It only
    /// proposes keys, above all the one for a new record. What protects the person is `every_key`.
    pub fn keys(&self, table: &Table) -> Vec<Shown> {
        let mut got: Vec<Shown> = Vec::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let mut names: Vec<(usize, usize, String)> = Vec::new();
            for (at, len, key) in key_names(&line) {
                // In `DEL-delete`, `F3=End` and `Ins Insert` the second name is the word of the first one, and no key.
                let word = names.last().is_some_and(|(from, n, first)| {
                    let between = &line[from + n..at];
                    let plain = |c: &char| sign(*c) || *c == ' ';
                    let same = *first == key && between.iter().all(|c| plain(c) || matches!(c, '>' | ')' | ']' | '}'));
                    same || between.iter().all(plain) && between.iter().any(|c| sign(*c))
                });
                if !word {
                    names.push((at, len, key));
                }
            }
            // The word of a key ends where the next key begins. A name without a word of its own is no key: `F2=New or delete`.
            let mut end = COLS;
            let mut shown: Vec<(usize, String, String)> = Vec::new();
            for (at, len, key) in names.into_iter().rev() {
                let word: String = beside(&line, at, len, end).chars().take(24).collect();
                if word.contains(char::is_alphabetic) {
                    shown.push((at, word, key));
                    end = at;
                }
            }
            for (at, word, key) in shown.into_iter().rev() {
                let one = Shown { at: (row, at), role: words::role(&word), word, key };
                if !got.iter().any(|s| (&s.word, &s.key) == (&one.word, &one.key)) {
                    got.push(one);
                }
            }
        }
        // A key that takes something away or leaves, here or by its name, is never offered as the key for a new record.
        let away = |s: &Shown| matches!(s.role, Role::Danger | Role::Leave) || matches!(s.key.as_str(), "Delete" | "Backspace" | "Esc");
        let away: Vec<String> = got.iter().filter(|s| away(s)).map(|s| s.key.clone()).collect();
        got.iter_mut().filter(|s| s.role == Role::Add && away.contains(&s.key)).for_each(|s| s.role = Role::Other);
        got
    }

    /// The wide reading, for everything that keeps a key out. Every name of a key counts, also one that is only the word of another key. Its
    /// words go on over the next key, and keys that stand together share all their words: `F10 or Enter: OK`, `F10/Enter=OK`. So one key
    /// can have many words, and too many are better than one too few.
    pub fn every_key(&self, table: &Table) -> Vec<Shown> {
        let mut got: Vec<Shown> = self.keys(table);
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let names = key_names(&line);
            let mut together: Vec<Vec<usize>> = Vec::new();
            let mut word = false; // is the name before this one the word of a key, as in `DEL-delete`?
            for (i, (at, ..)) in names.iter().enumerate() {
                let between = i.checked_sub(1).map(|b| &line[names[b].0 + names[b].1..*at]);
                let joins = between.is_some_and(|b| joins(b) && !(word && b.iter().all(|c| *c == ' ')));
                word = joins && between.is_some_and(|b| b.iter().any(|c| sign(*c)));
                match together.last_mut().filter(|_| joins) {
                    Some(group) => group.push(i),
                    None => together.push(vec![i]),
                }
            }
            // `Delete customer <F10>`: on a line that begins with words and not with a key, they can belong to the key behind them.
            // In `Delete customer <F10>` the first word is the name of a key too, but nothing marks it as one.
            let marked = |n: &&(usize, usize, String)| {
                let next = line[n.0 + n.1..].iter().find(|c| **c != ' ');
                n.2.starts_with('F') || next.is_some_and(|c| sign(*c) || matches!(c, ')' | '>' | ']' | '}'))
            };
            for (at, len, key) in &names {
                let first = line[..*at].iter().rposition(|c| border(*c)).map_or(0, |b| b + 1);
                let before = || names.iter().filter(|n| n.0 < *at && n.0 >= first).filter(marked);
                let from = before().next_back().map_or(first, |n| n.0 + n.1);
                let word = phrases(&line[from..], at - from, *len)[0].clone();
                let begins = line[first..before().next().map_or(*at, |n| n.0)].iter().any(|c| c.is_alphanumeric());
                let closed = matches!(
                    (at.checked_sub(1).map(|b| line[b]), line.get(at + len)),
                    (Some('(' | '<' | '[' | '{'), Some(')' | '>' | ']' | '}'))
                );
                if word.contains(char::is_alphabetic) && (begins || closed) {
                    got.push(Shown { at: (row, *at), role: words::role(&word), word, key: key.clone() });
                }
            }
            for group in together {
                let whole = group.iter().map(|i| beside(&line, names[*i].0, names[*i].1, COLS));
                // Cut off as the short reading cuts it, too: so nothing that was kept out before goes in now.
                let all: BTreeSet<String> = whole.flat_map(|w| [w.chars().take(24).collect(), w]).collect();
                for (i, word) in
                    group.iter().flat_map(|i| all.iter().map(move |w| (*i, w))).filter(|(_, w)| w.contains(char::is_alphabetic))
                {
                    got.push(Shown { at: (row, names[i].0), role: words::role(word), word: word.clone(), key: names[i].2.clone() });
                }
            }
        }
        got
    }

    /// The phrases that this screen can give to one letter: `D-delete`, `[D]elete`, `Delete customer (D)`, `'D' Delete`. Nobody can tell for
    /// sure which side belongs to the letter, so both count, and a phrase counts whole. A letter with nothing but spaces around it can be a
    /// small word, so there it must also begin a word of the phrase: `D Delete customer`.
    pub fn letter_words(&self, table: &Table, letter: char) -> Vec<String> {
        let same = |c: char| words::plain(&c.to_string()) == words::plain(&letter.to_string());
        let mut got = Vec::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let at = |i: Option<usize>| i.and_then(|i| line.get(i)).copied().unwrap_or(' ');
            // `customer's` is one word.
            let word = |near: char, next: char| near.is_alphanumeric() || near == '\'' && next.is_alphanumeric();
            for i in (0..line.len()).filter(|&i| same(line[i])) {
                let (left, right) = (at(i.checked_sub(1)), at(Some(i + 1)));
                if word(left, at(i.checked_sub(2))) || word(right, at(Some(i + 2))) {
                    continue;
                }
                let mut both: Vec<String> = phrases(&line, i, 1).into();
                let near = |c: char| (c != ' ').then_some(c);
                let marked = near(left).or(near(right)).is_some()
                    || [at(i.checked_sub(2)), at(Some(i + 2))].iter().any(|c| *c != ' ' && !c.is_alphanumeric());
                if matches!(right, ')' | ']' | '}' | '>') && at(Some(i + 2)).is_alphanumeric() {
                    both.push(format!("{}{}", line[i], both[1])); // `[D]elete`
                }
                got.extend(
                    both.into_iter().filter(|p| marked || words::words(p).any(|w| w.starts_with(&words::plain(&letter.to_string())))),
                );
            }
        }
        got
    }

    /// Every key that takes something away, by one reading or the other.
    pub fn dangerous_keys(&self, table: &Table) -> Vec<Shown> {
        let mut got: Vec<Shown> = Vec::new();
        for mut one in self.every_key(table).into_iter().filter(|s| s.role == Role::Danger) {
            one.word = one.word.chars().take(24).collect();
            if !got.iter().any(|s| (&s.word, &s.key) == (&one.word, &one.key)) {
                got.push(one);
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
    /// Harmless: a word for saving or adding on the asking line or on a line that belongs to it, and no word that turns the meaning in any line.
    fn read(&self, table: &Table, around: &Around, (row, col): (usize, usize), chosen: Option<(usize, usize)>) -> Asks {
        let window = self.frame_around(table, row, col);
        let (t, l, b, r) = window.unwrap_or((row.saturating_sub(1), 0, (row + 1).min(self.rows - 1), COLS - 1));
        let hidden = self.hidden(table, around);
        let cut = |y: usize| -> Vec<char> {
            let line = self.letters(table, y);
            (l..=r).map(|x| if border(line[x]) || hidden.contains(&(y * COLS + x)) { ' ' } else { line[x] }).collect()
        };
        let flat = |v: &[char]| v.iter().collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
        let lines: Vec<(usize, Vec<char>)> = (t..=b).map(|y| (y, cut(y))).collect();

        let turned = lines.iter().any(|(y, line)| {
            let legend = !key_names(line).is_empty();
            pieces(line).into_iter().any(|(start, piece)| {
                let beside = chosen.is_some_and(|(c, _)| *y == row && l + start != c);
                (words::turned(&piece) && !words::only_answers(&piece)) || (words::leaving(&piece) && !legend && !beside)
            })
        });
        // The lines that belong to the asking line. When it holds nothing but answers, the question stands above it, maybe after a gap.
        let bare = |y: usize| cut(y);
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
                words::harmless(&piece) && !other && !keyed(&piece)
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
            judged: if harmless && !turned { Judged::Harmless } else { Judged::Unknown },
            active: chosen.is_some() || fresh || self.here(table).is_none_or(|b| b.0 == row),
        }
    }

    /// The question around a place that is not a question by its looks, like a key that is called OK.
    pub fn question_at(&self, table: &Table, around: &Around, at: (usize, usize)) -> Asks {
        self.read(table, around, at, None)
    }

    /// Cells that hold our own values or a clock.
    pub fn hidden(&self, table: &Table, around: &Around) -> BTreeSet<usize> {
        let ours = around.ours.iter().flat_map(|(r, c, n)| (0..*n).map(move |i| r * COLS + c + i));
        ours.chain(self.clock(table, around)).collect()
    }

    /// Every time of day, with its row, its first column and the column behind it: `14:05`, `14:05:09`, and `2:05:09pm` with am or pm
    /// right behind it. A number that is no real time is a text like all others. It can still be a closing hour: only a time that was seen
    /// going on is a clock.
    pub fn times(&self, table: &Table) -> Vec<At> {
        let mut got = Vec::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let part = |x: &usize| line[*x].is_ascii_digit() || line[*x] == ':';
            let mut next = 0;
            while let Some(from) = (next..COLS).find(part) {
                let to = (from..COLS).find(|x| !part(x)).unwrap_or(COLS);
                next = to;
                let word: String = line[from..to].iter().collect();
                let parts: Vec<&str> = word.split(':').collect();
                let behind: String = line[to..].iter().take_while(|c| c.is_alphanumeric()).collect::<String>().to_lowercase();
                let half = behind == "am" || behind == "pm";
                let beside = |c: Option<&char>| c.is_some_and(|c| c.is_alphanumeric() || "=.,/-+$%#".contains(*c));
                let hour = match parts[0].parse::<u8>() {
                    Ok(h) if half => parts[0].len() <= 2 && (1..=12).contains(&h),
                    Ok(h) => parts[0].len() == 2 && h < 24,
                    Err(_) => false,
                };
                let rest = matches!(parts.len(), 2 | 3) && parts[1..].iter().all(|p| p.len() == 2 && p.parse::<u8>().is_ok_and(|n| n < 60));
                let end = if half { to + 2 } else { to };
                if hour && rest && !beside(from.checked_sub(1).and_then(|x| line.get(x))) && !beside(line.get(end)) {
                    got.push((row, from, end - from));
                }
            }
        }
        got
    }

    /// Cells of a clock, with its whole word: places that were seen to move, and a time like 04:24:57 that nobody saw move yet. A question
    /// must read the same a minute later. What touches a letter is no clock: the 1 of `F1=Delete` and of `1.Delete` is the name of a key.
    pub fn clock(&self, table: &Table, around: &Around) -> BTreeSet<usize> {
        let times = self.times(table);
        let mut got = BTreeSet::new();
        for row in 0..self.rows {
            let line = self.letters(table, row);
            let part = |x: usize| line[x].is_ascii_digit() || matches!(line[x], ':' | '/' | '.' | '-');
            let mut next = 0;
            while let Some(from) = (next..COLS).find(|x| !matches!(line[*x], ' ')) {
                let digit = |x: Option<&char>| x.is_some_and(char::is_ascii_digit);
                let to = (from + 1..COLS).find(|x| !digit(line.get(from)) || !part(*x)).unwrap_or(COLS);
                next = to;
                let word = &line[from..to];
                let time = times.iter().any(|t| (t.0, t.1) == (row, from));
                let moves = (from..to).any(|x| around.moving.contains(&(row * COLS + x)));
                let named = !time && (from > 0 && line[from - 1].is_alphabetic())
                    || !time && line.get(to).is_some_and(|c| c.is_alphanumeric() || *c == '=');
                let number = word.len() > 1 && digit(word.last()) && !named;
                // A bar that turns, or a sign that blinks. A letter or a question mark is never one.
                let sign = !line[from].is_alphanumeric() && line[from] != '?';
                if if digit(word.first()) { number && (moves || time) } else { sign && moves } {
                    got.extend((from..to).map(|x| row * COLS + x));
                }
            }
            got.extend((0..COLS).map(|x| row * COLS + x).filter(|i| line[i % COLS] == ' ' && around.moving.contains(i)));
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

    /// The question that waits for a key: on the line of the cursor first, then any.
    /// `(S/N)` beside a box is only a hint while the cursor stands in a box of another line and the line was there before.
    pub fn asks(&self, table: &Table, around: &Around) -> Option<Asks> {
        self.questions(table, around).into_iter().filter(|a| a.active).min_by_key(|a| a.row != self.cursor.0)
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

    /// Where the highlight is, without the spaces around its words.
    pub fn lit(&self, table: &Table) -> Option<At> {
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

    /// Where the pieces of a line end that hold words.
    pub fn word_ends(&self, table: &Table, row: usize) -> Vec<usize> {
        let words = parts(&self.letters(table, row)).into_iter().filter(|p| p.1.chars().any(char::is_alphabetic));
        words.map(|(start, p)| start + p.chars().count()).collect()
    }

    /// The words right in front of a place, in whatever colour they are.
    pub fn words_before(&self, table: &Table, (r, c, _): At) -> String {
        parts(&self.letters(table, r)[..c]).pop().map(|p| p.1).unwrap_or_default()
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

/// Does a key stand in front, as on the line of a menu: `7. New`, `E - Edit`?
fn keyed(part: &str) -> bool {
    let bare = part.trim_start_matches(['[', '(', '<', ' ']);
    let mut after = bare.chars().skip(1).skip_while(|c| *c == ' ');
    let mark = after.next().is_some_and(|c| matches!(c, '.' | ')' | '-' | '=' | ':' | ']' | '>'));
    mark && bare.starts_with(char::is_alphanumeric)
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

/// How programs name the keys.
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

/// What can stand between a key and its word.
fn sign(c: char) -> bool {
    matches!(c, '-' | '=' | ':' | '─')
}

/// Do two keys with this between them stand together, as in `F10 or Enter`, `F10/Enter` and `<F10> <Enter>`?
fn joins(between: &[char]) -> bool {
    let text: String = between.iter().collect();
    let all: Vec<String> = words::words(&text).collect();
    all.len() <= 1
        && all.iter().all(|w| matches!(w.as_str(), "or" | "ou" | "o" | "od" | "oder" | "and" | "e" | "y" | "et" | "und" | "u"))
        && between.iter().all(|c| {
            c.is_alphabetic()
                || *c == ' '
                || sign(*c)
                || matches!(c, '/' | ',' | '+' | '&' | '<' | '>' | '(' | ')' | '[' | ']' | '{' | '}' | '\\' | '.' | ';')
        })
}

/// The word of the key that stands here, read from what is left of `end`.
fn beside(line: &[char], at: usize, len: usize, end: usize) -> String {
    let (before, after): (String, String) = (line[..at].iter().collect(), line[at + len..end].iter().collect());
    let closed = after.trim_start_matches([' ', '>', ')', ']', '}']);
    let named = closed.trim_start_matches(['-', '=', ':', '─', ' ']);
    let left = before.trim_end_matches(['<', '(', '[', '{']);
    // Word<F10> has its word on the left, with no space before the bracket. All others have it on the right.
    if named == closed && left != before && left.ends_with(char::is_alphanumeric) {
        left.rsplit(|c: char| c == ' ' || border(c)).next().unwrap_or_default().to_owned()
    } else {
        let whole = named.split("  ").next().unwrap_or_default();
        whole.split(|c: char| border(c) || matches!(c, '<' | '[' | '(' | '>')).next().unwrap_or_default().trim().to_owned()
    }
}

/// What stands in front of this place and behind it, each back to a frame or two spaces. Signs next to the place do not count. When nothing
/// stands close on either side, the next words on the line count, however far they are.
fn phrases(line: &[char], at: usize, len: usize) -> [String; 2] {
    let part = |side: &mut dyn Iterator<Item = char>, far: bool| {
        let mut got = String::new();
        let mut gap = 0;
        for c in side {
            gap = if c == ' ' { gap + 1 } else { 0 };
            if got.is_empty() {
                // Signs and one space can stand between the key and its words.
                if c.is_alphanumeric() {
                    got.push(c);
                } else if (border(c) && !sign(c)) || (gap > 1 && !far) {
                    break;
                }
            } else if border(c) || gap > 1 {
                break;
            } else {
                got.push(c);
            }
        }
        got.trim().to_owned()
    };
    let both =
        |far| [part(&mut line[..at].iter().rev().copied(), far).chars().rev().collect(), part(&mut line[at + len..].iter().copied(), far)];
    let close: [String; 2] = both(false);
    if close.iter().all(String::is_empty) { both(true) } else { close }
}

/// Where the line names a key: the column, the length, and the name that our hands have for it.
fn key_names(line: &[char]) -> Vec<(usize, usize, String)> {
    let mut got = Vec::new();
    let mut i = 0;
    while i < line.len() {
        let start = i;
        while i < line.len() && line[i].is_ascii_alphanumeric() {
            i += 1;
        }
        let word = line[start..i].iter().collect::<String>().to_ascii_uppercase();
        let number = word.strip_prefix('F').and_then(|f| f.parse::<u8>().ok()).filter(|f| (1..=12).contains(f));
        let named = NAMES.iter().find(|(name, _)| *name == word).map(|(_, key)| (*key).to_owned());
        got.extend(number.map(|f| format!("F{f}")).or(named).map(|key| (start, i - start, key)));
        i += usize::from(i == start);
    }
    got
}
