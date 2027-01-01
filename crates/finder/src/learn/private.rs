//! What a person typed on the way can be a password. Nothing that is written down may show it.

use super::words::plain;

/// So many letters in a row are a part of the text, wherever they stand.
const PART: usize = 4;

/// Does this word of a screen show the text or a part of it? It can be cut off at either end, by a box that is too short.
fn shows(word: &[char], text: &[char]) -> bool {
    let cut = word.len() > 1 && (text.starts_with(word) || text.ends_with(word));
    cut || (text.len() > 2 && text.windows(text.len().min(PART)).any(|part| word.windows(part.len()).any(|w| w == part)))
}

/// The line with a star for each letter that has to go: always whole words, so that what is left does not show where the text began.
pub fn line(line: &str, texts: &[String]) -> String {
    let low = |c: &char| plain(&c.to_string()).chars().next().unwrap_or(*c);
    let bare = |w: &[char]| w.iter().copied().filter(|c| c.is_alphanumeric()).collect::<Vec<_>>();
    let texts: Vec<Vec<char>> = texts.iter().flat_map(|t| t.split_whitespace()).map(|t| t.chars().map(|c| low(&c)).collect()).collect();
    let mut got = String::new();
    for word in line.split_inclusive(char::is_whitespace) {
        let w: Vec<char> = word.trim_end().chars().map(|c| low(&c)).collect();
        let hit = |t: &Vec<char>| {
            shows(&w, t) || shows(&bare(&w), &bare(t)) || w.split(|c| !c.is_alphanumeric()).any(|part| shows(part, &bare(t)))
        };
        let hide = texts.iter().any(hit);
        got.extend(word.chars().map(|c| if hide && !c.is_whitespace() { '*' } else { c }));
    }
    got
}
