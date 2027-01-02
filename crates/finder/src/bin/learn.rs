//! Answers the questions of `learn/`, one line of JSON at a time. All decisions are in the library. This only opens files.

use contract::Table;
use finder::learn::ask::{self, Folders, letters, out, whole};
use finder::learn::{cue, evidence, look, place, private};
use serde::Deserialize;
use serde_json::{Value, json};
use std::borrow::Cow;
use std::collections::BTreeMap;
use std::io::{BufRead, Write};
use std::path::Path;

#[derive(Deserialize)]
#[serde(untagged)]
enum Ask {
    Ours(Box<Ours>),
    Both(Box<ask::Ask>),
}

/// The questions that only `learn/` asks.
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Ours {
    Look {
        frame: look::Frame,
        table: String,
        #[serde(default)]
        around: Box<look::Around>,
    },
    /// The same lines without what a person typed on the way.
    Hide {
        lines: Vec<String>,
        texts: Vec<String>,
    },
    Landed {
        before: String,
        after: String,
        table: String,
        file: Option<String>,
        typed: BTreeMap<String, String>,
    },
    /// Values the shop used before, to be typed and never written down.
    Borrow {
        folder: String,
        table: String,
        label: String,
        slots: usize,
    },
    NextNumber {
        folder: String,
        table: String,
        value: String,
    },
    Words {
        moment: cue::Moment,
        table: String,
    },
    Line {
        form: look::Frame,
        on: Vec<look::Frame>,
        cue: String,
        holes: Vec<(u8, u8, u8)>,
        table: String,
    },
}

fn files(folder: &Path) -> Result<evidence::Files, Box<dyn std::error::Error>> {
    let mut got = evidence::Files::new();
    let mut todo = vec![folder.to_path_buf()];
    while let Some(dir) = todo.pop() {
        for entry in std::fs::read_dir(&dir)? {
            let path = entry?.path();
            let kind = std::fs::symlink_metadata(&path)?;
            if kind.is_dir() {
                todo.push(path);
            } else if kind.is_file() && kind.len() <= 64 << 20 && got.len() < 2000 {
                let name = path.strip_prefix(folder)?.to_string_lossy().to_uppercase();
                if got.insert(name.clone(), std::fs::read(&path)?).is_some() {
                    return Err(format!("two files are called {name}").into());
                }
            } else {
                return Err("not a normal file, or too much of it".into());
            }
        }
    }
    if let Some(given) = std::env::var_os("LEARN_LAYOUTS") {
        got.insert(evidence::LAYOUTS.into(), std::fs::read(given)?);
    }
    Ok(got)
}

/// Real folders, read again for each question.
struct Disk;

impl Folders for Disk {
    fn files(&self, folder: &str) -> Result<Cow<'_, evidence::Files>, String> {
        files(Path::new(folder)).map(Cow::Owned).map_err(|e| e.to_string())
    }
    fn tables(&self, folder: &str, letters: &str) -> Result<Cow<'_, [Table]>, String> {
        Ok(Cow::Owned(evidence::tables(&*self.files(folder)?, letters)))
    }
}

fn answer(ask: Ask) -> Result<Value, String> {
    let ask = match ask {
        Ask::Both(ask) => return ask.answer(&Disk),
        Ask::Ours(ask) => *ask,
    };
    Ok(match ask {
        Ours::Look { frame, table, around } => {
            whole(&frame)?;
            let t = letters(&table)?;
            let here = frame.here(&t);
            json!({
                "lines": (0..frame.rows).map(|r| frame.line(&t, r)).collect::<Vec<_>>(),
                "here": here,
                "label": here.and_then(|b| frame.label(&t, b)),
                "keys": frame.keys(&t),
                "danger": frame.dangerous_keys(&t),
                "asks": frame.asks(&t, &around),
                "field": here.is_some_and(|at| place::without_answers(&frame, &t, &around, at).is_some()),
                "window": around.before.as_ref().is_some_and(|b| b.whole() && frame.window_since(&t, b)),
                "answers": around.before.filter(|b| b.whole() && b.rows == frame.rows).map(|b| frame.answers(&t, &b)).unwrap_or_default(),
            })
        }
        Ours::Landed { before, after, table, file, typed } => {
            out(evidence::landed(&Disk.tables(&before, &table)?, &Disk.tables(&after, &table)?, file.as_deref(), &typed))?
        }
        Ours::Borrow { folder, table, label, slots } => json!(evidence::borrow(&Disk.tables(&folder, &table)?, &label, slots)),
        Ours::Hide { lines, texts } => json!(lines.iter().map(|l| private::line(l, &texts)).collect::<Vec<_>>()),
        Ours::NextNumber { folder, table, value } => json!(evidence::next_number(&Disk.tables(&folder, &table)?, &value)),
        Ours::Words { moment, table } => {
            moment.on.iter().chain(&moment.before).chain(&moment.gone).try_for_each(whole)?;
            out(cue::words(&moment, &letters(&table)?))?
        }
        Ours::Line { form, on, cue, holes, table } => {
            on.iter().chain([&form]).try_for_each(whole)?;
            json!(cue::line(&form, &on, &cue, &holes, &letters(&table)?))
        }
    })
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        // The number of the question goes back with its answer, so that an answer can never be taken for another one.
        let mut ask = serde_json::from_str::<Value>(&line?)?;
        let id = ask.as_object_mut().and_then(|a| a.remove("id")).ok_or("a question without its number")?;
        let got = serde_json::from_value::<Ask>(ask).map_err(|_| "a question of the wrong shape".to_owned()).and_then(answer);
        let got = got.unwrap_or_else(|e| json!({ "error": e }));
        writeln!(out, "{}", json!({ "id": id, "got": got }))?;
        out.flush()?;
    }
    Ok(())
}
