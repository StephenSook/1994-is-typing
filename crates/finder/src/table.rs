//! Find a table for one set of samples. Run separately for storage and display
//! when the program converts between them.

mod question;
mod records;
mod words;

use contract::{BookSource, Rows};
use text::Table;
use words::Words;

/// Public words from SCCV source and Camera3 help, with case preserved.
/// The last one is from fluxo-caixa: its sign has another byte in table 857.
pub const PORTUGUESE: &[&str] = &[
    "não",
    "Descrição",
    "DESCRIÇÃO",
    "são",
    "configuração",
    "posição",
    "edição",
    "EDIÇÃO",
    "MOVIMENTAÇÃO",
    "Organização",
    "serão",
    "deverão",
    "Nº",
];

#[derive(Default)]
pub struct Samples<'a> {
    /// Only tables described in the book are read. The storage guess is ignored.
    pub book: Option<BookSource>,
    /// Separate files of help or program text in the original encoding.
    pub help: &'a [&'a [u8]],
    /// Text cells only, in rows of 80. A single row can also be supplied.
    pub screens: &'a [&'a [u8]],
    /// Only cells independently identified as part of a border.
    pub borders: &'a [u8],
    /// Glyphs observed in the program's own font.
    pub font: &'a [(u8, char)],
    /// A page the program actually loaded, never a configured default.
    pub loaded: Option<Table>,
}

/// Counts only. Never return record text, even in a question.
#[derive(Default)]
pub struct Evidence {
    pub marks: Vec<u8>,
    pub records: usize,
    pub help: usize,
    pub screens: usize,
    pub borders: usize,
    pub glyphs: usize,
    pub loaded: Option<Table>,
}

pub struct Choice {
    pub table: Table,
    /// A missing picture stays missing.
    pub pictures: Vec<Option<char>>,
}

pub struct Question {
    pub bytes: &'static [u8],
    pub choices: Vec<Choice>,
}

pub enum Answer {
    Proven { table: Table, evidence: Evidence },
    Ask { question: Question, evidence: Evidence },
    Unknown,
}

impl Answer {
    /// Supply the letters that passed the live test for this setup.
    /// Even a proven table cannot establish that a key works.
    pub fn allowed_byte(&self, letter: char, proven_letters: &str) -> Option<u8> {
        if !proven_letters.contains(letter) {
            return None;
        }
        let entry = |table: Table| {
            let byte = table.byte(letter)?;
            (table.picture(byte) == Some(letter)).then_some(byte)
        };
        match self {
            Self::Unknown => None,
            Self::Proven { table, .. } => entry(*table),
            Self::Ask { question, .. } => {
                let (first, rest) = question.choices.split_first()?;
                let byte = entry(first.table)?;
                rest.iter().all(|c| entry(c.table) == Some(byte)).then_some(byte)
            }
        }
    }
}

/// Supply known words in the program's language. Only whole spellings with
/// high bytes can narrow the list. Missing or conflicting evidence proves nothing.
pub fn find(samples: Samples<'_>, words: &[&str]) -> Answer {
    let mut tables: Vec<_> = Table::names().filter_map(Table::by_name).collect();
    let words = Words::new(words, &tables);
    let mut evidence = Evidence::default();
    let has_book = samples.book.as_ref().is_some_and(|b| !b.tables.is_empty());
    if let Some(book) = samples.book
        && records::read(book, &words, &mut tables, &mut evidence).is_none()
    {
        return Answer::Unknown;
    }
    for file in samples.help {
        evidence.help += words.narrow(file, &mut tables);
    }
    for screen in samples.screens {
        for row in screen.chunks(Rows::COLS) {
            evidence.screens += words.narrow(row, &mut tables);
        }
    }
    tables = text::tables_for_box_lines(samples.borders, &tables);
    evidence.borders = samples.borders.len();
    tables.retain(|t| samples.font.iter().all(|&(b, glyph)| t.picture(b) == Some(glyph)));
    evidence.glyphs = samples.font.len();
    if let Some(page) = samples.loaded {
        tables.retain(|t| *t == page);
        evidence.loaded = Some(page);
    }
    let has_text = samples.help.iter().chain(samples.screens).any(|s| !s.is_empty());
    match tables.as_slice() {
        [] => Answer::Unknown,
        &[table] => Answer::Proven { table, evidence },
        _ if has_book || has_text || evidence.borders + evidence.glyphs > 0 => Answer::Ask { question: Question::new(tables), evidence },
        _ => Answer::Unknown,
    }
}
