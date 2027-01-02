//! The one proof about a record, for the learner on our computer and for the page. It gets raw things and no conclusions: the files before
//! and after, every screen with the key that went in on it, and which value each letter belongs to. It can say two things: what the
//! checker says about the record, and whether the old program itself showed the record after a new start.

use super::evidence::Files;
use super::keys::Press;
use super::look::Frame;
use super::saved::{self, Said, State, read_box, shown};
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
    /// The run after a new start, the form as it stands without a record, and the files as they were when this run was over.
    pub again: Option<(&'a Run, &'a Frame, &'a Files)>,
    /// The files after one more record was saved behind this one, and what was typed for that record, when the new start began on those.
    pub later: Option<(&'a Files, &'a Vals)>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proof {
    #[serde(flatten)]
    pub said: Said,
    pub opened_again: bool,
    /// A value that names the record went in, letter by letter, up to the key that first brought the whole record onto the screen.
    pub looked_up: bool,
    /// Another record was saved after this one, with another key and another value in a box that the program showed again by itself.
    pub older: bool,
    /// The values that only the program itself can have shown again, by their boxes.
    pub read_back: Vals,
}

/// The record has to be in the files after the save, and by the same check also after the new start that showed it.
pub fn prove(raw: &Raw) -> Proof {
    let seen = raw.again.map(|(run, form, _)| opened(raw.map, raw.asked, run, form));
    let check = |files| {
        saved::saved(raw.map, raw.before, files, raw.asked, seen.as_ref().map(|s| s.as_ref().map(|s| &s.0).map_err(String::as_str)))
    };
    let mut said = check(raw.after);
    if let Some((_, _, now)) = raw.again.filter(|_| said.state != State::NotSaved) {
        // With one more record behind it, the checker saw our row before that save. Here the same row still has to stand in both files.
        match raw.later {
            None => said = check(now),
            Some((later, next)) if saved::second(raw.map, raw.after, [later, now], raw.asked, next) => {}
            Some(_) => {
                said = Said {
                    state: State::NotSaved,
                    why: Some("one more record was saved, and the file shows something else".into()),
                    ..said
                }
            }
        }
        let was = |name: &&String| raw.before.get(*name) == now.get(*name) && raw.before.get(*name) != raw.after.get(*name);
        if let Some(name) = raw.before.keys().chain(raw.after.keys()).find(was) {
            said = Said { state: State::NotSaved, why: Some(format!("after the new start {name} was again as before the save")), ..said };
        }
    }
    let good = said.state != State::NotSaved;
    let looked_up = good && raw.again.is_some_and(|(run, _, _)| looked_up(raw.map, raw.asked, run));
    let read_back = seen.and_then(Result::ok).filter(|_| good).map(|s| s.1).unwrap_or_default();
    let other = |next: &Vals| read_back.iter().any(|(key, value)| bare(next.get(key).map_or("", String::as_str)) != bare(value));
    Proof { opened_again: good, looked_up, older: good && raw.later.is_some_and(|(_, next)| other(next)), said, read_back }
}

pub(super) fn bare(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_uppercase).collect()
}

/// Did the whole value of a box that names the record go in, no later than with the key that first brought the whole record onto the
/// screen? That is the box of the key, or one that the way to a record asks for. What goes in after that looked nothing up.
fn looked_up(map: &FormMap, asked: &Vals, run: &Run) -> bool {
    let way = &map.open_row;
    let named = |b: &&BoxRule| {
        let place = format!("{{{}}}", b.key);
        let asks = way.keys.iter().any(|s| matches!(&s.press, contract::Key::Text(text) if *text == place));
        b.column == map.key_column || way.column.as_ref() == Some(&b.column) || asks
    };
    let Some(table) = text::Table::by_name(&map.text.storage.table) else { return false };
    let came = run.steps.iter().position(|s| shown(&s.on, &table, map, asked).is_some()).unwrap_or(run.steps.len());
    let typed =
        |b: &BoxRule| bare(&run.steps[..came].iter().filter(|s| s.from.as_deref() == Some(&b.key)).filter_map(letter).collect::<String>());
    map.boxes.iter().filter(named).any(|b| !bare(&asked[&b.key]).is_empty() && typed(b).contains(&bare(&asked[&b.key])))
}

fn letter(s: &Step) -> Option<char> {
    match s.press {
        Press::Typed(c) | Press::Command(c) => Some(c),
        Press::Key(_) => None,
    }
}

/// Did the old program itself show the record? All values stand in the places of the form, and one of them, beside the one that names the
/// record, came from the program: it did not stand there right before the key that brought the record, nobody gave it in this run at any
/// place, no key went in while the cursor was in its box, and the empty form does not show it. Gives back what was shown, and these values.
fn opened(map: &FormMap, asked: &Vals, run: &Run, form: &Frame) -> Result<((Vals, i32), Vals), String> {
    if !map.boxes.iter().any(|b| b.column == map.key_column) {
        return Err("could not tell: no box of the form shows what names the record".into());
    }
    let table = text::Table::by_name(&map.text.storage.table).ok_or("no such letter table")?;
    let last = run.last.as_ref().ok_or("the second start did not come to its end")?;
    let (shift, values) = shown(last, &table, map, asked)
        .ok_or("after a new start the screen did not show all values of the record in the places of the form")?;
    let all = |f: &Frame| map.boxes.iter().all(|b| read_box(f, &table, b, shift).as_ref() == asked.get(&b.key));
    let before = run.steps.iter().rev().map(|s| &s.on).find(|f| !all(f)).ok_or("could not tell: no key brought the record")?;
    let absent = |b: &BoxRule| {
        let other = |f: &Frame, s: i32| read_box(f, &table, b, s).is_some_and(|v| bare(&v) != bare(&asked[&b.key]));
        [0, shift].into_iter().all(|s| other(form, s) && other(before, s))
    };
    let touched = |b: &BoxRule| {
        let (r, c, n) = (i32::from(b.at.0), usize::from(b.at.1), usize::from(b.at.2));
        let here = |at: (usize, usize)| [r, r + shift].contains(&(at.0 as i32)) && (c..c + n).contains(&at.1);
        run.steps.iter().any(|s| here(s.on.cursor))
    };
    // Every letter that went in, one behind the other. A search can ask for a value in another place than its box.
    let typed = bare(&run.steps.iter().filter_map(letter).collect::<String>());
    let given = |b: &BoxRule| run.steps.iter().any(|s| s.from.as_deref() == Some(&b.key)) || typed.contains(&bare(&asked[&b.key]));
    let own = |b: &&BoxRule| !bare(&asked[&b.key]).is_empty() && b.column != map.key_column && !given(b) && !touched(b) && absent(b);
    let back: Vals = map.boxes.iter().filter(own).map(|b| (b.key.clone(), asked[&b.key].clone())).collect();
    if back.is_empty() {
        return Err("could not tell: after a new start every value was given, or it stood there before the record was looked up".into());
    }
    Ok(((values, shift), back))
}
