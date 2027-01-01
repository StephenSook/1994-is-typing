//! Which files a book has, and what each one is. The checker starts from this list and not from the files that are there, so a
//! file that is missing and a file that nobody knows are both refused.
use crate::{Files, Reason, indexes, reason, tables};
use contract::{BookSource, FormMap, SideKind, Table};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    /// Records. Every one of them is read.
    Table,
    /// The long texts of the table `of`.
    Memo,
    /// The sorted list by which the program finds the records of the table `of`.
    Index,
    /// Totals and clocks that the program moves when it saves. Only `ranges` of it may change.
    Counter,
    /// Words that the program writes anew with every save, like the last thing that it printed. Only `ranges` of it may change.
    Words,
    /// Nobody reads it, and no job but an import changes one byte of it.
    Kept,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BookFile {
    pub file: String,
    pub role: Role,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub of: Option<String>,
    /// The columns of a DBF table with kind and width: `CODCLI N5, NOMCLI C35`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<String>,
    /// For the table of the form: nobody types the number of a new record. The program gives one that is higher than all others.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub counts_up: bool,
    /// What an index file holds. The index of the cash register has none: its rule is in the checker.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<Tag>,
    /// The hash of the head of a memo file without its first four bytes, which say where the next text goes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub head: Option<String>,
    /// For a file that always has the same length.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    /// The only bytes of a counter or of words that may change. Without them a job that changes the file is refused.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ranges: Vec<Range>,
    /// Why nobody reads this file, or the keys of this index.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

/// A few bytes that the real saves changed in a file that nobody reads as a whole.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Range {
    pub at: usize,
    pub len: usize,
    pub holds: Holds,
    /// For `words`: all that may stand there. A 9 stands for any digit.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub words: Vec<String>,
    /// What these bytes mean, or that nobody knows it.
    pub what: String,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Holds {
    /// One byte that goes up by one each time.
    Count,
    /// One byte that nobody can explain.
    Any,
    /// The day of the old computer, as `12-31-2026`.
    Day,
    Words,
}

/// One index in a file.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Tag {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    /// What the keys are made of, in the words of the program.
    pub rule: String,
    /// The hash of everything in the head that never changes: the rule, the sizes, the order.
    pub head: String,
}

/// The lists of our own programs are part of the checker. Nobody can hand in another one for them.
fn known(program: &str) -> Option<&'static str> {
    Some(match program {
        "alankar" => include_str!("../../../programs/alankar/files.json"),
        "camera3" => include_str!("../../../programs/camera3/files.json"),
        "dhpos" => include_str!("../../../programs/dhpos/files.json"),
        "fluxo" => include_str!("../../../programs/fluxo/files.json"),
        "sccv" => include_str!("../../../programs/sccv/files.json"),
        _ => return None,
    })
}

/// The list of this program. `given` is for a program that we learned.
pub fn of(map: &FormMap, given: &[BookFile]) -> Result<Vec<BookFile>, Reason> {
    let bad = |file: &str, why| Err(reason("map", file, why));
    let list = match known(&map.program_id) {
        Some(_) if !given.is_empty() => return bad("files", "the checker has its own list of the files of this program"),
        Some(text) => serde_json::from_str(text).map_err(|_| reason("map", "files", "the list of files cannot be read"))?,
        None => given.to_vec(),
    };
    if list.is_empty() {
        return bad("files", "nobody said which files this program has, so a missing one would not be seen");
    }
    for (at, f) in list.iter().enumerate() {
        let table = |name: &String| list.iter().any(|t| t.file == *name && t.role == Role::Table);
        if list[..at].iter().any(|other| other.file == f.file) {
            return bad(&f.file, "the list has this file twice");
        }
        if matches!(f.role, Role::Memo | Role::Index) != f.of.as_ref().is_some_and(table) {
            return bad(&f.file, "the list does not say to which table this file belongs");
        }
        if matches!(f.role, Role::Counter | Role::Words | Role::Kept) && f.why.is_none() {
            return bad(&f.file, "the list does not say why nobody reads this file");
        }
        let fits = |r: &Range| !r.what.is_empty() && (r.len == 1 || !matches!(r.holds, Holds::Count | Holds::Any));
        if !f.ranges.iter().all(fits) || !f.ranges.is_empty() && !matches!(f.role, Role::Counter | Role::Words) {
            return bad(&f.file, "the list says something about a part of this file that nobody can check");
        }
        if f.counts_up && f.file != map.file {
            return bad(&f.file, "only the table of the form gives its records a number");
        }
        if f.role == Role::Kept && map.side_changes.iter().any(|s| s.file == f.file) {
            return bad(&f.file, "the map lets a file change that has to stay as it is");
        }
    }
    for s in map.side_changes.iter().filter(|s| s.kind == SideKind::Index && s.column.is_none()) {
        if !list.iter().any(|f| f.file == s.file && f.role == Role::Index) {
            return bad(&s.file, "the map names an index that the list does not know as one");
        }
    }
    Ok(list)
}

pub fn memo_head(data: &[u8]) -> Option<String> {
    Some(text::raw_hex(&Sha256::digest(data.get(4..512)?)))
}

/// The tables of one book and its files.
struct Seen<'a> {
    folder: contract::Folder,
    others: Vec<Table>,
    files: &'a Files,
}

fn see(book: &BookSource) -> Result<Seen<'_>, Reason> {
    let folder = book::read_book(book).map_err(|e| reason("file", &e.file, &e.detail))?;
    let rest = book.files.keys().filter(|f| !book.tables.iter().any(|t| t.file == **f));
    let others = rest.filter_map(|f| tables::read(book, [f]).ok()?.pop()).collect();
    Ok(Seen { folder, others, files: &book.files })
}

/// A first list for a program that nobody described, from books of it: one from before a save and one from after it. Whatever
/// cannot be read becomes `kept`.
pub fn files_of(books: &[&BookSource], map: &FormMap) -> Result<Vec<BookFile>, Reason> {
    let seen: Vec<Seen> = books.iter().map(|book| see(book)).collect::<Result<_, _>>()?;
    let Some(first) = seen.first() else { return Ok(Vec::new()) };
    // Two tables can fit to one index. The one of the form is asked first.
    let mut names: Vec<&String> = first.folder.tables.iter().chain(&first.others).map(|t| &t.file).collect();
    names.sort_by_key(|name| **name != map.file);
    Ok(first.files.keys().map(|file| one(file, &names, &seen, map)).collect())
}

fn one(file: &str, names: &[&String], seen: &[Seen], map: &FormMap) -> BookFile {
    let mut f = BookFile {
        file: file.into(),
        role: Role::Kept,
        of: None,
        columns: None,
        tags: vec![],
        head: None,
        counts_up: false,
        size: None,
        ranges: vec![],
        why: None,
    };
    let listed = |kind| map.side_changes.iter().any(|s| s.file == file && s.kind == kind && s.column.is_none());
    let table = |s: &'_ Seen, name: &str| s.folder.tables.iter().chain(&s.others).find(|t| t.file == name).cloned();
    let stem = |f: &str| f.rsplit_once('.').map_or(f, |(stem, _)| stem).to_owned();
    let has_memo =
        |name: &&&String| stem(name) == stem(file) && table(&seen[0], name).is_some_and(|t| t.columns.iter().any(|c| c.kind == "M"));
    // The same answer from every book, or none.
    let tags = |name: &str, read: bool| {
        let mut all = seen.iter().map(|s| indexes::tags(s.files.get(file)?, &table(s, name)?, read));
        let first = all.next()??;
        all.all(|t| t.as_ref() == Some(&first)).then_some(first)
    };
    let index = |read: bool| names.iter().find_map(|name| Some(((*name).clone(), tags(name, read)?)));
    if let Some(t) = table(&seen[0], file) {
        (f.role, f.columns) = (Role::Table, tables::columns(&t));
    } else if let Some(name) = names.iter().find(has_memo).filter(|_| file.ends_with(".DBT") || file.ends_with(".FPT")) {
        (f.role, f.of) = (Role::Memo, Some((*name).clone()));
        f.head = memo_head(&seen[0].files[file]);
    } else if book::is_stock_index(&seen[0].folder, file) {
        (f.role, f.of) = (Role::Index, Some(map.file.clone()));
    } else if let Some((name, tags)) = index(true) {
        (f.role, f.of, f.tags) = (Role::Index, Some(name), tags);
    } else if let Some((name, tags)) = index(false) {
        (f.role, f.of, f.tags) = (Role::Index, Some(name), tags);
        f.why = Some("nobody can read by which rule its keys are made".into());
    } else if listed(SideKind::Index) {
        // The rule or its keys cannot be read. The checker will say so.
        (f.role, f.of) = (Role::Index, Some(map.file.clone()));
    } else if listed(SideKind::Counter) {
        f.role = Role::Counter;
    }
    if matches!(f.role, Role::Counter | Role::Kept) {
        f.why = Some("nobody described this file".into());
    }
    f
}
