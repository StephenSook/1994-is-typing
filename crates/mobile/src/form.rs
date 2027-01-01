//! What a map and a job ask for, checked once before the first key, and how a box looks on the old screen.
use contract::{BoxRule, Checked, FormMap, Key, KeyStep, Letters, NamedKey, OldPcJob, OpenBy, Rows, Vals};
use screen::Screen;
use std::collections::BTreeSet;

#[cfg(test)]
#[path = "../tests/driver/prompt_tests.rs"]
mod prompt_tests;

/// Why a session does not even start. The words name a box, never what is in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refused {
    NotForAnOldPc,
    Map(String),
    Job(String),
    /// These boxes hold a letter that is not proven for this program.
    Letters(Vec<String>),
}

pub(crate) struct Target {
    pub key: String,
    at: (u8, u8, u8),
    mask: Option<Vec<char>>,
    pub asked: String,
    number: bool,
    date: bool,
}

pub(crate) struct Plan {
    pub map: FormMap,
    pub boxes: Vec<Target>,
    /// The box that finds the record again, when the program asks for its number.
    pub open_by: Option<usize>,
    holes: Vec<(u8, u8, u8)>,
}

fn is_slot(m: char) -> bool {
    matches!(m, '9' | 'A' | 'X')
}

impl Target {
    fn new(rule: &BoxRule, value: &str) -> Result<Self, String> {
        let bad = |why: &str| Err(format!("box {}: {why}", rule.key));
        let mask: Option<Vec<char>> = rule.mask.as_ref().map(|m| m.chars().collect());
        let room = mask.as_ref().map_or(usize::from(rule.at.2), |m| m.iter().filter(|&&c| is_slot(c)).count());
        let long = value.chars().count();
        if value.is_empty() && rule.required {
            return bad("the old program needs a value");
        }
        if long > room.min(usize::from(rule.max_bytes)) {
            return bad("the value is too long");
        }
        // Spaces at the ends cannot be seen on a screen, so nobody could read them back.
        if value.trim() != value {
            return bad("the value starts or ends with a space");
        }
        if rule.letters == Letters::Capitals && value.chars().any(char::is_lowercase) {
            return bad("this box takes capitals");
        }
        if !value.is_empty() && rule.choices.as_ref().is_some_and(|c| !c.iter().any(|c| c == value)) {
            return bad("the value is not on the list");
        }
        if let Some(mask) = &mask {
            let fits = mask.iter().filter(|&&m| is_slot(m)).zip(value.chars()).all(|(&m, c)| match m {
                '9' => c.is_ascii_digit(),
                'A' => c.is_alphabetic(),
                _ => true,
            });
            if !fits {
                return bad("the value does not fit the pattern");
            }
        }
        Ok(Self {
            key: rule.key.clone(),
            at: rule.at,
            mask,
            asked: value.to_owned(),
            number: rule.number.is_some(),
            date: rule.date.is_some(),
        })
    }

    /// Most old programs leave a full box by themselves.
    pub fn is_full(&self) -> bool {
        let room = self.mask.as_ref().map_or(usize::from(self.at.2), |m| m.iter().filter(|&&c| is_slot(c)).count());
        self.asked.chars().count() == room
    }

    pub fn places(&self) -> impl Iterator<Item = (u8, u8)> {
        let (row, col, len) = self.at;
        (col..col + len).map(move |c| (row, c))
    }

    /// How the program draws our value. A number moves to the right when its box is left.
    pub fn drawn(&self, left: bool) -> Option<Vec<char>> {
        let long = usize::from(self.at.2);
        let text: Vec<char> = self.asked.chars().collect();
        let mut out = match &self.mask {
            Some(mask) => {
                let mut rest = text.into_iter();
                mask.iter().map(|&m| if is_slot(m) { rest.next().unwrap_or(' ') } else { m }).collect()
            }
            None if left && self.number => {
                let mut out = vec![' '; long.checked_sub(text.len())?];
                out.extend(text);
                out
            }
            None => text,
        };
        if out.len() > long {
            return None;
        }
        out.resize(long, ' ');
        Some(out)
    }

    pub fn cells(&self, screen: &Screen) -> Option<Vec<char>> {
        let (row, col, len) = self.at;
        (col..col + len).map(|c| screen.letter_at(row, c)).collect()
    }

    /// What the box shows, without its pattern and the spaces around it. None when the pattern is not there.
    pub fn shown(&self, screen: &Screen) -> Option<String> {
        let cells = self.cells(screen)?;
        let text: String = match &self.mask {
            Some(mask) => {
                if mask.iter().zip(&cells).any(|(&m, &c)| !is_slot(m) && m != c) {
                    return None;
                }
                mask.iter().zip(&cells).filter(|(m, _)| is_slot(**m)).map(|(_, &c)| c).collect()
            }
            None => cells.into_iter().collect(),
        };
        let text = text.trim();
        // An empty date still shows its strokes.
        let empty_date = self.date && text.chars().all(|c| matches!(c, ' ' | '/' | '-' | '.'));
        Some(if empty_date { String::new() } else { text.to_owned() })
    }

    /// A number box shows 0 before anybody types. A pattern can be missing until the program comes to its box.
    pub fn is_empty(&self, screen: &Screen) -> bool {
        if self.cells(screen).is_some_and(|cells| cells.iter().all(|&c| c == ' ')) {
            return true;
        }
        self.shown(screen).is_some_and(|s| s.is_empty() || (self.number && s == "0"))
    }

    pub fn holds(&self, screen: &Screen) -> bool {
        self.shown(screen).is_some_and(|s| s == self.asked) || (self.asked.is_empty() && self.is_empty(screen))
    }

    pub fn covers(&self, row: u8, col: u8) -> bool {
        inside(self.at, row, col)
    }
}

fn inside(at: (u8, u8, u8), row: u8, col: u8) -> bool {
    row == at.0 && col >= at.1 && u16::from(col) < u16::from(at.1) + u16::from(at.2)
}

impl Plan {
    pub fn new(map: FormMap, job: OldPcJob) -> Result<Self, Refused> {
        let map_says = |why: &str| Refused::Map(why.to_owned());
        let job_says = |why: String| Refused::Job(why);
        if let [first, ..] = map.problems().as_slice() {
            return Err(map_says(first));
        }
        // The place comes first. A job for AWS is not a broken job, it is in the wrong hands.
        if job.0.place() != contract::Place::OldPc {
            return Err(Refused::NotForAnOldPc);
        }
        if let [first, ..] = job.problems().as_slice() {
            return Err(job_says(first.clone()));
        }
        let contract::Job::Add { form_id, form_version, values, .. } = &job.0 else {
            return Err(job_says("only a new record can be typed on an old computer".into()));
        };
        if *form_id != map.form_id || *form_version != map.version {
            return Err(job_says("the job is for another form".into()));
        }
        let keys: BTreeSet<_> = map.boxes.iter().map(|b| b.key.as_str()).collect();
        if map.boxes.len() > 64 || keys.len() != map.boxes.len() {
            return Err(map_says("too many boxes, or two with the same key"));
        }
        let on_screen =
            |&(row, col, len): &(u8, u8, u8)| usize::from(row) < Rows::R50.count() && usize::from(col) + usize::from(len) <= Rows::COLS;
        if !map.boxes.iter().all(|b| on_screen(&b.at)) || !map.masked_cells.iter().all(on_screen) {
            return Err(map_says("a box is outside the screen"));
        }
        if map.boxes.iter().any(|b| b.screen != map.boxes[0].screen) {
            return Err(map_says("a form on two screens is not supported here"));
        }
        if map.boxes.iter().any(|b| b.mask.as_ref().is_some_and(|m| m.chars().count() != usize::from(b.at.2))) {
            return Err(map_says("a pattern and its box have different lengths"));
        }
        if values.keys().any(|k| !keys.contains(k.as_str())) {
            return Err(job_says("a value has no box in this form".into()));
        }
        let boxes = targets(&map, values)?;
        let named = check_steps(&map, &boxes)?;
        let open_by = match map.open_row.by {
            OpenBy::Key if named.is_empty() => Some(
                map.boxes
                    .iter()
                    .position(|b| b.column == map.key_column)
                    .filter(|&i| !boxes[i].asked.is_empty())
                    .ok_or_else(|| map_says("the record cannot be opened again without its number"))?,
            ),
            _ => None,
        };
        // A read-back that shows only what this phone typed a moment ago proves nothing.
        if !boxes.iter().enumerate().any(|(i, b)| Some(i) != open_by && !named.contains(&i) && !b.asked.is_empty()) {
            return Err(job_says("nothing but the number would come back from the old program".into()));
        }
        let holes = map.boxes.iter().map(|b| b.at).chain(map.masked_cells.iter().copied()).collect();
        Ok(Self { map, boxes, open_by, holes })
    }

    pub fn is_box(&self, row: u8, col: u8) -> bool {
        self.boxes.iter().any(|b| b.covers(row, col))
    }

    /// A clock or another cell that changes by itself.
    pub fn is_masked(&self, row: u8, col: u8) -> bool {
        self.map.masked_cells.iter().any(|&m| inside(m, row, col))
    }

    /// The lines of the screen without what was typed, so no typed word can pass for a question of the program.
    /// Only a box that shows its own value, on the form itself, is blanked. A window over the boxes stays readable.
    pub fn lines(&self, screen: &Screen) -> Vec<String> {
        let ours: Vec<&Target> =
            if self.has_title(screen) { self.boxes.iter().filter(|b| b.holds(screen) || b.is_empty(screen)).collect() } else { Vec::new() };
        (0..screen.rows().count() as u8)
            .map(|row| {
                (0..Rows::COLS as u8)
                    .map(|col| if ours.iter().any(|b| b.covers(row, col)) { ' ' } else { screen.letter_at(row, col).unwrap_or(' ') })
                    .collect()
            })
            .collect()
    }

    /// The number of the first line of the whole screen, boxes too, that names a danger key. "<E>xclui" counts as "Exclui".
    pub fn danger_line(&self, screen: &Screen) -> Option<usize> {
        let labels: Vec<String> = self.map.danger_keys.iter().map(|d| plain(&d.label)).collect();
        screen.text().split('\n').position(|l| labels.iter().any(|d| plain(l).contains(d)))
    }

    /// The line holds words of this map that belong to a question.
    pub fn is_known(&self, line: &str) -> bool {
        let map = &self.map;
        map.after_save_answers.iter().any(|a| crate::prompt::mentions(line, &a.when_shown))
            || [&map.path_keys, &map.end_keys, &map.leave_keys, &map.open_row.keys]
                .into_iter()
                .flatten()
                .filter(|s| s.line.is_some())
                .filter_map(|s| s.wait_for.as_ref())
                .any(|w| *w != map.expect_title.text && crate::prompt::mentions(line, w))
    }

    pub fn unknown_question(&self, lines: &[String]) -> Option<String> {
        lines.iter().find(|l| l.contains('?') && !self.is_known(l)).map(|l| l.trim().to_owned())
    }

    /// Cells that differ, without the clocks. A menu can move by its colour alone.
    pub fn changed(&self, old: &Screen, new: &Screen) -> Vec<(u8, u8)> {
        let mut cells = old.changed_cells(new);
        cells.retain(|&(r, c)| !self.is_masked(r, c));
        cells
    }

    pub fn has_title(&self, screen: &Screen) -> bool {
        let t = &self.map.expect_title;
        let cols = usize::from(t.col)..;
        t.text.chars().zip(cols).all(|(c, col)| u8::try_from(col).is_ok_and(|col| screen.letter_at(t.row, col) == Some(c)))
    }

    /// The whole empty form, every fixed word of it.
    pub fn is_form(&self, screen: &Screen) -> bool {
        self.has_title(screen) && text::raw_hex(&screen.print(&self.holes)) == self.map.screen_print
    }
}

fn targets(map: &FormMap, values: &Vals) -> Result<Vec<Target>, Refused> {
    let mut unproven = Vec::new();
    let mut out = Vec::with_capacity(map.boxes.len());
    for rule in &map.boxes {
        let value = values.get(&rule.key).map_or("", String::as_str);
        match text::encode_proven(value, &map.text) {
            Ok(_) => {}
            Err(text::TextError::Letters(_)) => unproven.push(rule.key.clone()),
            Err(_) => return Err(Refused::Map("the letter tables of this map cannot be used".into())),
        }
        out.push(Target::new(rule, value).map_err(Refused::Job)?);
    }
    if unproven.is_empty() { Ok(out) } else { Err(Refused::Letters(unproven)) }
}

/// The learner puts a single Esc here when the last box returns to the menu.
/// Esc on the form's own heading is a real save key.
pub(crate) fn saves_on_last(map: &FormMap) -> bool {
    matches!(map.end_keys.as_slice(), [KeyStep { press: Key::Key(NamedKey::Esc), wait_for, line: None }]
        if wait_for.as_ref().is_none_or(|w| !w.trim().is_empty() && *w != map.expect_title.text))
}

pub(crate) fn box_name(key: &Key) -> Option<&str> {
    let Key::Text(text) = key else { return None };
    text.strip_prefix('{')?.strip_suffix('}')
}

fn check_steps(map: &FormMap, boxes: &[Target]) -> Result<BTreeSet<usize>, Refused> {
    let refuse = |why: &str| Err(Refused::Map(why.to_owned()));
    let parts: [&[KeyStep]; 4] = [&map.path_keys, &map.end_keys, &map.leave_keys, &map.open_row.keys];
    let answers = || map.after_save_answers.iter();
    let presses = || parts.iter().flat_map(|p| p.iter().map(|s| &s.press)).chain(answers().flat_map(|a| &a.press));
    let automatic = saves_on_last(map);
    let blind = |s: &KeyStep| s.wait_for.as_ref().is_none_or(|w| w.trim().is_empty());
    if let Some(i) = map.path_keys.iter().position(blind) {
        return refuse(&format!("{} pathKeys[{i}] needs a waitFor cue", map.program_id));
    }
    // A save cue can be a choice without a question mark. Only a fixed heading is already
    // proved by the form itself. A later status message needs its own area too.
    for answer in answers() {
        if answer.line.is_none() {
            return refuse(&format!("missing question line for whenShown '{}'", answer.when_shown));
        }
    }
    for (steps, ending) in [
        (&map.start_keys, false),
        (&map.path_keys, false),
        (&map.end_keys, !automatic),
        (&map.leave_keys, false),
        (&map.open_row.keys, false),
    ] {
        for step in steps {
            if let Some(cue) = &step.wait_for
                && step.line.is_none()
                && (cue.contains('?') || (ending && cue != &map.expect_title.text))
            {
                return refuse(&format!("missing question line for waitFor '{cue}'"));
            }
        }
    }
    if (!automatic && map.end_keys.iter().any(blind)) || map.leave_keys.iter().any(blind) {
        return refuse("a key would go in without looking at the screen first");
    }
    if map.path_keys.is_empty() || answers().any(|a| a.when_shown.trim().is_empty() || a.press.is_empty()) {
        return refuse("a step of this map is empty");
    }
    if presses().any(|p| !p.problems().is_empty()) || parts.iter().any(|p| p.len() > 64) || answers().count() > 64 {
        return refuse("a step of this map is too long");
    }
    let holds_danger = |p: &Key| {
        map.danger_keys.iter().any(|d| match (&d.press, p) {
            (Key::Text(danger), Key::Text(text)) => text.to_lowercase().contains(&danger.to_lowercase()),
            (danger, press) => danger == press,
        })
    };
    if map.danger_keys.iter().any(|d| plain(&d.label).trim().is_empty()) {
        return refuse("a danger key has no words");
    }
    let braces = |key: &Key| matches!(key, Key::Text(t) if t.contains(['{', '}']));
    let mut fixed = parts[..3].iter().flat_map(|p| p.iter().map(|s| &s.press)).chain(answers().flat_map(|a| &a.press));
    if fixed.clone().any(braces) {
        return refuse("a box name belongs only on the way back to a record");
    }
    if fixed.any(holds_danger) {
        return refuse("a step of this map presses a danger key");
    }
    let mut named = BTreeSet::new();
    let mut after_box = false;
    for step in &map.open_row.keys {
        if let Some(name) = box_name(&step.press) {
            let private = name
                .split_once('-')
                .is_some_and(|(prefix, n)| matches!(prefix, "start" | "menu" | "show") && n.chars().all(|c| c.is_ascii_digit()));
            let Some(i) = boxes.iter().position(|b| b.key == name && !b.asked.is_empty()) else {
                return refuse("the lookup needs a box with a value");
            };
            if private || step.line.is_some() || holds_danger(&Key::Text(boxes[i].asked.clone())) {
                return refuse("the lookup cannot type this value");
            }
            named.insert(i);
            after_box = true;
        } else {
            // A lookup Enter is guarded by the value read back in the box.
            if blind(step) && !(after_box && step.press == Key::Key(NamedKey::Enter)) {
                return refuse("a key would go in without looking at the screen first");
            }
            if braces(&step.press) || holds_danger(&step.press) {
                return refuse("a lookup step has an unknown name or a danger key");
            }
            after_box = false;
        }
    }
    Ok(named)
}

fn plain(words: &str) -> String {
    words.chars().filter(|c| !"<>[](){}".contains(*c)).collect::<String>().to_lowercase()
}
