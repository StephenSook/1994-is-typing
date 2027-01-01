//! One question in, one answer out. Most questions are those of `finder::learn::ask`. Here stand the ones that only the page asks: in `learn/`
//! their rules are Python.
use crate::folders::Kept;
use crate::walk;
use finder::learn::ask::{self, letters, out, whole};
use finder::learn::{evidence, invent, look};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

#[derive(Default)]
pub struct Rules(Kept);

#[derive(Deserialize)]
#[serde(untagged)]
enum Ask {
    Ours(Box<Ours>),
    Both(Box<ask::Ask>),
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Ours {
    /// Everything about one screen: the box under the cursor, its label, what it holds, a question with the letter that may answer it.
    /// `last` is the screen before the last key. With it, `what` says what stands there now.
    Look {
        frame: look::Frame,
        table: String,
        #[serde(default)]
        around: Box<look::Around>,
        #[serde(default)]
        last: Option<look::Frame>,
    },
    Content {
        frame: look::Frame,
        table: String,
        at: look::At,
    },
    Guess {
        content: String,
        label: String,
    },
    Ideas {
        folder: String,
        guess: walk::Guess,
        held: String,
        seed: u32,
    },
    Same {
        kind: invent::Kind,
        typed: String,
        shown: String,
    },
    Gone {
        form: look::Frame,
        frame: look::Frame,
        idle: Vec<usize>,
        seen: Vec<look::At>,
    },
    Ends {
        seen: Vec<look::At>,
        at: look::At,
    },
    /// New words on the screen, that a map can wait for.
    NewWords {
        folder: String,
        table: String,
        frame: look::Frame,
        #[serde(default)]
        before: Option<look::Frame>,
        typed: Vec<String>,
    },
    AskedWords {
        table: String,
        frame: look::Frame,
        row: usize,
        typed: Vec<String>,
    },
    /// The new row that the typed values are in. `file`: once it is known, the table of the record.
    Record {
        before: String,
        after: String,
        #[serde(default)]
        file: Option<String>,
        typed: BTreeMap<String, String>,
    },
    /// Which columns of the new row in this table hold these values.
    Held {
        before: String,
        after: String,
        file: String,
        typed: BTreeMap<String, String>,
    },
    Prove {
        boxes: Vec<walk::Evidence>,
    },
    Proven {
        typed: String,
        stored: String,
        shown: String,
    },
    Required {
        empty: bool,
        stopped: bool,
        kind: String,
    },
    /// Where a record and its columns stand in the file, and the bytes that differ from the same record of another copy.
    Bytes {
        folder: String,
        file: String,
        row: u32,
        #[serde(default)]
        other: Option<String>,
    },
    /// The bytes of a text in the old letters. None when one of them is not in the table.
    Encode {
        table: String,
        text: String,
    },
    /// Every letter of the table that can be tried in a box: letters and digits first, because on some keyboards a mark swallows the letter
    /// after it.
    Letters {
        table: String,
    },
    /// One hash for the same value, wherever its keys stand.
    Digest {
        of: Value,
    },
}

/// What stands on the screen after a key: a question, a row of answers, a window, a box, or nothing we know.
fn what(f: &look::Frame, t: &text::Table, around: &look::Around, last: &look::Frame) -> &'static str {
    if f.asks(t, around).is_some_and(|a| a.active && a.yes.is_some()) {
        return "question";
    }
    if around.before.as_ref().is_some_and(|b| b.whole() && b.rows == f.rows && !f.answers(t, b).is_empty()) {
        return "answers";
    }
    if last.whole() && f.window_since(t, last) {
        return "window";
    }
    if f.here(t).is_some() {
        return "box";
    }
    let (cells, lines) = walk::moved(f, last, &around.moving);
    if cells >= 60 && lines >= 3 { "window" } else { "other" }
}

impl Rules {
    pub fn keep(&mut self, folder: &str, list: &str, bytes: &[u8]) -> Result<(), String> {
        let (letters, list): (String, Vec<(String, usize)>) = serde_json::from_str(list).map_err(|e| e.to_string())?;
        self.0.keep(folder, &letters, list, bytes)
    }

    pub fn forget(&mut self, folder: &str) {
        self.0.forget(folder);
    }

    pub fn ask(&self, question: &str) -> Result<String, String> {
        let ask = serde_json::from_str(question).map_err(|_| "a question of the wrong shape".to_owned())?;
        self.answer(ask).map(|v| v.to_string())
    }

    fn answer(&self, ask: Ask) -> Result<Value, String> {
        let ask = match ask {
            Ask::Both(ask) => return ask.answer(&self.0),
            Ask::Ours(ask) => *ask,
        };
        Ok(match ask {
            Ours::Look { frame, table, around, last } => {
                whole(&frame)?;
                let t = letters(&table)?;
                let here = frame.here(&t);
                let asks = frame.asks(&t, &around);
                json!({
                    "lines": (0..frame.rows).map(|r| frame.line(&t, r)).collect::<Vec<_>>(),
                    "here": here,
                    "label": here.and_then(|b| frame.label(&t, b)),
                    "content": here.map(|b| walk::content(&frame, &t, b)),
                    "keys": frame.keys(&t),
                    "danger": frame.dangerous_keys(&t),
                    "letter": asks.as_ref().and_then(|a| walk::letter(a, &around)),
                    "what": last.map(|l| what(&frame, &t, &around, &l)),
                    "asks": asks,
                })
            }
            Ours::Content { frame, table, at } => {
                whole(&frame)?;
                json!(walk::content(&frame, &letters(&table)?, at))
            }
            Ours::Guess { content, label } => out(walk::guess(&content, &label))?,
            Ours::Ideas { folder, guess, held, seed } => out(walk::ideas(&self.0.get(&folder)?.tables, &guess, &held, seed))?,
            Ours::Same { kind, typed, shown } => json!(walk::same(kind, &typed, &shown)),
            Ours::Gone { form, frame, idle, seen } => json!(walk::gone(&form, &frame, &idle, &seen)),
            Ours::Ends { seen, at } => json!(walk::ends(&seen, at)),
            Ours::NewWords { folder, table, frame, before, typed } => {
                whole(&frame)?;
                json!(walk::new_words(
                    &frame,
                    before.as_ref().filter(|b| b.whole()),
                    &letters(&table)?,
                    &typed,
                    &self.0.get(&folder)?.tables
                ))
            }
            Ours::AskedWords { table, frame, row, typed } => {
                whole(&frame)?;
                json!(walk::asked_words(&frame, &letters(&table)?, row.min(frame.rows - 1), &typed))
            }
            Ours::Record { before, after, file, typed } => {
                let rows = evidence::landed(&self.0.get(&before)?.tables, &self.0.get(&after)?.tables, file.as_deref(), &typed);
                out(walk::record(rows, typed.len()))?
            }
            Ours::Held { before, after, file, typed } => {
                let rows = evidence::landed(&self.0.get(&before)?.tables, &self.0.get(&after)?.tables, Some(&file), &typed);
                json!(rows.into_iter().find(|l| l.file == file).map(|l| l.found).unwrap_or_default())
            }
            Ours::Prove { boxes } => out(walk::prove(&boxes))?,
            Ours::Proven { typed, stored, shown } => json!(walk::proven(&typed, &stored, &shown)),
            Ours::Required { empty, stopped, kind } => json!(walk::required(empty, stopped, &kind)),
            Ours::Bytes { folder, file, row, other } => {
                let (mine, t) = (self.0.get(&folder)?, self.0.table(&folder, &file)?);
                let (record, columns) = walk::places(&mine.files, t, row).ok_or("the record has no place in the file")?;
                let get = |f: &str| Ok::<_, String>(self.0.get(f)?.files.get(&file).map_or(&[][..], Vec::as_slice));
                let bytes = get(&folder)?;
                let differ = other.map(|o| Ok::<_, String>(walk::differ(get(&o)?, bytes, record.at, record.len))).transpose()?;
                json!({ "record": record, "columns": columns, "bytes": bytes.get(record.at..record.at + record.len), "differ": differ })
            }
            Ours::Encode { table, text } => {
                let t = letters(&table)?;
                json!(text.chars().map(|c| t.byte(c)).collect::<Option<Vec<u8>>>())
            }
            Ours::Letters { table } => json!(walk::letters(&letters(&table)?)),
            Ours::Digest { of } => json!(text::raw_hex(&Sha256::digest(of.to_string().as_bytes()))),
        })
    }
}
