//! Compare a frozen save with the database request and independent copies.
mod files;
mod index_key;
mod indexes;
mod keys;
mod own;
mod records;
mod rows;
mod typed;
mod undo;
mod unread;
mod values;
pub use own::{DAY_UNKNOWN, HEAD_KEPT, MachineDays};
pub use records::{FormRecord, Record, Records, records};
pub use undo::Undoes;
pub use unread::undated;
pub use values::{display, fits};

use contract::{BookSource, Checked, Diff, Field, FormMap, Job, JobKind, Place, Proof, ReceiptDraft, Vals};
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
    pub row_changes: rows::Changes,
    /// The same rows by the fields of the form. For the server only, because hidden fields are in here too.
    pub records: Records,
    /// The row that this entry wrote into each table that the map does not describe. Keep it: an undo needs it as
    /// `undoes.otherRows`, and it is the only proof that such a row belongs to this entry.
    pub other_rows: OtherRows,
    /// What this entry added to the length of each file that is no described table. Keep it with `otherRows`, as `undoes.grew`.
    pub grew: Grew,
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
/// Every rule but the one about days. An answer of this function is no reason to keep a book.
pub fn check_but_the_days(input: &Input, parent: &BookSource, new: &BookSource) -> Result<(), Vec<Reason>> {
    verify(input, parent, new, None, false).map(drop).map_err(|e| vec![e])
}

fn verify(i: &Input, parent: &BookSource, new: &BookSource, target: Option<&Files>, days: bool) -> Result<Answer, Reason> {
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
    let before = rows::read(parent)?;
    let after = rows::read(new)?;
    records::boxes_fit(map, rows::table(&after, &map.file)?)?;
    let (diff, row_changes) = if job.kind() == JobKind::Undo {
        undo::changes(i, parent, &before, &after, target)?
    } else {
        rows::changes(&before, &after, map, bulk)?
    };
    // At the desk a person may change any table of the program, and a book from outside is a new book.
    let other_rows = match job.kind() {
        JobKind::Add | JobKind::Edit | JobKind::Undo => unread::check(i, parent, new, target)?,
        _ => OtherRows::new(),
    };
    let grew = if job.kind() == JobKind::Add { files::grew(parent, new) } else { Grew::new() };
    // The receipt says that every other row stayed the same. So a date or a counter that the program moves
    // by itself is only allowed in the row of this entry, or in a table of its own.
    if !bulk {
        let own = diff.changed.first().map(|r| &r.key);
        if row_changes.changed.iter().any(|r| r.file == map.file && Some(&r.key) != own) {
            return Err(reason("rows", &map.file, "another row changed"));
        }
    }
    if job.kind() != JobKind::Restore {
        files::check(i, parent, new)?;
    }
    // A restore gives back bytes that were accepted once.
    let by_program = matches!(job.kind(), JobKind::Desk | JobKind::Undo);
    if bulk && job.kind() != JobKind::Restore {
        if let Some(r) = book::whole_book(by_program.then_some(&before), &after).first() {
            return Err(reason("side", &r.file, &r.why));
        }
        for (table, spec) in before.tables.iter().zip(&parent.tables) {
            let added = row_changes.added.iter().filter(|r| r.file == table.file).map(|r| r.key.as_str());
            let key = keys::column(table, &spec.key_column)?;
            keys::distinct(table, key, added)?;
            for change in row_changes.added.iter().chain(&row_changes.changed).filter(|r| r.file == table.file) {
                keys::brought(key, map, by_program, change)?;
            }
        }
    }
    let unchanged = diff.rows_before.saturating_sub((row_changes.changed.len() + row_changes.deleted.len()) as u32);
    let proof = if bulk { row_changes.proof(job)? } else { typed::proof(i, &before, &after, &diff)? };
    if job.kind() != JobKind::Restore {
        indexes::check(&before, &after, map, matches!(job.kind(), JobKind::Desk | JobKind::Import))?;
    }
    // A book from outside carries the days of another computer, and a restore gives back days that were accepted once.
    if !matches!(job.kind(), JobKind::Restore | JobKind::Import) {
        if days {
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
    Ok(Answer {
        kind: job.kind(),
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
        grew,
        receipt,
    })
}
