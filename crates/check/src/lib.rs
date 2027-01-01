//! Compare a frozen save with the database request and independent copies.
mod files;
mod index_key;
mod indexes;
mod keys;
mod list;
mod own;
mod prove;
mod records;
mod rows;
mod tables;
mod typed;
mod undo;
mod unread;
mod values;
pub use indexes::NotInIndex;
pub use list::{BookFile, Holds, Range, Role, Tag, files_of};
pub use own::{DAY_UNKNOWN, HEAD_KEPT, MachineDays};
pub use records::{FormRecord, Record, Records, records};
pub use undo::Undoes;
pub use unread::DeletedPlace;
pub use values::{display, fits};

use contract::{BookSource, Checked, Diff, Field, FormMap, Job, JobKind, Place, Proof, ReceiptDraft, Vals};
use prove::View;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub type Files = BTreeMap<String, Vec<u8>>;
/// A file name and the SHA-256 of the bytes of one row in it.
pub type OtherRows = BTreeMap<String, String>;
/// A file name and how many bytes longer it got.
pub type Grew = BTreeMap<String, u32>;

/// Only draft comes from the runner. Version history and field visibility
/// cannot be recovered from DOS bytes. Load them from the same parent revision.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Input {
    pub job: Job,
    pub map: FormMap,
    #[serde(default)]
    pub fields: Vec<Field>,
    /// Which files the book has. Only for a program that we learned: our own ones have a list inside the checker.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<BookFile>,
    pub parent_rev: u32,
    pub parent_sha: String,
    pub row_version: Option<u32>,
    pub target_rev: Option<u32>,
    /// Only for an undo. `target_rev` is then the revision that the add made.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undoes: Option<Undoes>,
    /// The clock of the computer that did the typing. Without it nothing that the program dates is accepted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub machine_days: Option<MachineDays>,
    pub draft: ReceiptDraft,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Answer {
    pub kind: JobKind,
    pub shop_id: String,
    pub map_version: u32,
    pub parent_sha: String,
    pub sha: String,
    pub table_sha: String,
    pub unchanged: u32,
    pub diff: Diff,
    /// Every row that is new, changed or gone, in every table of the book. First those that the map describes, by their key. In
    /// the other ones the key is the number of the place in the file.
    pub row_changes: rows::Changes,
    /// The same rows by the fields of the form. For the server only, because hidden fields are in here too.
    pub records: Records,
    /// The row that this entry wrote into each table that the map does not describe. Keep it: an undo needs it as
    /// `undoes.otherRows`, and it is the only proof that such a row belongs to this entry.
    pub other_rows: OtherRows,
    /// Always empty: no job from a phone makes a file longer that nobody reads. The field stays because the database keeps it.
    pub grew: Grew,
    /// Indexes that were broken before this visit at the desk and that are whole now.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub repaired: Vec<String>,
    /// Files that this visit at the desk changed, or that an import brought, and that nobody has read as a whole.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub changed_not_read: Vec<String>,
    /// Places that hold a deleted row which this visit or this import brought or changed. No list of records has it.
    /// From the phone: places of deleted rows whose text gave way to a new one.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub deleted_places: Vec<DeletedPlace>,
    /// Records that this job left without a key of their own in an index. They are saved, but the program shows another one when
    /// somebody looks there for them, or nobody.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub not_in_index: Vec<NotInIndex>,
    pub receipt: ReceiptDraft,
}

#[derive(Debug, Serialize)]
pub struct Reason {
    pub code: &'static str,
    pub about: String,
    pub why: String,
}

fn reason(code: &'static str, about: &str, why: &str) -> Reason {
    Reason { code, about: about.into(), why: why.into() }
}

fn digest<K: AsRef<[u8]>, V: AsRef<[u8]>>(pairs: impl Iterator<Item = (K, V)>) -> String {
    let mut h = Sha256::new();
    for (k, v) in pairs {
        for part in [k.as_ref(), v.as_ref()] {
            h.update((part.len() as u64).to_le_bytes());
            h.update(part);
        }
    }
    text::raw_hex(&h.finalize())
}

/// File names in BookSource are already in capitals. Reject aliases at intake.
pub fn book_sha(files: &Files) -> String {
    digest(files.iter())
}

/// Use only fields visible to every role, sorted by field key.
pub fn seen_hash(public: &Vals) -> String {
    digest(public.iter())
}

pub fn check(input: &Input, parent: &BookSource, new: &BookSource, target: Option<&Files>) -> Result<Answer, Vec<Reason>> {
    verify(input, parent, new, target, true).map_err(|e| vec![e])
}

/// For the learner only, which tries a program out and does not hear which day its old computers have.
/// Every rule but those about days and about files that nobody described. An answer of this function is no reason to keep a book.
pub fn check_but_the_days(input: &Input, parent: &BookSource, new: &BookSource) -> Result<NotProven, Vec<Reason>> {
    let rest = || {
        verify(input, parent, new, None, false)?;
        let list = list::of(&input.map, &input.files)?;
        let (before, after) = (prove::look(&list, &input.map, parent)?, prove::look(&list, &input.map, new)?);
        Ok(NotProven { days: own::dated(input, &before, &after)?, files: files::changed(&list, &before, &after) })
    };
    rest().map_err(|e| vec![e])
}

/// What the learner has to say beside a yes.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct NotProven {
    /// Files with a date that the program wrote by itself. Without the clock of its computer nobody can say that it is right.
    pub days: Vec<String>,
    /// Files that changed and that nobody has read as a whole.
    pub files: Vec<String>,
}

/// Whether the person wrote the key of the new record into a box. Otherwise the program gives it.
fn typed_key(i: &Input) -> bool {
    let Job::Add { values, .. } = &i.job else { return false };
    i.map.boxes.iter().any(|b| b.column == i.map.key_column && values.contains_key(&b.key))
}

const WAS_BROKEN: &str = "the index was broken before this job, so nobody can say that the record is found";

fn verify(i: &Input, parent: &BookSource, new: &BookSource, target: Option<&Files>, real: bool) -> Result<Answer, Reason> {
    let Input { job, map, draft, .. } = i;
    if !job.problems().is_empty() || job.place() == Place::OldPc || job.id() != draft.job_id || job.place() != draft.place {
        return Err(reason("request", "jobId", "invalid request or wrong job or place"));
    }
    if !map.problems().is_empty()
        || parent.tables != new.tables
        || parent.storage_table != new.storage_table
        || new.storage_table != map.text.storage.table
        || !new.tables.iter().any(|t| t.file == map.file && t.key_column == map.key_column)
        || parent.files.keys().chain(new.files.keys()).any(|s| s.is_empty() || *s != s.to_uppercase())
        || !values::letters_known(&map.text)
    {
        return Err(reason("map", &map.file, "check file names, layouts, key column and letter tables"));
    }
    let parent_sha = book_sha(&parent.files);
    if i.parent_rev != draft.parent_rev || i.parent_sha != parent_sha {
        return Err(reason("parent", "parentRev", "the revision or its files differ from the head"));
    }
    let sha = book_sha(&new.files);
    let bulk = match (job, &draft.proof) {
        (Job::Add { .. }, Proof::Add { .. }) | (Job::Edit { .. }, Proof::Edit { .. }) => false,
        (Job::Undo { .. }, Proof::Undo { .. }) => true,
        (Job::Desk { session_id, .. }, Proof::Desk { .. }) if !session_id.is_empty() => true,
        (Job::Restore { expected_head, target_rev, .. }, Proof::Restore { same_as_rev }) => {
            if *expected_head != i.parent_rev
                || *target_rev > i.parent_rev
                || target_rev != same_as_rev
                || i.target_rev != Some(*target_rev)
                || target != Some(&new.files)
            {
                return Err(reason("restore", "targetRev", "the head, chosen revision or its bytes differ"));
            }
            true
        }
        (Job::Import { expected_head, upload_sha, .. }, Proof::Import { new_place_version, .. }) => {
            if *expected_head != i.parent_rev || upload_sha != &sha || job.place_version().checked_add(1) != Some(*new_place_version) {
                return Err(reason("upload", "uploadSha", "the upload, head or new place version differs"));
            }
            true
        }
        _ => return Err(reason("request", "kind", "unsupported job or wrong draft kind")),
    };
    let list = list::of(map, &i.files)?;
    let kind = job.kind();
    // Only the program at the desk can make a broken index again. A restore goes back to a book that is proven, from any one.
    let before = match kind {
        JobKind::Desk => prove::look(&list, map, parent)?,
        JobKind::Restore => prove::rows_only(&list, parent)?,
        _ => {
            prove::look(&list, map, parent)?.whole().map_err(|r| if r.code == "side" { reason("side", &r.about, WAS_BROKEN) } else { r })?
        }
    };
    // What is wrong with an index of the new book is said after everything else, because a wrong row makes its index wrong too.
    let after = prove::look(&list, map, new)?;
    let published = match (kind, target) {
        (JobKind::Undo, Some(files)) => Some(prove::look(&list, map, &BookSource { files: files.clone(), ..parent.clone() })?.whole()?),
        _ => None,
    };
    records::boxes_fit(map, rows::table(&after.folder, &map.file)?)?;
    let (diff, mut row_changes) = if kind == JobKind::Undo {
        undo::changes(i, &before.folder, &after.folder, target.zip(published.as_ref()))?
    } else {
        rows::changes(&before.folder, &after.folder, map, bulk)?
    };
    let mut deleted_places = Vec::new();
    let other_rows = match kind {
        JobKind::Add | JobKind::Edit | JobKind::Undo => {
            files::check(i, &list, &before, &after, real)?;
            let brought = unread::check(i, &before, &after)?;
            deleted_places = unread::deleted_texts(i, (&before, parent), (&after, new))?;
            brought
        }
        JobKind::Restore => OtherRows::new(),
        _ => {
            if kind == JobKind::Desk {
                files::check(i, &list, &before, &after, real)?;
            }
            deleted_places = unread::whole_book((&before, parent), (&after, new))?;
            OtherRows::new()
        }
    };
    row_changes.extend(rows::others(&before, &after)?);
    // The receipt says that every other row stayed the same. So a date or a counter that the program moves
    // by itself is only allowed in the row of this entry, or in a table of its own.
    if !bulk {
        let own = diff.changed.first().map(|r| &r.key);
        if row_changes.changed.iter().any(|r| r.file == map.file && Some(&r.key) != own) {
            return Err(reason("rows", &map.file, "another row changed"));
        }
    }
    if matches!(kind, JobKind::Desk | JobKind::Import) {
        for (table, spec) in before.folder.tables.iter().zip(&parent.tables) {
            let added = row_changes.added.iter().filter(|r| r.file == table.file).map(|r| r.key.as_str());
            let key = keys::column(table, &spec.key_column)?;
            keys::distinct(table, key, added)?;
            for change in row_changes.added.iter().chain(&row_changes.changed).filter(|r| r.file == table.file) {
                keys::brought(key, map, kind == JobKind::Desk, change)?;
            }
        }
    }
    let unchanged = diff.rows_before.saturating_sub((diff.changed.len() + diff.deleted.len()) as u32);
    let proof = if bulk { row_changes.proof(job)? } else { typed::proof(i, &before.folder, &after.folder, &diff)? };
    let given = kind == JobKind::Add && list.iter().any(|f| f.counts_up) && !typed_key(i);
    if let Some(new) = diff.added.first().filter(|_| given) {
        keys::is_highest(rows::table(&before.folder, &map.file)?, &new.key)?;
    }
    // A restore gives back bytes that were accepted once.
    if kind != JobKind::Restore {
        rows::fit(&row_changes, &after)?;
    }
    let after = after.whole()?;
    // A shop can bring a book in which the first of two people with one name got another name long ago. That is how its program
    // works, so the answer names the record and does not refuse the book. An older record that had a key is looked at below.
    for f in list.iter().filter(|_| !matches!(kind, JobKind::Restore | JobKind::Import)) {
        after.lost(f, &before)?;
    }
    // A book from outside carries the days of another computer, and a restore gives back days that were accepted once.
    if !matches!(kind, JobKind::Restore | JobKind::Import) {
        if real {
            own::days(i, &before, &after, &diff, &row_changes.changed)?;
        }
        own::counters(i, &diff, &row_changes.changed)?;
    }
    let names: BTreeSet<_> = parent.files.keys().chain(new.files.keys()).collect();
    let other_files_changed = names.into_iter().filter(|s| **s != map.file && parent.files.get(*s) != new.files.get(*s)).cloned().collect();
    let receipt = ReceiptDraft {
        job_id: job.id().into(),
        place: job.place(),
        parent_rev: i.parent_rev,
        sha: sha.clone(),
        ms: draft.ms,
        other_files_changed,
        proof,
    };
    // Validate the independently counted rows, never add one to an untrusted u32.
    if receipt != *draft || !receipt.problems().is_empty() {
        return Err(reason("draft", &map.file, "the draft differs from the checked receipt"));
    }
    let mut not_in_index = Vec::new();
    for f in list.iter().filter(|_| kind != JobKind::Restore) {
        if after.lets_go(f, &before) {
            return Err(reason("side", &f.file, "the index let go of an older record that this job did not change"));
        }
        let mut notes = after.not_in_index(f, map);
        if !notes.is_empty() {
            let mut known: BTreeMap<_, usize> = BTreeMap::new();
            before.not_in_index(f, map).into_iter().for_each(|n| *known.entry((n.key, n.same_as)).or_default() += 1);
            notes.retain(|n| {
                known.get_mut(&(n.key.clone(), n.same_as.clone())).and_then(|left| left.checked_sub(1).map(|n| *left = n)).is_none()
            });
        }
        not_in_index.append(&mut notes);
    }
    Ok(Answer {
        kind,
        shop_id: job.shop_id().into(),
        map_version: map.version,
        parent_sha,
        sha,
        table_sha: map.text.storage.table_sha.clone(),
        unchanged,
        diff,
        records: records::of_changes(map, &row_changes, &before, &after),
        row_changes,
        other_rows,
        grew: Grew::new(),
        repaired: if kind == JobKind::Desk { before.broken.clone() } else { Vec::new() },
        changed_not_read: if matches!(kind, JobKind::Desk | JobKind::Import) { files::changed(&list, &before, &after) } else { Vec::new() },
        deleted_places,
        not_in_index,
        receipt,
    })
}
