use crate::{Checked, Rules, Vals, is_hex, vals_fit};
use serde::{Deserialize, Serialize};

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
            Self::Add { form_version, .. } => {
                r.need(*form_version > 0, "versions start at 1");
            }
            Self::Edit { form_version, edits_row, .. } => {
                r.need(!edits_row.key.is_empty(), "an edit needs a row key");
                r.need(*form_version > 0 && edits_row.row_version > 0, "versions start at 1").sha(&edits_row.seen_hash);
            }
            Self::Undo { target_job_id, preview_id, .. } => {
                r.uuid(target_job_id).uuid(preview_id);
            }
            Self::Import { upload_sha, .. } => {
                r.sha(upload_sha);
            }
            Self::Desk { .. } | Self::Restore { .. } => {}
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
placed!(CloudJob, Cloud, "this job does not belong on AWS", "The only kind the database takes.");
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
    /// What the reopened screen showed, with the box's read-back rule taken off.
    pub screen_readback: Vals,
    /// What the file holds, without the spaces that fill the column.
    pub found: Vals,
    /// Bytes as hex.
    pub asked_bytes: Vals,
    pub found_bytes: Vals,
    /// Fields with a character the old screen hides.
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
            .need(!self.asked.is_empty(), "nothing was asked")
            .need(self.rows_after == self.rows_before + more, "the number of rows is wrong");
        for (name, part) in [
            ("screenReadback", &self.screen_readback),
            ("found", &self.found),
            ("askedBytes", &self.asked_bytes),
            ("foundBytes", &self.found_bytes),
        ] {
            r.need(part.keys().eq(self.asked.keys()), &format!("{name} does not hold exactly the fields that were asked"));
        }
        let hidden = |k: &String| self.not_seen_on_screen.contains(k);
        r.need(self.not_seen_on_screen.iter().all(|k| self.asked.contains_key(k)), "a hidden field nobody asked for")
            .need(
                self.asked.iter().all(|(k, v)| hidden(k) || self.screen_readback.get(k).is_none_or(|s| s == v)),
                "the screen shows something else",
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

/// What a visitor may see. Never used as proof.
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
    pub rows_before: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rows_after: Option<u32>,
    pub ms: u32,
    pub fields: Vec<ViewField>,
    /// True when fields were taken out for this role.
    pub hidden: bool,
}
impl Checked for ReceiptView {
    fn problems(&self) -> Vec<String> {
        Rules::new().uuid(&self.job_id).need(self.rev > 0, "revisions start at 1").done()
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
            .need(vals_fit(&self.values), "too many fields, or one too long")
            .sha(&self.hash)
            .sha(&self.copy)
            .done()
    }
}

// A missing shop can be inferred for a caller with one shop. Explicit null is invalid.
fn supplied_shop<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    String::deserialize(d).map(Some)
}

macro_rules! shop_call {
    ($name:ident { $($field:ident : $ty:ty),* } $(, $id:ident)?) => {
        #[derive(Debug, Serialize, Deserialize)]
        #[serde(deny_unknown_fields)]
        pub struct $name {
            #[serde(default, deserialize_with = "supplied_shop", skip_serializing_if = "Option::is_none")]
            pub shop_id: Option<String>,
            $(pub $field: $ty,)*
        }
        impl Checked for $name {
            fn problems(&self) -> Vec<String> {
                let mut rules = Rules::new();
                if let Some(shop) = &self.shop_id {
                    rules.uuid(shop);
                }
                $(rules.uuid(&self.$id);)?
                rules.done()
            }
        }
    };
}

shop_call!(TakeKeyboard { request_id: String }, request_id);
shop_call!(RestoreCopy { request_id: String, rev: u32, expected_head: u32 }, request_id);
shop_call!(PreviewUndo { target_job_id: String, expected_head: u32 }, target_job_id);
shop_call!(PauseLine { reason: String });
shop_call!(ResumeLine {});
