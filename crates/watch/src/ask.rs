//! One question in, one answer out.
use crate::folders::Folders;
use finder::screen::Frame;
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Default)]
pub struct Rules(Folders);

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Ask {
    /// The lines of a screen, and the keys that it names.
    Look { frame: Frame, table: String },
    /// The columns of a table, when our reader can open it.
    Columns { folder: String, file: String },
    /// The bytes of a text in the old letters. None when one of them is not in the table.
    Encode { table: String, text: String },
}

fn letters(name: &str) -> Result<text::Table, String> {
    text::Table::by_name(name).ok_or_else(|| format!("no letter table {name}"))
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

    fn answer(&self, ask: Ask) -> Result<Value, String> {
        Ok(match ask {
            Ask::Look { frame, table } => {
                if !frame.whole() {
                    return Err("the screen is not whole".into());
                }
                let t = letters(&table)?;
                json!({ "lines": (0..frame.rows).map(|r| frame.line(&t, r)).collect::<Vec<_>>(), "keys": frame.keys(&t) })
            }
            Ask::Columns { folder, file } => json!({ "columns": self.0.table(&folder, &file)?.columns }),
            Ask::Encode { table, text } => {
                let t = letters(&table)?;
                json!(text.chars().map(|c| t.byte(c)).collect::<Option<Vec<u8>>>())
            }
        })
    }
}
