//! Names that a person can read, and a person's own corrections. A correction always wins over what a new run finds.

use super::words::plain;
use serde::{Deserialize, Serialize};

/// A person's correction. It is found again by the old label, and by the place when the label stands twice.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Fix {
    pub old_label: String,
    pub at: (u8, u8, u8),
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Named {
    pub key: String,
    pub old_label: String,
    pub label: String,
    pub at: (u8, u8, u8),
    /// True when a person gave this name.
    pub by_person: bool,
}

/// "Cogn.:" becomes "Cogn", "U.F" stays, "DEPENDENTE Nº 1" becomes "Dependente nº 1".
fn tidy(old: &str) -> String {
    let text = old.trim_matches(|c: char| c == ':' || c.is_whitespace()).trim_end_matches('.');
    let shouts = text.chars().filter(|c| c.is_alphabetic()).count() > 3 && text.chars().all(|c| !c.is_lowercase() || c == 'º' || c == 'ª');
    let short = text.contains('.');
    if !shouts || short {
        return text.to_owned();
    }
    let low = text.to_lowercase();
    let mut c = low.chars();
    c.next().map(|f| f.to_uppercase().chain(c).collect()).unwrap_or_default()
}

/// A key as the contract wants it: small letters, digits and `_`, a letter first, at most 80. Nothing when the label has no letter of ours.
fn key_of(label: &str) -> String {
    let k: String = plain(label).chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { ' ' }).collect();
    let key = k.split_whitespace().collect::<Vec<_>>().join("_");
    let key = if key.starts_with(|c: char| c.is_ascii_digit()) { format!("box_{key}") } else { key };
    key.chars().take(80).collect()
}

/// The label of a box, when it has one, and where the box stands.
pub type Labelled = (Option<String>, (u8, u8, u8));

/// Give each box a key and a name. A box with no words of its own takes the name of the box before it and a number.
pub fn name(boxes: &[Labelled], fixes: &[Fix]) -> Vec<Named> {
    let mut got: Vec<Named> = Vec::new();
    let mut base = String::from("Box");
    for (label, at) in boxes {
        if let Some(l) = label {
            base.clone_from(l);
        }
        let old = base.clone();
        let same = got.iter().filter(|n| n.old_label == old || n.old_label.starts_with(&format!("{old} #"))).count();
        let old_label = if same == 0 { old } else { format!("{old} #{}", same + 1) };
        let fix = fixes
            .iter()
            .find(|f| f.old_label == old_label && f.at == *at)
            .or_else(|| fixes.iter().find(|f| f.old_label == old_label && fixes.iter().filter(|g| g.old_label == old_label).count() == 1));
        let clean = tidy(&old_label.replace(" #", " "));
        // The key comes from the old label, so a new name never breaks a saved draft or a map.
        got.push(Named {
            key: Some(key_of(&old_label)).filter(|k| !k.is_empty()).unwrap_or_else(|| format!("box_{}", got.len() + 1)),
            label: fix.map_or(clean, |f| f.label.clone()),
            by_person: fix.is_some(),
            old_label,
            at: *at,
        });
    }
    got
}
