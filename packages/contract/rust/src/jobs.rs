use crate::{Checked, JobInSnapshot, Rules, Vals, is_hex, vals_fit};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobState {
    Waiting,
    Typing,
    Checking,
    Saved,
    Refused,
    Conflict,
    Unsure,
    SetAside,
    Undone,
    /// It left the line before its turn, so nothing was typed.
    Dropped,
}
impl JobState {
    /// The line is held by a job in one of these.
    pub fn is_active(self) -> bool {
        matches!(self, Self::Typing | Self::Checking)
    }
    /// Nothing is decided yet. Such an entry carries no receipt and no value, so a picture has room for all of them.
    pub fn is_open(self) -> bool {
        self == Self::Waiting || self.is_active()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Place {
    Cloud,
    OldPc,
    Practice,
}
/// Where the driver runs. In `OldPc` it never asks for a file check.
pub type Mode = Place;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobKind {
    Add,
    Edit,
    Desk,
    Undo,
    Restore,
    Import,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EditsRow {
    pub key: String,
    pub row_version: u32,
    pub seen_hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Draft {
    pub id: String,
    pub version: u32,
}

macro_rules! job {
    ($($kind:ident { $($(#[$m:meta])* $f:ident : $t:ty),* $(,)? }),* $(,)?) => {
        /// One entry. It never changes after the tap.
        #[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase", deny_unknown_fields)]
        pub enum Job {
            $($kind { id: String, device_id: String, shop_id: String, place: Place, place_version: u32, $($(#[$m])* $f: $t),* }),*
        }
        impl Job {
            pub fn id(&self) -> &str { match self { $(Self::$kind { id, .. } => id),* } }
            pub fn device_id(&self) -> &str { match self { $(Self::$kind { device_id, .. } => device_id),* } }
            pub fn shop_id(&self) -> &str { match self { $(Self::$kind { shop_id, .. } => shop_id),* } }
            pub fn place(&self) -> Place { match self { $(Self::$kind { place, .. } => *place),* } }
            pub fn place_version(&self) -> u32 { match self { $(Self::$kind { place_version, .. } => *place_version),* } }
            pub fn kind(&self) -> JobKind { match self { $(Self::$kind { .. } => JobKind::$kind),* } }
        }
    };
}

job! {
    Add { form_id: String, form_version: u32, values: Vals, #[serde(default, skip_serializing_if = "Option::is_none")] draft: Option<Draft> },
    Edit { form_id: String, form_version: u32, values: Vals, #[serde(default, skip_serializing_if = "Option::is_none")] draft: Option<Draft>, edits_row: EditsRow },
    Desk { session_id: String },
    Undo { target_job_id: String, expected_head: u32, preview_id: String },
    Restore { target_rev: u32, expected_head: u32 },
    Import { upload_sha: String, expected_head: u32 },
}

impl Job {
    /// The values to type, for an add or an edit.
    pub fn values(&self) -> Option<&Vals> {
        match self {
            Self::Add { values, .. } | Self::Edit { values, .. } => Some(values),
            _ => None,
        }
    }
}

impl Checked for Job {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(self.id())
            .uuid(self.device_id())
            .uuid(self.shop_id())
            .need(self.place_version() > 0, "versions start at 1")
            .need(self.values().is_none_or(vals_fit), "too many fields, or one too long");
        if let Self::Add { draft: Some(d), .. } | Self::Edit { draft: Some(d), .. } = self {
            r.uuid(&d.id).need(d.version > 0, "draft versions start at 1");
        }
        match self {
            Self::Add { form_id, form_version, .. } => {
                r.id(form_id).need(*form_version > 0, "versions start at 1");
            }
            Self::Edit { form_id, form_version, edits_row, values, .. } => {
                r.id(form_id).need(!values.is_empty(), "an edit holds at least one box");
                r.need(!edits_row.key.is_empty(), "an edit needs a row key");
                r.need(*form_version > 0 && edits_row.row_version > 0, "versions start at 1").sha(&edits_row.seen_hash);
            }
            Self::Undo { target_job_id, preview_id, .. } => {
                r.uuid(target_job_id).uuid(preview_id);
            }
            Self::Import { upload_sha, .. } => {
                r.sha(upload_sha);
            }
            Self::Desk { session_id, .. } => {
                r.id(session_id);
            }
            Self::Restore { .. } => {}
        }
        r.done()
    }
}

macro_rules! placed {
    ($name:ident, $place:ident, $why:literal, $doc:literal) => {
        #[doc = $doc]
        #[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(transparent)]
        pub struct $name(pub Job);
        impl Checked for $name {
            fn problems(&self) -> Vec<String> {
                Rules::new().need(self.0.place() == Place::$place, $why).also(self.0.problems()).done()
            }
        }
    };
}
placed!(
    CloudJob,
    Cloud,
    "this job does not belong on AWS",
    "Every job of a shop in the cloud. Of these `add_job` takes an add or an edit, and the database makes the others itself."
);
placed!(PracticeJob, Practice, "this is not a practice job", "Never leaves the browser.");
placed!(OldPcJob, OldPc, "this is not a job for the old computer", "Typed on a real old computer by a phone. Never sent to AWS.");

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Typed {
    pub file: String,
    pub changed_row_key: String,
    pub file_row_key: String,
    pub screen_row_key: String,
    /// As the file must hold it: capitals, pattern and letters already applied and approved.
    pub asked: Vals,
    /// What the reopened screen showed, with the box's read-back rule taken off. A field of `not_seen_on_screen` is not here.
    pub screen_readback: Vals,
    /// What the file holds, without the spaces that fill the column.
    pub found: Vals,
    /// Bytes as hex.
    pub asked_bytes: Vals,
    pub found_bytes: Vals,
    /// Fields that the old screen could not show.
    pub not_seen_on_screen: Vec<String>,
    pub reopened_same: bool,
    pub rows_before: u32,
    pub rows_after: u32,
}
impl Typed {
    fn problems(&self, more: u32) -> Vec<String> {
        let mut r = Rules::new();
        r.need(self.reopened_same, "it was not opened again and found the same")
            .need(
                self.changed_row_key == self.file_row_key && self.file_row_key == self.screen_row_key,
                "the three row keys are not the same row",
            )
            .need(!self.changed_row_key.is_empty(), "it names the row that changed")
            .need(!self.asked.is_empty(), "nothing was asked")
            .need(!self.file.is_empty(), "which file")
            .need(self.rows_after == self.rows_before + more, "the number of rows is wrong");
        for (name, part) in [("found", &self.found), ("askedBytes", &self.asked_bytes), ("foundBytes", &self.found_bytes)] {
            r.need(part.keys().eq(self.asked.keys()), &format!("{name} does not hold exactly the fields that were asked"));
        }
        r.need(self.not_seen_on_screen.iter().all(|k| self.asked.contains_key(k)), "a hidden field nobody asked for")
            .need(self.screen_readback.keys().all(|k| self.asked.contains_key(k)), "the screen shows a field nobody asked for")
            .need(
                self.asked.iter().all(|(k, v)| self.screen_readback.get(k) == (!self.not_seen_on_screen.contains(k)).then_some(v)),
                "the screen shows what was asked, and nothing for a field that it could not show",
            )
            .need(
                self.asked.iter().all(|(k, v)| v.is_empty() || self.asked_bytes.get(k) != Some(&String::new())),
                "a value without its bytes",
            )
            .need([&self.asked, &self.screen_readback, &self.found].into_iter().all(vals_fit), "too many fields, or one too long")
            .need(self.asked == self.found, "the file holds something else")
            .need(self.asked_bytes == self.found_bytes, "the bytes are not the same")
            .need(self.asked_bytes.values().chain(self.found_bytes.values()).all(|h| is_hex(h)), "bytes are lower-case hex");
        r.done()
    }
}

/// What a kind of job proved.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum Proof {
    Add {
        #[serde(flatten)]
        typed: Typed,
        old_rows_same: bool,
    },
    Edit {
        #[serde(flatten)]
        typed: Typed,
        other_rows_same: bool,
    },
    Undo {
        gone_row_key: String,
        later_jobs_same: bool,
    },
    Restore {
        same_as_rev: u32,
    },
    Desk {
        changed_row_keys: Vec<String>,
    },
    Import {
        changed_row_keys: Vec<String>,
        new_place_version: u32,
    },
}
impl Checked for Proof {
    fn problems(&self) -> Vec<String> {
        match self {
            Self::Add { typed, old_rows_same } => Rules::new().need(*old_rows_same, "an old row changed").also(typed.problems(1)).done(),
            Self::Edit { typed, other_rows_same } => {
                Rules::new().need(*other_rows_same, "another row changed").also(typed.problems(0)).done()
            }
            Self::Undo { gone_row_key, later_jobs_same } => {
                Rules::new().need(!gone_row_key.is_empty() && *later_jobs_same, "an undo keeps every later job").done()
            }
            Self::Import { new_place_version, .. } => Rules::new().need(*new_place_version > 1, "a move raises the place version").done(),
            Self::Restore { .. } | Self::Desk { .. } => Vec::new(),
        }
    }
}

/// From the runner. It has no revision, because the database gives it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptDraft {
    pub job_id: String,
    pub place: Place,
    pub parent_rev: u32,
    pub sha: String,
    pub ms: u32,
    pub other_files_changed: Vec<String>,
    #[serde(flatten)]
    pub proof: Proof,
}
impl Checked for ReceiptDraft {
    fn problems(&self) -> Vec<String> {
        Rules::new().uuid(&self.job_id).sha(&self.sha).also(self.proof.problems()).done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Receipt {
    pub shop_id: String,
    pub rev: u32,
    #[serde(flatten)]
    pub draft: ReceiptDraft,
}
impl Checked for Receipt {
    fn problems(&self) -> Vec<String> {
        Rules::new()
            .uuid(&self.shop_id)
            .need(self.rev > self.draft.parent_rev, "a revision comes after its parent")
            .also(self.draft.problems())
            .done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ViewField {
    pub key: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asked: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shown: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub found: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_seen_on_screen: Option<bool>,
}

/// What a visitor may see. Never used as proof. An add and an edit name the record that changed.
/// An undo names the entry it took back, the record that is gone and its file. A restore names the revision that the book is equal to now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReceiptView {
    pub job_id: String,
    /// Where it was typed. A practice receipt is never called saved.
    pub place: Place,
    pub kind: JobKind,
    pub rev: u32,
    pub device: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub changed_row_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_job_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gone_row_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub later_jobs_same: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub same_as_rev: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rows_before: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rows_after: Option<u32>,
    pub ms: u32,
    pub fields: Vec<ViewField>,
    /// An edit that changed a box which this person may not see. Never `Some(false)`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub restricted: Option<bool>,
    /// The boxes of this entry that this person may not see. Nobody has to guess why a box is missing.
    pub hidden: Vec<String>,
    /// A note and no proof: it never makes an entry Saved and never takes that away. Never an empty list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_in_index: Option<Vec<NotInIndex>>,
    /// How many more this person may know of. Only after a full list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_in_index_more: Option<u32>,
}

/// The old program lists a name only once in this index, and it lists the record `same_as`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct NotInIndex {
    pub file: String,
    pub key: String,
    pub index: String,
    pub same_as: String,
}
impl Checked for ReceiptView {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.job_id)
            .need(self.rev > 0, "revisions start at 1")
            .need(self.device.chars().count() <= 80, "the name of a device is too long");
        for field in &self.fields {
            r.field_key(&field.key);
        }
        for key in &self.hidden {
            r.field_key(key);
        }
        let mut once = BTreeSet::new();
        r.need(self.fields.iter().map(|f| &f.key).chain(&self.hidden).all(|k| once.insert(k)), "a box is there once, or hidden once");
        let named = |key: &Option<String>| key.as_ref().is_some_and(|k| !k.is_empty());
        let typed = matches!(self.kind, JobKind::Add | JobKind::Edit);
        // Only the camera in front of a shop's own old computer sees less.
        let whole = typed && self.place != Place::OldPc;
        let part = self.restricted == Some(true);
        let more = u32::from(self.kind == JobKind::Add);
        r.need(
            !whole || (self.rows_before.is_some() && self.rows_after == self.rows_before.map(|n| n + more)),
            "an add makes one row more, and an edit none",
        )
        .need(!whole || !self.fields.is_empty() || part, "it shows a box of the entry")
        .need(!whole || self.kind != JobKind::Edit || self.hidden.is_empty() || part, "a change of a hidden box says that a part is hidden")
        .need(
            self.fields.iter().all(|f| f.not_seen_on_screen != Some(true) || f.shown.is_none()),
            "the screen could not show it, so it has no value",
        );
        match typed {
            true => r.need(named(&self.changed_row_key) || (!whole && self.changed_row_key.is_none()), "it names the record that changed"),
            false => r.need(self.changed_row_key.is_none(), "only an add or an edit changes one record"),
        };
        let needs_file = self.kind == JobKind::Undo || whole;
        r.need(self.file.as_ref().map_or(!needs_file, |f| !f.is_empty()), "it names the file")
            .need(
                self.same_as_rev.is_some() == (self.kind == JobKind::Restore),
                "a restore, and nothing else, names the revision that it is equal to",
            )
            .need(self.same_as_rev.is_none_or(|rev| rev < self.rev), "a restore is equal to an older revision");
        r.need(
            self.restricted.is_none() || (self.restricted == Some(true) && self.kind == JobKind::Edit),
            "only an edit can change a part that this person cannot see",
        );
        let full = self.not_in_index.as_ref().is_some_and(|notes| notes.len() == 20);
        r.need(self.not_in_index_more.is_none_or(|more| more > 0 && full), "more only after a full list");
        if let Some(notes) = &self.not_in_index {
            let mut once = BTreeSet::new();
            r.need(!notes.is_empty() && notes.len() <= 20, "one note to 20, or no list")
                .need(self.kind != JobKind::Restore, "a restore has no note about an index")
                .need(
                    notes.iter().all(|n| [&n.file, &n.key, &n.index, &n.same_as].iter().all(|t| !t.is_empty())),
                    "a note with an empty name",
                )
                .need(
                    notes.iter().all(|n| n.key != n.same_as && (self.kind != JobKind::Undo || Some(&n.key) != self.gone_row_key.as_ref())),
                    "the note names two records, and the first is in the book",
                )
                .need(notes.iter().all(|n| once.insert((&n.file, &n.key, &n.index))), "one note for a record and an index");
        }
        if self.kind == JobKind::Undo {
            r.uuid(self.target_job_id.as_deref().unwrap_or_default())
                .need(
                    named(&self.gone_row_key) && self.later_jobs_same == Some(true),
                    "an undo names the record that is gone, and the later ones are the same",
                )
                .need(self.fields.is_empty() && self.hidden.is_empty(), "an undo shows no box and names none")
                .need(self.rows_before.is_some() && self.rows_before == self.rows_after.map(|n| n + 1), "an undo leaves one row less");
        } else {
            r.need(
                self.target_job_id.is_none() && self.gone_row_key.is_none() && self.later_jobs_same.is_none(),
                "only an undo takes something back",
            );
        }
        r.done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
/// One record as it stands in the head book.
pub struct RecordRow {
    /// The revision that last changed it.
    pub rev: u32,
    pub form_id: String,
    pub key: String,
    pub row_version: u32,
    pub hash: String,
    pub values: Vals,
    pub copy: String,
}
impl Checked for RecordRow {
    fn problems(&self) -> Vec<String> {
        Rules::new()
            .need(self.row_version > 0, "row versions start at 1")
            .id(&self.form_id)
            .need(!self.key.is_empty(), "a record has a key")
            .need(vals_fit(&self.values), "too many fields, or one too long")
            .sha(&self.hash)
            .sha(&self.copy)
            .done()
    }
}

/// How every database function gives back a job: with its shop, with the draft it was made from, and with the rights of the person who asks.
/// `rights_version` goes up when what this person may see or do changes. Then no value that was read before is kept. The highest `state_version`,
/// the state and a contradiction between two words about it stay.
/// When two phones send one draft, both get the one job that was accepted, so its id can be the other phone's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobAnswer {
    pub shop_id: String,
    pub rights_version: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draft_id: Option<String>,
    #[serde(flatten)]
    pub job: JobInSnapshot,
}
impl Checked for JobAnswer {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.shop_id).need(self.rights_version > 0, "rights versions start at 1").also(self.job.problems());
        if let Some(draft) = &self.draft_id {
            r.uuid(draft);
        }
        r.done()
    }
}

macro_rules! shop_call {
    ($(#[$m:meta])* $name:ident { $($field:ident : $ty:ty),* $(,)? }, $problems:expr) => {
        $(#[$m])*
        #[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
        #[serde(deny_unknown_fields)]
        pub struct $name {
            /// Every function takes the shop, and every client of ours always sends it. Only somebody with one shop may leave it out.
            #[serde(default, skip_serializing_if = "Option::is_none")]
            pub shop_id: Option<String>,
            $(pub $field: $ty,)*
        }
        impl Checked for $name {
            fn problems(&self) -> Vec<String> {
                let mut rules = Rules::new();
                if let Some(shop) = &self.shop_id {
                    rules.uuid(shop);
                }
                let more: fn(&Self, &mut Rules) = $problems;
                more(self, &mut rules);
                rules.done()
            }
        }
    };
}

shop_call!(AddJob { job: CloudJob }, |c, r| {
    r.need(c.shop_id.as_deref().is_none_or(|shop| shop == c.job.0.shop_id()), "the job of another shop")
        .need(
            matches!(c.job.0.kind(), JobKind::Add | JobKind::Edit),
            "add_job takes an add or an edit. Every other kind has its own function",
        )
        .also(c.job.problems());
});
shop_call!(ReadJob { job_id: String }, |c, r| {
    r.uuid(&c.job_id);
});
shop_call!(FindRecords { form_id: String, query: String }, |c, r| {
    r.id(&c.form_id).need(c.query.chars().count() <= 2000, "a question of 2000 letters at most");
});
shop_call!(KeepMine { request_id: String, job_id: String, row_version: u32, seen_hash: String }, |c, r| {
    r.uuid(&c.request_id).uuid(&c.job_id).need(c.row_version > 0, "versions start at 1").sha(&c.seen_hash);
});
shop_call!(TakeKeyboard { request_id: String }, |c, r| {
    r.uuid(&c.request_id);
});
shop_call!(PreviewUndo { target_job_id: String, expected_head: u32 }, |c, r| {
    r.uuid(&c.target_job_id);
});
shop_call!(RequestUndo { request_id: String, preview_id: String }, |c, r| {
    r.uuid(&c.request_id).uuid(&c.preview_id);
});
shop_call!(RestoreCopy { request_id: String, rev: u32, expected_head: u32 }, |c, r| {
    r.uuid(&c.request_id);
});
shop_call!(PauseLine { reason: String }, |c, r| {
    r.reason(Some(&c.reason));
});
shop_call!(ResumeLine {}, |_, _| {});
