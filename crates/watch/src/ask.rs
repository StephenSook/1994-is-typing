//! One question in, one answer out. The same questions as `crates/finder/src/bin/learn.rs`, with kept folders in place of real ones.
use crate::folders::Folders;
use crate::walk;
use contract::{BookSource, BookTable, FormMap, Reader, Row, Vals};
use finder::learn::{evidence, gate, invent, keys, look, map, names, place, proof, saved};
use finder::table;
use serde::Deserialize;
use serde_json::{Value, json, to_value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub struct Rules(Folders);

type At = (u8, u8, u8);

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", rename_all_fields = "camelCase", deny_unknown_fields)]
enum Ask {
    /// Everything about one screen: the box under the cursor, its label, what it holds, a question with the letter that may answer it.
    /// `last` is the screen before the last key. With it, `what` says what stands there now.
    Look {
        frame: look::Frame,
        table: String,
        #[serde(default)]
        around: look::Around,
        #[serde(default)]
        last: Option<look::Frame>,
    },
    May {
        frame: look::Frame,
        table: String,
        press: keys::Press,
        #[serde(default)]
        around: look::Around,
        #[serde(default)]
        form: Box<place::Form>,
        #[serde(default)]
        text: Option<Box<place::Text>>,
        /// A person gave this key for the way to the form, or as an answer.
        #[serde(default)]
        given: bool,
    },
    /// Does this place show what was typed since `before`?
    Shows {
        before: look::Frame,
        frame: look::Frame,
        table: String,
        at: look::At,
        typed: String,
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
    Value {
        want: invent::Want,
        seed: u32,
        way: u32,
    },
    LetterTable {
        folder: String,
        screens: Vec<String>,
    },
    /// The new row that the typed values are in.
    Record {
        before: String,
        after: String,
        /// Once it is known, the table of the record.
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
    Causes {
        file: String,
        row: u32,
        one: String,
        two: String,
        changed: Vec<(String, String, u32)>,
    },
    Prove {
        boxes: Vec<walk::Evidence>,
    },
    Columns {
        folder: String,
        file: String,
        row: u32,
        typed: Vec<String>,
    },
    Old {
        folder: String,
        texts: Vec<String>,
    },
    Mine {
        before: String,
        after: String,
        file: String,
        row: u32,
    },
    Taken {
        folder: String,
        value: String,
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
    Names {
        boxes: Vec<(Option<String>, At)>,
        fixes: Vec<names::Fix>,
    },
    Print {
        frame: look::Frame,
        table: String,
        holes: Vec<At>,
    },
    Title {
        frame: look::Frame,
        table: String,
        first: At,
        covered: Vec<At>,
    },
    Build {
        seen: Box<map::Seen>,
        before: String,
        afters: Vec<String>,
    },
    ReadBox {
        frame: look::Frame,
        table: String,
        rule: Box<contract::BoxRule>,
    },
    /// The one proof about a record. It gets raw things, and no conclusions.
    Proof {
        map: Box<FormMap>,
        before: String,
        after: String,
        asked: Vals,
        run: proof::Run,
        again: Option<(proof::Run, look::Frame)>,
        /// A second record of our own: the folders before and after it, its values, and the run after a new start.
        #[serde(default)]
        other: Option<(String, String, Vals, proof::Run)>,
    },
    Understood {
        folder: String,
        file: String,
        known: BTreeSet<String>,
    },
    /// What changed in a copy that only looks, and is not what an empty visit leaves.
    Strayed {
        first: gate::Hashes,
        now: gate::Hashes,
        visits: Vec<gate::Hashes>,
    },
    Publish {
        tries: Vec<gate::Try>,
        earlier: Vec<Vals>,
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

fn letters(name: &str) -> Result<text::Table, String> {
    text::Table::by_name(name).ok_or_else(|| format!("no letter table {name}"))
}

fn whole(f: &look::Frame) -> Result<(), String> {
    if f.whole() { Ok(()) } else { Err("the screen is not whole".into()) }
}

fn out(v: impl serde::Serialize) -> Result<Value, String> {
    to_value(v).map_err(|e| e.to_string())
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
        let ask = serde_json::from_str(question).map_err(|e| format!("a question of the wrong shape: {e}"))?;
        self.answer(ask).map(|v| v.to_string())
    }

    fn row(&self, folder: &str, file: &str, n: u32) -> Result<Row, String> {
        self.0.table(folder, file)?.rows.iter().find(|r| r.number == n && !r.deleted).cloned().ok_or_else(|| "the row is missing".into())
    }

    fn answer(&self, ask: Ask) -> Result<Value, String> {
        Ok(match ask {
            Ask::Look { frame, table, around, last } => {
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
            Ask::May { frame, table, press, around, form, text, given } => {
                whole(&frame)?;
                json!(place::may(&frame, &letters(&table)?, &press, &around, &form, text.as_deref(), given).err())
            }
            Ask::Shows { before, frame, table, at, typed } => {
                whole(&before)?;
                whole(&frame)?;
                if at.0 >= frame.rows.min(before.rows) || at.1 + at.2 > contract::Rows::COLS {
                    return Err("this place is not on the screen".into());
                }
                json!(place::shows(&before, &frame, &letters(&table)?, at, &typed))
            }
            Ask::Content { frame, table, at } => {
                whole(&frame)?;
                json!(walk::content(&frame, &letters(&table)?, at))
            }
            Ask::Guess { content, label } => out(walk::guess(&content, &label))?,
            Ask::Ideas { folder, guess, held, seed } => out(walk::ideas(&self.0.get(&folder)?.tables, &guess, &held, seed))?,
            Ask::Same { kind, typed, shown } => json!(walk::same(kind, &typed, &shown)),
            Ask::Gone { form, frame, idle, seen } => json!(walk::gone(&form, &frame, &idle, &seen)),
            Ask::Ends { seen, at } => json!(walk::ends(&seen, at)),
            Ask::NewWords { folder, table, frame, before, typed } => {
                whole(&frame)?;
                json!(walk::new_words(
                    &frame,
                    before.as_ref().filter(|b| b.whole()),
                    &letters(&table)?,
                    &typed,
                    &self.0.get(&folder)?.tables
                ))
            }
            Ask::AskedWords { table, frame, row, typed } => {
                whole(&frame)?;
                json!(walk::asked_words(&frame, &letters(&table)?, row.min(frame.rows - 1), &typed))
            }
            Ask::Value { want, seed, way } => json!(invent::value(&want, seed, way)),
            Ask::LetterTable { folder, screens } => self.letter_table(&folder, &screens)?,
            Ask::Record { before, after, file, typed } => {
                let rows = evidence::landed(&self.0.get(&before)?.tables, &self.0.get(&after)?.tables, file.as_deref(), &typed);
                out(walk::record(rows, typed.len()))?
            }
            Ask::Held { before, after, file, typed } => {
                let rows = evidence::landed(&self.0.get(&before)?.tables, &self.0.get(&after)?.tables, Some(&file), &typed);
                json!(rows.into_iter().find(|l| l.file == file).map(|l| l.found).unwrap_or_default())
            }
            Ask::Causes { file, row, one, two, changed } => {
                let changed =
                    changed.into_iter().map(|(b, dir, n)| Ok((b, self.row(&dir, &file, n)?))).collect::<Result<Vec<_>, String>>()?;
                out(evidence::causes(&self.row(&one, &file, row)?, &self.row(&two, &file, row)?, &changed))?
            }
            Ask::Prove { boxes } => out(walk::prove(&boxes))?,
            Ask::Columns { folder, file, row, typed } => {
                let t = self.0.table(&folder, &file)?;
                json!({ "columns": t.columns, "key": evidence::key_column(t, row, &typed) })
            }
            Ask::Old { folder, texts } => json!(evidence::old_values(&self.0.get(&folder)?.tables, &texts)),
            Ask::Mine { before, after, file, row } => {
                json!(evidence::mine(&self.0.get(&before)?.tables, &self.0.get(&after)?.tables, &file, row).ok_or("this row is not ours")?)
            }
            Ask::Taken { folder, value } => json!(evidence::taken(&self.0.get(&folder)?.tables, &value)),
            Ask::Proven { typed, stored, shown } => json!(walk::proven(&typed, &stored, &shown)),
            Ask::Required { empty, stopped, kind } => json!(walk::required(empty, stopped, &kind)),
            Ask::Bytes { folder, file, row, other } => {
                let (mine, t) = (self.0.get(&folder)?, self.0.table(&folder, &file)?);
                let (record, columns) = walk::places(&mine.files, t, row).ok_or("the record has no place in the file")?;
                let get = |f: &str| Ok::<_, String>(self.0.get(f)?.files.get(&file).map_or(&[][..], Vec::as_slice));
                let bytes = get(&folder)?;
                let differ = other.map(|o| Ok::<_, String>(walk::differ(get(&o)?, bytes, record.at, record.len))).transpose()?;
                json!({ "record": record, "columns": columns, "bytes": bytes.get(record.at..record.at + record.len), "differ": differ })
            }
            Ask::Names { boxes, fixes } => out(names::name(&boxes, &fixes))?,
            Ask::Print { frame, table, holes } => {
                whole(&frame)?;
                json!(map::screen_print(&frame, &letters(&table)?, &holes))
            }
            Ask::Title { frame, table, first, covered } => {
                whole(&frame)?;
                json!(map::title(&frame, &letters(&table)?, first, &covered))
            }
            Ask::Build { seen, before, afters } => {
                let afters = afters.iter().map(|a| Ok(self.0.get(a)?.files.clone())).collect::<Result<Vec<_>, String>>()?;
                out(map::build(*seen, &self.0.get(&before)?.files, &afters)?)?
            }
            Ask::ReadBox { frame, table, rule } => {
                whole(&frame)?;
                json!(saved::read_box(&frame, &letters(&table)?, &rule, 0))
            }
            Ask::Proof { map, before, after, asked, run, again, other } => {
                let runs = [Some(&run), again.as_ref().map(|a| &a.0), other.as_ref().map(|o| &o.3)].into_iter().flatten();
                runs.flat_map(|r| r.steps.iter().map(|s| &s.on).chain(&r.last)).chain(again.iter().map(|a| &a.1)).try_for_each(whole)?;
                let (before, after) = (&self.0.get(&before)?.files, &self.0.get(&after)?.files);
                let again = again.as_ref().map(|(run, form)| (run, form));
                let get = |name: &str| self.0.get(name).map(|f| f.files.clone());
                let other = other
                    .map(|(b, a, asked, run)| Ok::<_, String>(proof::Other { before: get(&b)?, after: get(&a)?, asked, run }))
                    .transpose()?;
                out(proof::prove(&proof::Raw { map: &map, before, after, asked: &asked, run: &run, again, other: other.as_ref() }))?
            }
            Ask::Understood { folder, file, known } => out(evidence::understood(&self.0.table(&folder, &file)?.columns, 1, &known))?,
            Ask::Strayed { first, now, visits } => json!(gate::strayed(&first, &now, &visits)),
            Ask::Publish { tries, earlier } => out(gate::publish(&tries, &earlier))?,
            Ask::Encode { table, text } => {
                let t = letters(&table)?;
                json!(text.chars().map(|c| t.byte(c)).collect::<Option<Vec<u8>>>())
            }
            Ask::Letters { table } => json!(walk::letters(&letters(&table)?)),
            Ask::Digest { of } => json!(text::raw_hex(&Sha256::digest(of.to_string().as_bytes()))),
        })
    }

    fn letter_table(&self, folder: &str, screens: &[String]) -> Result<Value, String> {
        let kept = self.0.get(folder)?;
        let tables = kept
            .tables
            .iter()
            .filter_map(|t| {
                Some(BookTable { file: t.file.clone(), reader: Reader::Dbf, key_column: t.columns.first()?.name.clone(), layout: None })
            })
            .collect();
        let screens: Vec<Vec<u8>> = screens
            .iter()
            .map(|s| (0..s.len() / 2).filter_map(|i| s.get(2 * i..2 * i + 2).and_then(|h| u8::from_str_radix(h, 16).ok())).collect())
            .collect();
        let screens: Vec<&[u8]> = screens.iter().map(Vec::as_slice).collect();
        let book = BookSource { files: kept.files.clone(), tables, storage_table: String::new() };
        let samples = table::Samples { book: Some(book), help: &[], screens: &screens, ..Default::default() };
        Ok(match table::find(samples, table::PORTUGUESE) {
            table::Answer::Proven { table, .. } => json!({ "proven": table.name() }),
            table::Answer::Ask { question, .. } => json!({ "ask": question.choices.iter().map(|c| c.table.name()).collect::<Vec<_>>() }),
            table::Answer::Unknown => json!({ "unknown": true }),
        })
    }
}
