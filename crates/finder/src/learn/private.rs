//! What a person typed on the way can be a password. Nothing that is written down may show it: no screen, no reason, no name of a screen.

use super::look::{At, Frame};
use super::words::plain;
use contract::Rows;
use serde::Deserialize;
use text::Table;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Private {
    /// Places that got such a text and still stand on the screen. They are hidden whatever they show.
    pub places: Vec<At>,
    /// The texts. One letter alone is not looked for: the letters that are missing would tell which one it is. Its place is hidden.
    pub texts: Vec<String>,
    /// Made new for each run of the learner, and never written down.
    pub salt: String,
}

/// Stands for each hidden letter.
const HIDDEN: u8 = b'*';
/// So many letters in a row are a part of the text, wherever they stand.
const PART: usize = 4;

/// Does this word of a screen show the text or a part of it? It can be cut off at either end, by a box that is too short.
fn shows(word: &[char], text: &[char]) -> bool {
    let cut = word.len() > 1 && (text.starts_with(word) || text.ends_with(word));
    cut || (text.len() > 2 && text.windows(text.len().min(PART)).any(|part| word.windows(part.len()).any(|w| w == part)))
}

impl Private {
    /// Which letters of a line have to go: always whole words, so that what is left does not show where the text began.
    fn marks(&self, line: &[char]) -> Vec<bool> {
        let low = |c: &char| plain(&c.to_string()).chars().next().unwrap_or(*c);
        let bare = |w: &[char]| w.iter().copied().filter(|c| c.is_alphanumeric()).collect::<Vec<_>>();
        let texts: Vec<Vec<char>> =
            self.texts.iter().flat_map(|t| t.split_whitespace()).map(|t| t.chars().map(|c| low(&c)).collect()).collect();
        let mut got = vec![false; line.len()];
        let mut at = 0;
        for word in line.split(|c| c.is_whitespace()) {
            let w: Vec<char> = word.iter().map(low).collect();
            let hit = |t: &Vec<char>| {
                shows(&w, t) || shows(&bare(&w), &bare(t)) || w.split(|c| !c.is_alphanumeric()).any(|part| shows(part, &bare(t)))
            };
            if texts.iter().any(hit) {
                got[at..at + word.len()].fill(true);
            }
            at += word.len() + 1;
        }
        got
    }

    pub fn line(&self, line: &str) -> String {
        let all: Vec<char> = line.chars().collect();
        all.iter().zip(self.marks(&all)).map(|(c, hide)| if hide { char::from(HIDDEN) } else { *c }).collect()
    }

    /// Can such a text stand on this screen? `but`: the place that our text is going into right now.
    pub fn on(&self, frame: &Frame, table: &Table, but: Option<At>) -> bool {
        let here = |p: &&At| p.0 < frame.rows && p.1 + p.2 <= Rows::COLS;
        let ours = |r: usize, c: usize| but.is_some_and(|b| b.0 == r && (b.1..b.1 + b.2).contains(&c));
        let full = |r: usize, c: usize| !matches!(frame.cells[r * Rows::COLS + c], 0 | 32 | 255) && !ours(r, c);
        self.places.iter().filter(here).any(|(r, c, n)| (*c..c + n).any(|c| full(*r, c)))
            || (0..frame.rows).any(|r| self.marks(&frame.line(table, r).chars().collect::<Vec<_>>()).contains(&true))
    }

    /// The screen without these texts. The cursor behind such a text would tell how long it is, so it goes back to its start.
    pub fn frame(&self, frame: &Frame, table: &Table) -> Frame {
        let mut got = frame.clone();
        for row in 0..frame.rows {
            let mut hide = self.marks(&frame.line(table, row).chars().collect::<Vec<_>>());
            hide.resize(Rows::COLS, false);
            for (_, c, n) in self.places.iter().filter(|p| p.0 == row && p.1 + p.2 <= Rows::COLS) {
                hide[*c..c + n].fill(true);
            }
            for (col, _) in hide.iter().enumerate().filter(|h| *h.1) {
                got.cells[row * Rows::COLS + col] = HIDDEN;
            }
            while got.cursor.0 == row && got.cursor.1 > 0 && hide.get(got.cursor.1 - 1) == Some(&true) {
                got.cursor.1 -= 1;
            }
        }
        got
    }
}
