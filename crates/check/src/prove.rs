//! One pass over one book. It gives a view of a book in which every file is proven, or a refusal with the name of the file.
//!
//! Every job goes through here, with the book before it and with the book after it, and so does the first list of records. What
//! one job may change is asked later, and only about two books that are proven.
use crate::{BookFile, Reason, Role, files, indexes, keys, list, reason, tables};
use contract::{BookSource, Folder, FormMap, Table};
use std::collections::BTreeSet;

pub struct View {
    /// The tables that the map describes, and the bytes of every file.
    pub folder: Folder,
    /// All other tables.
    pub others: Vec<Table>,
    /// Indexes that are not proven. Only a visit at the desk may start from such a book, and it has to end with none.
    pub broken: Vec<String>,
    why: Option<Reason>,
    /// Indexes with a living record that nobody finds through them. They are as the program makes them only after the right job.
    lost: Vec<String>,
}

impl View {
    /// This view, when the indexes are proven too.
    pub fn whole(mut self) -> Result<Self, Reason> {
        match self.why.take() {
            Some(why) => Err(why),
            None => Ok(self),
        }
    }

    pub fn tables(&self) -> impl Iterator<Item = &Table> {
        self.folder.tables.iter().chain(&self.others)
    }

    pub fn table(&self, file: &str) -> Option<&Table> {
        self.tables().find(|t| t.file == file)
    }

    /// The living records that the program does not find through this index. Only in the tables that the map describes:
    /// in the others nobody knows by which column a person would know the record.
    pub fn not_in_index(&self, f: &BookFile, map: &FormMap) -> Vec<indexes::NotInIndex> {
        let table = self.folder.tables.iter().find(|t| f.of.as_ref() == Some(&t.file));
        let table = table.filter(|_| f.role == Role::Index && !self.broken.contains(&f.file));
        table.map_or_else(Vec::new, |t| indexes::left_out(f, self.data(&f.file), t, map))
    }

    /// Whether this index let go of a record that it had before and that this job did not change.
    pub fn lets_go(&self, f: &BookFile, before: &Self) -> bool {
        let table = f.of.as_ref().filter(|_| f.role == Role::Index && !before.broken.contains(&f.file));
        let both = table.and_then(|t| before.table(t).zip(self.table(t)));
        both.is_some_and(|(was, now)| indexes::lets_go((before.data(&f.file), was), (self.data(&f.file), now)))
    }

    /// Whether each record that nobody finds through this index was without a key before this job too.
    pub fn lost(&self, f: &BookFile, before: &Self) -> Result<(), Reason> {
        if !self.lost.contains(&f.file) {
            return Ok(());
        }
        let both = f.of.as_ref().and_then(|t| before.table(t).zip(self.table(t))).filter(|_| !before.broken.contains(&f.file));
        let Some((was, now)) = both else { return Err(reason("side", &f.file, indexes::MISSING)) };
        indexes::lost(f, (before.data(&f.file), was), (self.data(&f.file), now))
    }

    pub fn data(&self, file: &str) -> &[u8] {
        self.folder.files.get(file).map_or(&[], Vec::as_slice)
    }
}

/// The book that a restore leaves behind. It may be broken in any way that still lets us count what changes. A table that the
/// map does not describe and that cannot be read counts as an empty one.
pub fn rows_only(list: &[BookFile], book: &BookSource) -> Result<View, Reason> {
    let others = not_in_map(list, book).filter_map(|file| tables::read(book, [file]).ok()?.pop()).collect();
    Ok(View { folder: described(book)?, others, broken: Vec::new(), why: None, lost: Vec::new() })
}

fn not_in_map<'a>(list: &'a [BookFile], book: &BookSource) -> impl Iterator<Item = &'a String> {
    list.iter().filter(|f| f.role == Role::Table && !book.tables.iter().any(|t| t.file == f.file)).map(|f| &f.file)
}

fn memo_is_read(view: &View, f: &BookFile) -> bool {
    let table = f.of.as_ref().and_then(|of| view.table(of));
    table.is_some_and(|t| list::holds_texts_of(&f.file, t, view.data(&t.file)))
}

/// Everything about the book but what is in `View::why`.
pub fn look(list: &[BookFile], map: &FormMap, book: &BookSource) -> Result<View, Reason> {
    for f in list {
        let Some(data) = book.files.get(&f.file) else {
            if f.later {
                continue;
            }
            return Err(reason("file", &f.file, "a file of the program is missing"));
        };
        if f.size.is_some_and(|size| size != data.len() as u64) {
            return Err(reason("file", &f.file, "the file has another length than this program gives it"));
        }
        // An erased file has one byte over and over. The list says nothing about its content, but a program never writes that.
        if matches!(f.role, Role::Counter | Role::Words) && data.len() > 1 && files::one_byte_only(data) {
            return Err(reason("side", &f.file, "a file was erased"));
        }
    }
    if let Some(file) = book.files.keys().find(|name| list.iter().all(|f| f.file != **name)) {
        return Err(reason("file", file, "the program has no such file"));
    }
    if let Some(t) = book.tables.iter().find(|t| !list.iter().any(|f| f.file == t.file && f.role == Role::Table)) {
        return Err(reason("map", &t.file, "the list of files does not know this table"));
    }
    let folder = described(book)?;
    let others = tables::read(book, not_in_map(list, book))?;
    let mut view = View { folder, others, broken: Vec::new(), why: None, lost: Vec::new() };
    for f in list {
        if let Some(t) = view.table(&f.file) {
            if tables::columns(t) != f.columns {
                return Err(reason("file", &f.file, "the table has other columns than this program gives it"));
            }
            if tables::is_dbf(t) {
                book::whole_table(book, t).map_err(|e| reason("file", &e.file, &e.detail))?;
            }
        } else if f.role == Role::Memo && !memo_is_read(&view, f) {
            return Err(reason(
                "file",
                &f.file,
                "cannot say: the list takes this for a file of long texts, and no table has its texts there",
            ));
        } else if f.role == Role::Memo && (f.head.is_none() || crate::list::memo_head(view.data(&f.file)) != f.head) {
            return Err(reason("file", &f.file, "the head of the memo file is not the one that this program writes"));
        }
    }
    for f in list.iter().filter(|f| f.role == Role::Index) {
        let Some(table) = f.of.as_ref().and_then(|of| view.table(of)) else { continue };
        let proven = if book::is_stock_index(&view.folder, &f.file) {
            book::whole_book(&view.folder).map_or(Ok(Default::default()), |r| Err(reason("side", &r.file, &r.why)))
        } else {
            indexes::prove(f, view.data(&f.file), table, map)
        };
        match proven {
            Ok(lost) if lost.is_empty() => {}
            Ok(_) => view.lost.push(f.file.clone()),
            Err(why) => {
                view.broken.push(f.file.clone());
                view.why.get_or_insert(why);
            }
        }
    }
    Ok(view)
}

/// The tables that the map describes. Every living record has a key, and no two have the same one, but for a pair of names.
fn described(book: &BookSource) -> Result<Folder, Reason> {
    // Equal keys are found in the raw bytes, before a row takes memory.
    if let Some(file) = book::twin_key(book) {
        return Err(reason("key", file, NO_KEY));
    }
    let folder = book::read_book(book).map_err(|e| reason("file", &e.file, &e.detail))?;
    for (table, spec) in folder.tables.iter().zip(&book.tables) {
        let key = keys::column(table, &spec.key_column)?;
        let mut seen = BTreeSet::new();
        let fine = |row: &contract::Row| !row.key.trim().is_empty() && row.values.contains_key(&spec.key_column);
        if !table.live().all(|row| fine(row) && (seen.insert(keys::identity(&table.file, key, &row.key)) || keys::may_repeat(table, key))) {
            return Err(reason("key", &table.file, NO_KEY));
        }
    }
    Ok(folder)
}

const NO_KEY: &str = "a live key is missing, unreadable or repeated";
