//! Names that a person can read.

use super::words::plain;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Named {
    pub key: String,
    pub old_label: String,
    pub label: String,
    pub at: (u8, u8, u8),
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

fn key_of(label: &str) -> String {
    let k: String = plain(label).chars().map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' }).collect();
    k.split_whitespace().collect::<Vec<_>>().join("-")
}

/// The label of a box, when it has one, and where the box stands.
pub type Labelled = (Option<String>, (u8, u8, u8));

/// Give each box a key and a name. A box with no words of its own takes the name of the box before it and a number.
pub fn name(boxes: &[Labelled]) -> Vec<Named> {
    let mut got: Vec<Named> = Vec::new();
    let mut base = String::from("Box");
    for (label, at) in boxes {
        if let Some(l) = label {
            base.clone_from(l);
        }
        let old = base.clone();
        let same = got.iter().filter(|n| n.old_label == old || n.old_label.starts_with(&format!("{old} #"))).count();
        let old_label = if same == 0 { old } else { format!("{old} #{}", same + 1) };
        // The key comes from the old label, so a new name never breaks a saved draft or a map.
        got.push(Named {
            key: Some(key_of(&old_label)).filter(|k| !k.is_empty()).unwrap_or_else(|| format!("box-{}", got.len() + 1)),
            label: tidy(&old_label.replace(" #", " ")),
            old_label,
            at: *at,
        });
    }
    got
}
