use crate::{Checked, JobKind, JobState, Key, ReceiptView, Rules, Vals, is_hex, vals_fit};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Power {
    On,
    StopAsked,
    Stopped,
    Starting,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct JobInSnapshot {
    pub id: String,
    pub kind: JobKind,
    pub state: JobState,
    pub state_version: u32,
    /// 0 = next.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub queue_position: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub receipt: Option<ReceiptView>,
    /// `Some(true)` instead of a receipt that does not fit into a message. Nobody can tell from it what is in the file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub receipt_too_large: Option<bool>,
    /// The entry that an undo takes back, also where the receipt is not there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_job_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ScreenRow {
    pub row: u8,
    /// 80 letters, base64.
    pub cells: String,
    /// 80 colours, base64.
    pub colours: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BoxPhase {
    Started,
    Matched,
    Changed,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RecordOp {
    Upsert,
    Delete,
    /// The record changed and does not fit into a message, so what a page knew of it is old.
    TooLarge,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Holder {
    Driver,
    Person,
}

/// What one event says. `problems` holds the rules that depend on more than one field.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum Said {
    /// First after every connect.
    Snapshot {
        head_rev: u32,
        event_no: u32,
        rights_version: u32,
        power: Power,
        paused: bool,
        jobs: Vec<JobInSnapshot>,
    },
    /// Full: rows, cols, cells, colours, table. Part: base_frame and changed.
    Screen {
        full: bool,
        frame: u32,
        cursor: (u8, u8),
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rows: Option<u8>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cols: Option<u8>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cells: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        colours: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        table: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        base_frame: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        changed: Option<Vec<ScreenRow>>,
    },
    Box {
        job_id: String,
        key: String,
        phase: BoxPhase,
    },
    Job {
        id: String,
        kind: JobKind,
        state: JobState,
        state_version: u32,
        head_rev: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        queue_position: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        receipt: Option<Box<ReceiptView>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        receipt_too_large: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        target_job_id: Option<String>,
    },
    /// Hidden fields never travel here.
    Record {
        op: RecordOp,
        rev: u32,
        form_id: String,
        /// Left out, with the version, when not even the key fits into the message. Then every record of the form that a page knew is old.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        key: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        row_version: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        hash: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        values: Option<Vals>,
    },
    /// Bytes that just changed in a file.
    Bytes {
        file: String,
        at: u32,
        hex: String,
    },
    Power {
        state: Power,
    },
    /// The lease goes only to its holder.
    Keyboard {
        holder: Holder,
        mine: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        job_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        lease: Option<u32>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        until: Option<String>,
    },
    Line {
        paused: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        reason: Option<String>,
    },
    /// The answer to a page's `here`.
    Here,
}

/// Everything the machine tells a page. `seq` counts per connection. A gap asks for a new snapshot.
/// An older fence is ignored. After every snapshot come one full screen, one keyboard event, and the box
/// events of the running job so far. Screens and bytes go only to a page whose door says it sees everything.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveEvent {
    pub shop_id: String,
    pub fence: u32,
    pub seq: u32,
    #[serde(flatten)]
    pub said: Said,
}

/// How many bytes a base64 text holds. None when it is not base64.
pub fn base64_len(s: &str) -> Option<usize> {
    let body = s.trim_end_matches('=');
    let pad = s.len() - body.len();
    let ok = s.len().is_multiple_of(4) && pad <= 2 && body.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'+' || b == b'/');
    ok.then(|| s.len() / 4 * 3 - pad)
}

/// The one list of what a job carries in each state, for a picture, an answer and a message. Only an answer proves, so only `JobAnswer` asks for the receipt of a saved job. `docs/plan/CONTRACT.md`, "What a state carries".
#[allow(clippy::too_many_arguments)]
fn job_rules(
    r: &mut Rules,
    id: &str,
    kind: JobKind,
    state: JobState,
    place: Option<u32>,
    reason: Option<&String>,
    receipt: Option<&ReceiptView>,
    too_large: Option<bool>,
    target: Option<&String>,
) {
    r.reason(reason)
        .need(state != JobState::Saved || reason.is_none(), "nothing went wrong, so there is no reason")
        .need(too_large.is_none_or(|yes| yes && receipt.is_none() && !state.is_open()), "it has its receipt, or the receipt was too large")
        .need(!state.is_open() || receipt.is_none(), "an open job has no receipt")
        .need((state == JobState::Waiting) == place.is_some(), "a waiting job, and no other one, has its place in line");
    if let Some(v) = receipt {
        r.need(v.job_id == id && v.kind == kind, "receipt belongs to another job or kind").also(v.problems());
    }
    if let Some(target) = target {
        let same = receipt.is_none_or(|v| v.target_job_id.as_ref() == Some(target));
        r.uuid(target).need(kind == JobKind::Undo && same, "only an undo has a target, and it has one");
    }
}

impl Checked for JobInSnapshot {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.id).need(self.state_version > 0, "versions start at 1");
        job_rules(
            &mut r,
            &self.id,
            self.kind,
            self.state,
            self.queue_position,
            self.reason.as_ref(),
            self.receipt.as_ref(),
            self.receipt_too_large,
            self.target_job_id.as_ref(),
        );
        r.done()
    }
}

impl Checked for LiveEvent {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.shop_id).need(self.fence > 0 && self.seq > 0, "fence and seq start at 1");
        if let Said::Screen { cursor, .. } = &self.said {
            r.need(cursor.0 < 50 && cursor.1 < 80, "the cursor is off the screen");
        }
        match &self.said {
            Said::Snapshot { jobs, head_rev, rights_version, .. } => {
                let open = jobs.iter().filter(|j| j.state.is_open()).count();
                r.need(*rights_version > 0, "rights versions start at 1")
                    .need(open <= 61 && jobs.len() - open <= 50, "at most 61 open jobs and 50 settled ones");
                for j in jobs {
                    r.need(j.receipt.as_ref().is_none_or(|v| v.rev <= *head_rev), "a receipt from after the head");
                    r.also(j.problems());
                }
            }
            Said::Screen { full: true, frame, rows, cols, cells, colours, table, base_frame, changed, .. } => {
                let want = usize::from(rows.unwrap_or(0)) * 80;
                r.need(*frame > 0, "frames start at 1")
                    .need(matches!(rows, Some(25 | 43 | 50)) && *cols == Some(80), "a screen has 25, 43 or 50 rows of 80")
                    .need(
                        cells.as_deref().and_then(base64_len) == Some(want) && colours.as_deref().and_then(base64_len) == Some(want),
                        "a full screen has all its cells and colours",
                    )
                    .need(table.as_ref().is_some_and(|t| !t.is_empty()), "a screen names its letter table")
                    .need(base_frame.is_none() && changed.is_none(), "a full screen builds on nothing");
            }
            Said::Screen { full: false, frame, base_frame, changed, rows, cols, cells, colours, table, .. } => {
                r.need(base_frame.is_some_and(|b| b > 0 && b < *frame), "a frame comes after the one it builds on")
                    .need(
                        rows.is_none() && cols.is_none() && cells.is_none() && colours.is_none() && table.is_none(),
                        "a part of a screen holds only its rows",
                    )
                    .need(
                        changed.as_ref().is_some_and(|c| {
                            c.iter().all(|x| x.row < 50 && base64_len(&x.cells) == Some(80) && base64_len(&x.colours) == Some(80))
                        }),
                        "a changed row has 80 cells and 80 colours",
                    );
            }
            Said::Box { job_id, key, .. } => {
                r.uuid(job_id).field_key(key);
            }
            Said::Job { id, kind, state, state_version, queue_position, reason, receipt, receipt_too_large, target_job_id, head_rev } => {
                r.uuid(id)
                    .need(*state_version > 0, "versions start at 1")
                    .need(receipt.as_ref().is_none_or(|v| v.rev <= *head_rev), "a receipt from after the head");
                job_rules(
                    &mut r,
                    id,
                    *kind,
                    *state,
                    *queue_position,
                    reason.as_ref(),
                    receipt.as_deref(),
                    *receipt_too_large,
                    target_job_id.as_ref(),
                );
            }
            Said::Record { op, rev, form_id, key, row_version, hash, values } => {
                let whole_form = *op == RecordOp::TooLarge && key.is_none() && row_version.is_none();
                r.id(form_id)
                    .need(*rev > 0 && *row_version != Some(0), "versions start at 1")
                    .need(whole_form || (key.is_some() && row_version.is_some()), "which record, and which version of it")
                    .need(values.as_ref().is_none_or(vals_fit), "too many fields, or one too long");
                if let Some(hash) = hash {
                    r.sha(hash);
                }
                let has = hash.is_some() && values.is_some();
                let none = hash.is_none() && values.is_none();
                r.need(if *op == RecordOp::Upsert { has } else { none }, "a new record has its values, any other word about one has none");
            }
            Said::Bytes { file, hex, .. } => {
                r.need(!file.is_empty() && is_hex(hex), "bytes are lower-case hex");
            }
            Said::Keyboard { holder, mine, job_id, lease, until } => {
                let ok = match (holder, mine) {
                    (Holder::Driver, false) => job_id.is_none() && lease.is_none() && until.is_none(),
                    (Holder::Driver, true) => false,
                    (Holder::Person, false) => job_id.is_none() && lease.is_none() && until.is_some(),
                    (Holder::Person, true) => job_id.is_some() && lease.is_some() && until.is_some(),
                };
                r.need(ok, "the lease goes only to its holder").need(*lease != Some(0), "leases start at 1");
                if let Some(id) = job_id {
                    r.uuid(id);
                }
                if let Some(until) = until {
                    r.moment(until);
                }
            }
            Said::Line { reason, .. } => {
                r.reason(reason.as_ref());
            }
            Said::Power { .. } | Said::Here => {}
        }
        r.done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "t", rename_all = "snake_case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum ClientMessage {
    /// A job is waiting.
    Look,
    /// After a gap in seq.
    NeedSnapshot,
    NeedFullScreen,
    GiveKeyboard {
        job_id: String,
        lease: u32,
    },
    /// `n` counts the presses of this lease, so a repeated message types once.
    Press {
        job_id: String,
        lease: u32,
        n: u32,
        press: Key,
    },
    Learn {
        program_id: String,
    },
    /// Every 20 s while the page is on the screen. It keeps the socket open and the machine awake.
    Here,
}
impl Checked for ClientMessage {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        match self {
            Self::GiveKeyboard { job_id, lease } => {
                r.uuid(job_id).need(*lease > 0, "leases start at 1");
            }
            Self::Learn { program_id } => {
                r.id(program_id);
            }
            Self::Press { job_id, lease, press, n } => {
                r.need(*n > 0 && *lease > 0, "presses and leases count from 1").uuid(job_id).also(press.problems());
            }
            Self::Look | Self::NeedSnapshot | Self::NeedFullScreen | Self::Here => {}
        }
        r.done()
    }
}
