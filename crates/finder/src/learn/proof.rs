//! The one proof about a record, for the learner on our computer and for the page. It gets raw things and no conclusions: the files before
//! and after, every screen with the key that went in on it, and which value each letter belongs to. It can say two things: what the
//! checker says about the record, and whether the old program itself showed the record after a new start.

use super::evidence::Files;
use super::keys::Press;
use super::look::Frame;
use super::saved::{self, Said, read_box, shown};
use contract::{BoxRule, FormMap, Vals};
use serde::{Deserialize, Serialize};

/// One key that the program took, and the screen that it went in on.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub on: Frame,
    pub press: Press,
    /// The box of the record whose value this letter belongs to. None: a key of the map, or a text of a person.
    #[serde(default)]
    pub from: Option<String>,
}

/// One run of the old program, from its start to its last screen. No last screen: the emulator broke.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Run {
    pub steps: Vec<Step>,
    pub last: Option<Frame>,
}

/// Everything that was seen of one record.
pub struct Raw<'a> {
    pub map: &'a FormMap,
    pub before: &'a Files,
    pub after: &'a Files,
    pub asked: &'a Vals,
    pub run: &'a Run,
    /// The run after a new start, and the form as it stands without a record.
    pub again: Option<(&'a Run, &'a Frame)>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proof {
    #[serde(flatten)]
    pub said: Said,
    pub opened_again: bool,
}

pub fn prove(raw: &Raw) -> Proof {
    let seen = raw.again.map(|(run, form)| opened(raw.map, raw.asked, run, form));
    let said = saved::saved(raw.map, raw.before, raw.after, raw.asked, seen.as_ref().map(|s| s.as_ref().map_err(String::as_str)));
    Proof { opened_again: matches!(seen, Some(Ok(_))), said }
}

fn bare(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_uppercase).collect()
}

/// Did the old program itself show the record? All values stand in the places of the form, and one of them, beside the one that names the record, came from the program: nobody gave that
/// value in this run, at any place, no key went in while the cursor was in its box, and the empty form does not show it.
fn opened(map: &FormMap, asked: &Vals, run: &Run, form: &Frame) -> Result<(Vals, i32), String> {
    if !map.boxes.iter().any(|b| b.column == map.key_column) {
        return Err("could not tell: no box of the form shows what names the record".into());
    }
    let table = text::Table::by_name(&map.text.storage.table).ok_or("no such letter table")?;
    let last = run.last.as_ref().ok_or("the second start did not come to its end")?;
    let (shift, values) = shown(last, &table, map, asked)
        .ok_or("after a new start the screen did not show all values of the record in the places of the form")?;
    let empty =
        |b: &BoxRule| [0, shift].into_iter().all(|s| read_box(form, &table, b, s).is_some_and(|v| bare(&v) != bare(&asked[&b.key])));
    let touched = |b: &BoxRule| {
        let (r, c, n) = (i32::from(b.at.0), usize::from(b.at.1), usize::from(b.at.2));
        let here = |at: (usize, usize)| [r, r + shift].contains(&(at.0 as i32)) && (c..c + n).contains(&at.1);
        run.steps.iter().any(|s| here(s.on.cursor))
    };
    // Every letter that went in, one behind the other. A search can ask for a value in another place than its box.
    let letter = |s: &Step| match s.press {
        Press::Typed(c) | Press::Command(c) => Some(c),
        Press::Key(_) => None,
    };
    let typed = bare(&run.steps.iter().filter_map(letter).collect::<String>());
    let given = |b: &BoxRule| run.steps.iter().any(|s| s.from.as_deref() == Some(&b.key)) || typed.contains(&bare(&asked[&b.key]));
    let own = |b: &BoxRule| !bare(&asked[&b.key]).is_empty() && b.column != map.key_column && !given(b) && !touched(b) && empty(b);
    if !map.boxes.iter().any(own) {
        return Err("could not tell: after a new start every value was given, or the empty form shows the same".into());
    }
    Ok((values, shift))
}
