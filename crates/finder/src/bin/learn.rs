//! Answers the questions of `learn/`, one line of JSON at a time. All decisions are in the library. This only opens files.

use contract::{BookSource, BookTable, FormMap, Reader, Vals};
use finder::learn::private::Private;
use finder::learn::{cover, cue, danger, evidence, gate, invent, look, map, names, place, proof, question, saved};
use finder::table;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", rename_all_fields = "camelCase", deny_unknown_fields)]
enum Ask {
    Look {
        frame: look::Frame,
        table: String,
        #[serde(default)]
        around: look::Around,
    },
    May {
        frame: look::Frame,
        table: String,
        press: danger::Press,
        #[serde(default)]
        around: look::Around,
        /// What was seen of the form so far. Without it no typed letter goes in.
        #[serde(default)]
        form: Box<place::Form>,
        #[serde(default)]
        text: Option<Box<place::Text>>,
    },
    /// What did a key under the yes for a form do besides its work in the box?
    Effect {
        before: look::Frame,
        frame: look::Frame,
        table: String,
        around: look::Around,
        at: look::At,
    },
    /// Does this place show exactly what was typed, and nothing that the program put there?
    Shows {
        before: look::Frame,
        frame: look::Frame,
        table: String,
        at: look::At,
        typed: String,
    },
    /// The same lines without what a person typed on the way.
    Hide {
        lines: Vec<String>,
        texts: Vec<String>,
    },
    Value {
        want: invent::Want,
        seed: u32,
        way: u32,
    },
    Bad {
        want: invent::Want,
    },
    LetterTable {
        folder: PathBuf,
        help: Vec<PathBuf>,
        screens: Vec<String>,
    },
    Landed {
        before: PathBuf,
        after: PathBuf,
        table: String,
        file: Option<String>,
        typed: BTreeMap<String, String>,
    },
    Causes {
        table: String,
        file: String,
        row: u32,
        one: PathBuf,
        two: PathBuf,
        changed: Vec<(String, PathBuf, u32)>,
    },
    /// Kinds and sizes of the columns, the possible keys, and values that stand in every row. Never a value.
    Columns {
        folder: PathBuf,
        table: String,
        file: String,
        row: u32,
        typed: Vec<String>,
    },
    /// Values the shop used before, to be typed and never written down.
    Borrow {
        folder: PathBuf,
        table: String,
        label: String,
        slots: usize,
    },
    Old {
        folder: PathBuf,
        table: String,
        texts: Vec<String>,
    },
    Mine {
        before: PathBuf,
        after: PathBuf,
        table: String,
        file: String,
        row: u32,
    },
    Taken {
        folder: PathBuf,
        table: String,
        value: String,
    },
    NextNumber {
        folder: PathBuf,
        table: String,
        value: String,
    },
    Names {
        boxes: Vec<(Option<String>, (u8, u8, u8))>,
        fixes: Vec<names::Fix>,
    },
    Print {
        frame: look::Frame,
        table: String,
        holes: Vec<(u8, u8, u8)>,
    },
    Title {
        frame: look::Frame,
        table: String,
        first: (u8, u8, u8),
        covered: Vec<(u8, u8, u8)>,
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
    Ready {
        map: Box<FormMap>,
    },
    Build {
        seen: Box<map::Seen>,
        before: PathBuf,
        afters: Vec<PathBuf>,
    },
    ReadBox {
        frame: look::Frame,
        table: String,
        rule: Box<contract::BoxRule>,
    },
    /// The one proof about a record. It gets raw things, and no conclusions.
    Proof {
        map: Box<FormMap>,
        before: PathBuf,
        after: PathBuf,
        asked: Vals,
        run: proof::Run,
        again: Option<(proof::Run, look::Frame)>,
        bad: Option<String>,
    },
    Understood {
        folder: PathBuf,
        table: String,
        file: String,
        known: BTreeSet<String>,
    },
    Question {
        open: Vec<question::Open>,
    },
    Publish {
        tries: Vec<gate::Try>,
        earlier: Vec<Vals>,
    },
}

type Failed = Box<dyn std::error::Error>;

fn files(folder: &Path) -> Result<evidence::Files, Failed> {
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

fn letters(name: &str) -> Result<text::Table, Failed> {
    text::Table::by_name(name).ok_or_else(|| format!("no letter table {name}").into())
}

fn whole(f: &look::Frame) -> Result<(), Failed> {
    if f.whole() { Ok(()) } else { Err("the screen is not whole".into()) }
}

fn one_table(folder: &Path, table: &str, file: &str) -> Result<contract::Table, Failed> {
    evidence::tables(&files(folder)?, table).into_iter().find(|t| t.file == file).ok_or_else(|| "the table cannot be read".into())
}

fn answer(ask: Ask) -> Result<Value, Failed> {
    Ok(match ask {
        Ask::Look { frame, table, around } => {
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
        Ask::May { frame, table, press, around, form, text } => {
            whole(&frame)?;
            let t = letters(&table)?;
            let refused = place::may(&frame, &t, &press, &around, &form, text.as_deref()).err();
            // The yes for a whole form that lets this key in. What the key does decides whether that yes goes on.
            let under =
                cover::cover(&frame, &t, &press, &around, &form, text.as_deref()).filter(|c| c.said && !c.alone && refused.is_none());
            json!({ "refused": refused, "under": under.map(|c| (c.screen, c.kind)) })
        }
        Ask::Effect { before, frame, table, around, at } => {
            whole(&before)?;
            whole(&frame)?;
            json!({ "did": cover::effect(&before, &frame, &letters(&table)?, &around, at) })
        }
        Ask::Shows { before, frame, table, at, typed } => {
            whole(&before)?;
            whole(&frame)?;
            if at.0 >= frame.rows.min(before.rows) || at.1 + at.2 > contract::Rows::COLS {
                return Err("this place is not on the screen".into());
            }
            json!({ "shows": place::shows(&before, &frame, &letters(&table)?, at, &typed) })
        }
        Ask::Value { want, seed, way } => json!({ "value": invent::value(&want, seed, way) }),
        Ask::Bad { want } => json!({ "bad": invent::bad(&want) }),
        Ask::LetterTable { folder, help, screens } => {
            let all = files(&folder)?;
            let tables = evidence::tables(&all, "cp437")
                .into_iter()
                .filter_map(|t| {
                    Some(BookTable { file: t.file, reader: Reader::Dbf, key_column: t.columns.first()?.name.clone(), layout: None })
                })
                .collect();
            let help = help.iter().map(std::fs::read).collect::<Result<Vec<_>, _>>()?;
            let help: Vec<&[u8]> = help.iter().map(Vec::as_slice).collect();
            let screens: Vec<Vec<u8>> = screens
                .iter()
                .map(|s| (0..s.len() / 2).filter_map(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).ok()).collect())
                .collect();
            let screens: Vec<&[u8]> = screens.iter().map(Vec::as_slice).collect();
            let book = BookSource { files: all, tables, storage_table: String::new() };
            match table::find(table::Samples { book: Some(book), help: &help, screens: &screens, ..Default::default() }, table::PORTUGUESE)
            {
                table::Answer::Proven { table, .. } => json!({ "proven": table.name() }),
                table::Answer::Ask { question, .. } => {
                    json!({ "ask": question.choices.iter().map(|c| c.table.name()).collect::<Vec<_>>() })
                }
                table::Answer::Unknown => json!({ "unknown": true }),
            }
        }
        Ask::Landed { before, after, table, file, typed } => {
            let (a, b) = (files(&before)?, files(&after)?);
            json!({
                "landed": evidence::landed(&evidence::tables(&a, &table), &evidence::tables(&b, &table), file.as_deref(), &typed),
                "changed": evidence::changed_files(&a, &b),
            })
        }
        Ask::Causes { table, file, row, one, two, changed } => {
            let get = |dir: &Path, n: u32| -> Result<contract::Row, Failed> {
                one_table(dir, &table, &file)?
                    .rows
                    .into_iter()
                    .find(|r| r.number == n && !r.deleted)
                    .ok_or_else(|| "the row is missing".into())
            };
            let changed = changed.into_iter().map(|(b, d, n)| Ok((b, get(&d, n)?))).collect::<Result<Vec<_>, Failed>>()?;
            serde_json::to_value(evidence::causes(&get(&one, row)?, &get(&two, row)?, &changed))?
        }
        Ask::Columns { folder, table, file, row, typed } => {
            let t = one_table(&folder, &table, &file)?;
            json!({ "columns": t.columns, "key": evidence::key_column(&t, row, &typed), "rows": t.rows.len(), "live": t.live().count() })
        }
        Ask::Borrow { folder, table, label, slots } => {
            json!({ "values": evidence::borrow(&evidence::tables(&files(&folder)?, &table), &label, slots) })
        }
        Ask::Hide { lines, texts } => {
            let private = Private { texts, ..Private::default() };
            json!({ "lines": lines.iter().map(|l| private.line(l)).collect::<Vec<_>>() })
        }
        Ask::Old { folder, table, texts } => json!({ "old": evidence::old_values(&evidence::tables(&files(&folder)?, &table), &texts) }),
        Ask::Mine { before, after, table, file, row } => {
            let old = evidence::tables(&files(&before)?, &table);
            let new = evidence::tables(&files(&after)?, &table);
            json!({ "values": evidence::mine(&old, &new, &file, row).ok_or("this row is not ours")? })
        }
        Ask::Taken { folder, table, value } => json!({ "taken": evidence::taken(&evidence::tables(&files(&folder)?, &table), &value) }),
        Ask::NextNumber { folder, table, value } => {
            json!({ "next": evidence::next_number(&evidence::tables(&files(&folder)?, &table), &value) })
        }
        Ask::Names { boxes, fixes } => serde_json::to_value(names::name(&boxes, &fixes))?,
        Ask::Print { frame, table, holes } => {
            whole(&frame)?;
            json!({ "print": map::screen_print(&frame, &letters(&table)?, &holes) })
        }
        Ask::Title { frame, table, first, covered } => {
            whole(&frame)?;
            json!({ "title": map::title(&frame, &letters(&table)?, first, &covered) })
        }
        Ask::Words { moment, table } => {
            moment.on.iter().chain(&moment.before).chain(&moment.gone).try_for_each(whole)?;
            serde_json::to_value(cue::words(&moment, &letters(&table)?))?
        }
        Ask::Line { form, on, cue, holes, table } => {
            on.iter().chain([&form]).try_for_each(whole)?;
            json!({ "line": cue::line(&form, &on, &cue, &holes, &letters(&table)?) })
        }
        Ask::Ready { map } => json!({ "why": cue::not_ready(&map) }),
        Ask::Build { seen, before, afters } => {
            let afters = afters.iter().map(|d| files(d)).collect::<Result<Vec<_>, _>>()?;
            serde_json::to_value(map::build(*seen, &files(&before)?, &afters)?)?
        }
        Ask::ReadBox { frame, table, rule } => {
            whole(&frame)?;
            json!({ "shown": saved::read_box(&frame, &letters(&table)?, &rule, 0) })
        }
        Ask::Proof { map, before, after, asked, run, again, bad } => {
            let runs = [Some(&run), again.as_ref().map(|a| &a.0)].into_iter().flatten();
            runs.flat_map(|r| r.steps.iter().map(|s| &s.on).chain(&r.last)).chain(again.iter().map(|a| &a.1)).try_for_each(whole)?;
            let (before, after) = (files(&before)?, files(&after)?);
            let again = again.as_ref().map(|(run, form)| (run, form));
            serde_json::to_value(proof::prove(&proof::Raw {
                map: &map,
                before: &before,
                after: &after,
                asked: &asked,
                run: &run,
                again,
                bad: bad.as_deref(),
            }))?
        }
        Ask::Understood { folder, table, file, known } => {
            serde_json::to_value(evidence::understood(&one_table(&folder, &table, &file)?.columns, 1, &known))?
        }
        Ask::Question { open } => json!({ "ask": question::best(&open) }),
        Ask::Publish { tries, earlier } => serde_json::to_value(gate::publish(&tries, &earlier))?,
    })
}

fn main() -> Result<(), Failed> {
    let mut out = std::io::stdout().lock();
    for line in std::io::stdin().lock().lines() {
        // The number of the question goes back with its answer, so that an answer can never be taken for another one.
        let mut ask = serde_json::from_str::<Value>(&line?)?;
        let id = ask.as_object_mut().and_then(|a| a.remove("id")).ok_or("a question without its number")?;
        let got = serde_json::from_value::<Ask>(ask).map_err(|_| Failed::from("a question of the wrong shape")).and_then(answer);
        let got = got.unwrap_or_else(|e| json!({ "error": e.to_string() }));
        writeln!(out, "{}", json!({ "id": id, "got": got }))?;
        out.flush()?;
    }
    Ok(())
}
