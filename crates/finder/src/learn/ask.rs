//! The questions that both hands ask: `learn/` on our own computer and the page /learn. One question in, one answer out. Only where the files
//! of a folder come from is different, and that is the trait `Folders`.
use super::{Frame, evidence, gate, invent, keys, look, map, names, place, proof, saved};
use crate::table;
use contract::{BookSource, BookTable, FormMap, Reader, Row, Table, Vals};
use serde::Deserialize;
use serde_json::{Value, json, to_value};
use std::borrow::Cow;
use std::collections::BTreeSet;

type At = (u8, u8, u8);

pub trait Folders {
    fn files(&self, folder: &str) -> Result<Cow<'_, evidence::Files>, String>;
    /// The tables in it, read with these letters, or with the letters that the folder was kept with.
    fn tables(&self, folder: &str, letters: &str) -> Result<Cow<'_, [Table]>, String>;
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum Ask {
    /// May this key go in on this screen? Nothing is a yes.
    May {
        frame: Frame,
        table: String,
        press: keys::Press,
        #[serde(default)]
        around: look::Around,
        /// What was seen of the form so far. Without it no typed letter goes in.
        #[serde(default)]
        form: Box<place::Form>,
        #[serde(default)]
        text: Option<Box<place::Text>>,
        /// A person gave this key for the way to the form, or as an answer.
        #[serde(default)]
        given: bool,
    },
    /// Does this place show exactly what was typed, and nothing that the program put there?
    Shows {
        before: Frame,
        frame: Frame,
        table: String,
        at: look::At,
        typed: String,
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
    Causes {
        #[serde(default)]
        table: String,
        file: String,
        row: u32,
        one: String,
        two: String,
        changed: Vec<(String, String, u32)>,
    },
    /// Kinds and sizes of the columns, and the one that names a record. Never a value.
    Columns {
        folder: String,
        #[serde(default)]
        table: String,
        file: String,
        row: u32,
        typed: Vec<String>,
    },
    Old {
        folder: String,
        #[serde(default)]
        table: String,
        texts: Vec<String>,
    },
    Mine {
        before: String,
        after: String,
        #[serde(default)]
        table: String,
        file: String,
        row: u32,
    },
    Taken {
        folder: String,
        #[serde(default)]
        table: String,
        value: String,
    },
    Names {
        boxes: Vec<(Option<String>, At)>,
    },
    Print {
        frame: Frame,
        table: String,
        holes: Vec<At>,
    },
    Title {
        frame: Frame,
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
        frame: Frame,
        table: String,
        rule: Box<contract::BoxRule>,
    },
    /// The one proof about a record. It gets raw things, and no conclusions. `again`: the run after the new start, the empty form, and the
    /// folder with the files as they were at the end of that run.
    Proof {
        map: Box<FormMap>,
        before: String,
        after: String,
        asked: Vals,
        run: proof::Run,
        again: Option<(proof::Run, Frame, String)>,
        /// The folder with the files after one more record, when the new start began on those.
        #[serde(default)]
        later: Option<(String, Vals)>,
    },
    Understood {
        folder: String,
        #[serde(default)]
        table: String,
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
}

pub fn letters(name: &str) -> Result<text::Table, String> {
    text::Table::by_name(name).ok_or_else(|| format!("no letter table {name}"))
}

pub fn whole(f: &Frame) -> Result<(), String> {
    if f.whole() { Ok(()) } else { Err("the screen is not whole".into()) }
}

pub fn out(v: impl serde::Serialize) -> Result<Value, String> {
    to_value(v).map_err(|e| e.to_string())
}

fn letter_table(folder: &str, screens: &[String], from: &dyn Folders) -> Result<Value, String> {
    let of = |t: &Table| {
        Some(BookTable { file: t.file.clone(), reader: Reader::Dbf, key_column: t.columns.first()?.name.clone(), layout: None })
    };
    let tables = from.tables(folder, "cp437")?.iter().filter_map(of).collect();
    let byte = |s: &String, i| s.get(2 * i..2 * i + 2).and_then(|h| u8::from_str_radix(h, 16).ok());
    let screens: Vec<Vec<u8>> = screens.iter().map(|s| (0..s.len() / 2).filter_map(|i| byte(s, i)).collect()).collect();
    let screens: Vec<&[u8]> = screens.iter().map(Vec::as_slice).collect();
    let book = BookSource { files: from.files(folder)?.into_owned(), tables, storage_table: String::new() };
    Ok(match table::find(table::Samples { book: Some(book), screens: &screens, ..Default::default() }, table::PORTUGUESE) {
        table::Answer::Proven { table, .. } => json!({ "proven": table.name() }),
        table::Answer::Ask { question, .. } => json!({ "ask": question.choices.iter().map(|c| c.table.name()).collect::<Vec<_>>() }),
        table::Answer::Unknown => json!({ "unknown": true }),
    })
}

impl Ask {
    pub fn answer(self, from: &dyn Folders) -> Result<Value, String> {
        let one = |folder: &str, letters: &str, file: &str| {
            from.tables(folder, letters)?.iter().find(|t| t.file == file).cloned().ok_or_else(|| "the table cannot be read".to_owned())
        };
        Ok(match self {
            Self::May { frame, table, press, around, form, text, given } => {
                whole(&frame)?;
                json!(place::may(&frame, &letters(&table)?, &press, &around, &form, text.as_deref(), given).err())
            }
            Self::Shows { before, frame, table, at, typed } => {
                whole(&before)?;
                whole(&frame)?;
                if at.0 >= frame.rows.min(before.rows) || at.1 + at.2 > contract::Rows::COLS {
                    return Err("this place is not on the screen".into());
                }
                json!(place::shows(&before, &frame, &letters(&table)?, at, &typed))
            }
            Self::Value { want, seed, way } => json!(invent::value(&want, seed, way)),
            Self::LetterTable { folder, screens } => letter_table(&folder, &screens, from)?,
            Self::Causes { table, file, row, one: a, two: b, changed } => {
                let get = |folder: &str, n: u32| -> Result<Row, String> {
                    let rows = one(folder, &table, &file)?.rows;
                    rows.into_iter().find(|r| r.number == n && !r.deleted).ok_or_else(|| "the row is missing".into())
                };
                let changed = changed.into_iter().map(|(b, d, n)| Ok((b, get(&d, n)?))).collect::<Result<Vec<_>, String>>()?;
                out(evidence::causes(&get(&a, row)?, &get(&b, row)?, &changed))?
            }
            Self::Columns { folder, table, file, row, typed } => {
                let t = one(&folder, &table, &file)?;
                json!({ "columns": t.columns, "key": evidence::key_column(&t, row, &typed) })
            }
            Self::Old { folder, table, texts } => json!(evidence::old_values(&from.tables(&folder, &table)?, &texts)),
            Self::Mine { before, after, table, file, row } => {
                let (old, new) = (from.tables(&before, &table)?, from.tables(&after, &table)?);
                json!(evidence::mine(&old, &new, &file, row).ok_or("this row is not ours")?)
            }
            Self::Taken { folder, table, value } => json!(evidence::taken(&from.tables(&folder, &table)?, &value)),
            Self::Names { boxes } => out(names::name(&boxes))?,
            Self::Print { frame, table, holes } => {
                whole(&frame)?;
                json!(map::screen_print(&frame, &letters(&table)?, &holes))
            }
            Self::Title { frame, table, first, covered } => {
                whole(&frame)?;
                json!(map::title(&frame, &letters(&table)?, first, &covered))
            }
            Self::Build { seen, before, afters } => {
                let afters = afters.iter().map(|a| Ok(from.files(a)?.into_owned())).collect::<Result<Vec<_>, String>>()?;
                out(map::build(*seen, &*from.files(&before)?, &afters)?)?
            }
            Self::ReadBox { frame, table, rule } => {
                whole(&frame)?;
                json!(saved::read_box(&frame, &letters(&table)?, &rule, 0))
            }
            Self::Proof { map, before, after, asked, run, again, later } => {
                let runs = [Some(&run), again.as_ref().map(|a| &a.0)].into_iter().flatten();
                let screens = runs.flat_map(|r| r.steps.iter().map(|s| &s.on).chain(&r.last));
                screens.chain(again.iter().map(|a| &a.1)).try_for_each(whole)?;
                let (before, after) = (from.files(&before)?, from.files(&after)?);
                let now = again.as_ref().map(|a| from.files(&a.2)).transpose()?;
                let later = later.map(|(f, next)| from.files(&f).map(|f| (f, next))).transpose()?;
                let again = again.as_ref().zip(now.as_deref()).map(|((run, form, _), now)| (run, form, now));
                out(proof::prove(&proof::Raw {
                    map: &map,
                    before: &before,
                    after: &after,
                    asked: &asked,
                    run: &run,
                    again,
                    later: later.as_ref().map(|(f, next)| (&**f, next)),
                }))?
            }
            Self::Understood { folder, table, file, known } => out(evidence::understood(&one(&folder, &table, &file)?.columns, 1, &known))?,
            Self::Strayed { first, now, visits } => json!(gate::strayed(&first, &now, &visits)),
            Self::Publish { tries, earlier } => out(gate::publish(&tries, &earlier))?,
        })
    }
}
