//! What the door, the wake call and the preview of an undo say. The three types around the power cut are in TypeScript alone, because only the web page uses them.

use crate::{Checked, Rules, Vals, is_address, vals_fit};
use serde::{Deserialize, Serialize};

fn credential(r: &mut Rules, text: &str) {
    r.need((20..=200).contains(&text.chars().count()), "a credential has 20 to 200 letters");
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DoorRequest {
    pub contract: u32,
    pub shop_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub guest_credential: Option<String>,
}
impl Checked for DoorRequest {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.shop_id).need(self.contract > 0, "versions start at 1");
        if let Some(text) = &self.guest_credential {
            credential(&mut r, text);
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Sees {
    Everything,
    /// A field is hidden from this role, so the page gets no screen and no bytes.
    NoScreen,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WaitingFor {
    Database,
    Machine,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PracticeReason {
    Full,
    Off,
}

/// 200 aws or old_pc, 202 starting or wait, 426 old_app, 503 practice. 410 a shop that ended, and the same for one that is not yours or not there.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "source", rename_all = "snake_case", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum DoorAnswer {
    Aws {
        url: String,
        token: String,
        port: u32,
        sees: Sees,
        ends_at: String,
        /// The one of the person who asked. An open door with it confirms that this person may see the shop, and without it it confirms nothing.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        rights_version: Option<u32>,
    },
    Starting {
        waiting_for: WaitingFor,
        retry_after_seconds: u32,
    },
    /// A real shop: its jobs stay in line.
    Wait {
        retry_after_seconds: u32,
    },
    /// Guests only.
    Practice {
        reason: PracticeReason,
    },
    /// This shop types on its own old computer.
    OldPc {},
    /// The page or app is too old: ask the person to update.
    OldApp {},
}
impl Checked for DoorAnswer {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        match self {
            Self::Aws { url, token, port, ends_at, rights_version, .. } => {
                r.need(is_address(url, &["wss://"]), "an address that begins with wss://")
                    .need(!token.is_empty(), "the key is missing")
                    .need(*port == 8080, "the key opens port 8080 and no other")
                    .need(*rights_version != Some(0), "rights versions start at 1")
                    .moment(ends_at);
            }
            Self::Starting { retry_after_seconds, .. } | Self::Wait { retry_after_seconds } => {
                r.need(*retry_after_seconds > 0, "one second at least");
            }
            Self::Practice { .. } | Self::OldPc {} | Self::OldApp {} => {}
        }
        r.done()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WakeRequest {
    pub shop_id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub job_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub guest_credential: Option<String>,
}
impl Checked for WakeRequest {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.shop_id);
        if let Some(id) = &self.job_id {
            r.uuid(id);
        }
        if let Some(text) = &self.guest_credential {
            credential(&mut r, text);
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WakeState {
    On,
    Starting,
    Wait,
    Off,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WakeAnswer {
    pub state: WakeState,
}
impl Checked for WakeAnswer {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GuestShop {
    pub shop_id: String,
    pub guest_credential: String,
    pub ends_at: String,
}
impl Checked for GuestShop {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.shop_id).moment(&self.ends_at);
        credential(&mut r, &self.guest_credential);
        r.done()
    }
}

/// The one record that an undo takes out again, as the person knows it: by the keys of the form, without the boxes that this role may not see.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Gone {
    pub file: String,
    pub row_number: u32,
    pub key: String,
    pub before: Vals,
    /// These three are always `null`: the record goes, and the person needs no bytes.
    pub after: (),
    pub before_bytes: (),
    pub after_bytes: (),
}

/// What an undo would do, made on a trial copy. The person says yes to exactly this: the record that goes, out of the book of `expected_head`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UndoPreview {
    pub preview_id: String,
    pub target_job_id: String,
    pub expected_head: u32,
    pub gone: Vec<Gone>,
    pub later_jobs: u32,
    pub ends_at: String,
}
impl Checked for UndoPreview {
    fn problems(&self) -> Vec<String> {
        let mut r = Rules::new();
        r.uuid(&self.preview_id)
            .uuid(&self.target_job_id)
            .need(self.expected_head > 0, "a book with an add is at 1 or later")
            .need(self.gone.len() == 1, "exactly one record goes")
            .moment(&self.ends_at);
        for gone in &self.gone {
            r.need(!gone.file.is_empty() && !gone.key.is_empty() && gone.row_number > 0, "it names the record that goes")
                .need(vals_fit(&gone.before), "too many fields, or one too long");
        }
        r.done()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Pending {
    Pending,
}

/// What `preview_undo` answers. `Nothing` is `null` and says the same as `Making`: a machine makes the preview now, so ask again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum PreviewAnswer {
    Nothing,
    Making { state: Pending },
    Ready(Box<UndoPreview>),
}
impl Checked for PreviewAnswer {
    fn problems(&self) -> Vec<String> {
        match self {
            Self::Ready(preview) => preview.problems(),
            Self::Nothing | Self::Making { .. } => Vec::new(),
        }
    }
}
