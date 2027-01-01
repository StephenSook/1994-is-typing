//! One look, one answer. This file holds the order of the steps and every rule for a key.
use crate::page::{Memory, Page, Question, Trouble};
use crate::plan::{Plan, says_no};
use crate::{Action, words};
use contract::{Key, KeyStep, NamedKey, Phase, Step};
use screen::Screen;

/// Looks at one step before we stop waiting for the words of the map. With 0.12 s for each look that is 12 s.
pub(crate) const PATIENCE: u32 = 100;
/// Looks before we believe that something is wrong. A slow computer can still be drawing.
const SETTLE: u32 = 8;
/// The one number `Phase::tries`, taken apart: 1 for each look at this step, and 1,000 for each look at this same wrong screen.
pub(crate) const SAME: u32 = 1_000;
/// So often a question may come back at one place.
const AGAIN: usize = 5;

pub(crate) const DONE: Phase = Phase { step: Step::Done, at: 0, tries: 0 };
const ENTER: Key = Key::Key(NamedKey::Enter);

/// The one number `Phase::at`, taken apart: 1 for each place, 1,000 for the next key of an open question with several keys,
/// 1,000,000 for each question that was answered here. In `Fill` box i has two places: 2i before it is typed, 2i + 1 after.
#[derive(Clone, Copy)]
struct At {
    place: usize,
    key: usize,
    again: usize,
}

impl At {
    fn read(at: u32) -> Self {
        let at = at as usize;
        Self { place: at % 1_000, key: at / 1_000 % 1_000, again: at / 1_000_000 }
    }
    fn phase(self, step: Step) -> Phase {
        Phase { step, at: (self.place + 1_000 * self.key + 1_000_000 * self.again) as u32, tries: 0 }
    }
}

fn phase(step: Step, place: usize) -> Phase {
    At { place, key: 0, again: 0 }.phase(step)
}

enum Next {
    Go(Phase),
    Do(Action, Phase),
    /// The words we wait for are not there yet. If they never come, this is the end.
    Later(Action),
    /// This screen is wrong. If it stays so for a moment, this is the end.
    Soon(Action),
}
use Next::{Do, Go, Later, Soon};

fn unsure(why: impl Into<String>) -> Action {
    Action::Unsure(why.into())
}

/// These two steps only tell the machine something. They need no screen.
pub(crate) fn only_tells(plan: &Plan, now: Phase) -> bool {
    now.step == Step::File || (plan.file_check && now.step == Step::Save && At::read(now.at).place == plan.map.end_keys.len())
}

/// A refusal says that nothing was saved. After the first save key the record can be there, whatever the program says. A
/// program without a save question writes each box at once, so there it can be there after the first letter.
fn not_a_refusal(page: &Page, end: Action, now: Phase) -> Action {
    let typed = now.step == Step::Fill && now.at > 0 || matches!(now.step, Step::Review | Step::Save);
    let saving = now.step == Step::Save && At::read(now.at).place > 0;
    match end {
        Action::Refuse(words) if saving || (typed && page.saves_at_once()) => Action::Unsure(words),
        end => end,
    }
}

/// So many boxes were typed. None before the form and after the save keys.
fn typed_boxes(plan: &Plan, now: Phase) -> Option<usize> {
    match now.step {
        Step::Fill => Some(At::read(now.at).place.div_ceil(2).min(plan.asked.len())),
        Step::Review | Step::Save => Some(plan.asked.len()),
        _ => None,
    }
}

/// How many boxes this screen shows right, if it is the form with nothing over it.
pub(crate) fn read_right(plan: &Plan, memory: &Memory, screen: &Screen, now: Phase) -> Option<usize> {
    let typed = typed_boxes(plan, now)?;
    Page::new(plan, memory, screen, typed).check(None).is_ok().then_some(typed)
}

/// A phase is stored between two looks, and the map can change in that time. Every index below relies on this.
fn fits(plan: &Plan, now: Phase) -> bool {
    let (map, at) = (&plan.map, At::read(now.at));
    let last = match now.step {
        Step::Done => return true,
        Step::Start => map.start_keys.len(),
        Step::Path => map.path_keys.len(),
        Step::Fill => 2 * plan.asked.len(),
        Step::Save => map.end_keys.len(),
        Step::Leave => map.leave_keys.len(),
        Step::Reopen => map.start_keys.len() + map.open_row.keys.len() + 1,
        Step::Form | Step::Review | Step::Answer | Step::File | Step::Compare => 0,
    };
    at.place <= last && at.again <= AGAIN && at.key <= map.after_save_answers.iter().map(|a| a.press.len()).sum()
}

/// A text was typed last, and its box shows exactly that. Then the program took it, also when the screen did not change
/// because the same value stood there before.
pub(crate) fn shows_the_text(plan: &Plan, memory: &Memory, screen: &Screen, now: Phase) -> bool {
    let place = At::read(now.at).place;
    let typed = match now.step {
        Step::Fill if place % 2 == 1 => Some(place / 2),
        Step::Reopen if place == plan.map.start_keys.len() + plan.map.open_row.keys.len() + 1 => plan.opens_by,
        _ => None,
    };
    typed.is_some_and(|i| i < plan.asked.len() && Page::new(plan, memory, screen, 0).holds(i))
}

pub(crate) fn decide(plan: &Plan, memory: &Memory, screen: &Screen, from: Phase) -> (Action, Phase) {
    if !fits(plan, from) {
        return (unsure("the stored step does not fit this map"), DONE);
    }
    let page = Page::new(plan, memory, screen, typed_boxes(plan, from).unwrap_or(0));
    let mut now = from;
    // Every `Go` goes forward, so this ends.
    for _ in 0..16 {
        let (looks, same) = (now.tries % SAME, now.tries / SAME);
        let (same, end) = match next(&page, now) {
            Go(then) => {
                now = then;
                continue;
            }
            Do(action, then) => return (action, then),
            Later(end) => (0, end),
            Soon(end) => (same + 1, end),
        };
        if looks >= PATIENCE || same > SETTLE {
            return (not_a_refusal(&page, end, now), DONE);
        }
        return (Action::Wait, Phase { tries: looks + 1 + SAME * same, ..now });
    }
    (unsure("the driver lost its way"), DONE)
}

fn next(page: &Page, now: Phase) -> Next {
    let map = &page.plan.map;
    let at = At::read(now.at);
    match now.step {
        Step::Done => return Do(Action::Wait, now),
        Step::File => return Do(Action::Reopen, phase(Step::Reopen, 0)),
        Step::Save if at.place == map.end_keys.len() => {
            let then = phase(Step::Answer, 0);
            return if page.plan.file_check { Do(Action::StartChecking, then) } else { Go(then) };
        }
        _ => {}
    }
    if let Some(next) = answer(page, now.step, at) {
        return next;
    }
    match now.step {
        Step::Start => start(page, at.place, Step::Start, &map.path_keys[0], phase(Step::Path, 0)),
        Step::Path => path(page, at.place),
        Step::Form => match page.cursor_box().or_else(|| page.cursor_in(0).then_some(0)) {
            // What stands there can be another record. Or the program is still drawing, and then it goes away.
            Some(_) if page.is_the_form() => match page.first_taken() {
                None => Go(phase(Step::Fill, 0)),
                Some(i) => Later(unsure(format!("the form is not empty: something stands in the box {}", name(page, i)))),
            },
            Some(0) => Soon(Action::NeedsPerson("the form does not look the way the map knows it, so nothing was typed".into())),
            _ => Later(unsure("the form did not open")),
        },
        Step::Fill if at.place % 2 == 1 => typed(page, at.place / 2),
        Step::Fill if at.place / 2 < page.plan.asked.len() => fill(page, at),
        Step::Fill => Go(phase(Step::Review, 0)),
        Step::Review => save(page, 0),
        Step::Save => save(page, at.place),
        Step::Answer => after_save(page),
        Step::Leave => leave(page, at.place),
        Step::Reopen => reopen(page, at.place),
        Step::Compare => compare(page),
        Step::File | Step::Done => Go(DONE),
    }
}

fn find(page: &Page, step: &KeyStep) -> Option<Question> {
    page.find(step.wait_for.as_deref()?, step.line.as_ref())
}

/// The words of this step are on the screen. A step without words follows the one before it.
fn due(page: &Page, step: &KeyStep) -> bool {
    step.wait_for.is_none() || find(page, step).is_some()
}

fn waiting_for(step: &KeyStep) -> Next {
    Later(unsure(format!("the old program did not show '{}'", step.wait_for.as_deref().unwrap_or_default())))
}

/// The only way out for a key of the map. What goes into a box is a letter and not a key, so it does not come here.
fn press(page: &Page, key: &Key, then: Phase) -> Next {
    let names: Vec<String> = match key {
        Key::Key(NamedKey::Delete) => vec!["Delete".into(), "Del".into()],
        Key::Key(NamedKey::Insert) => vec!["Insert".into(), "Ins".into()],
        Key::Key(key) => vec![format!("{key:?}")],
        Key::Text(text) if text.chars().count() == 1 => vec![text.clone()],
        Key::Text(_) => Vec::new(),
    };
    for name in names {
        if page.lines().any(|l| words::screen_calls_it_danger(l, &name)) {
            return Soon(Action::NeedsPerson(format!("the old screen has a dangerous word beside the key {name}")));
        }
    }
    Do(Action::Key(key.clone()), then)
}

/// The words of an open question, as they stand on the screen and not only in the map.
fn dangerous(page: &Page, question: &Question) -> Option<Next> {
    let why = || format!("the old program asks something that only a person may answer: {}", page.told(&question.words));
    words::dangerous(&question.words).then(|| Soon(Action::NeedsPerson(why())))
}

/// A question of the map can come before every key, until the record is asked for again.
fn answer(page: &Page, step: Step, at: At) -> Option<Next> {
    let map = &page.plan.map;
    match step {
        // A box that was just typed is read first.
        Step::Fill if at.place % 2 == 1 => return None,
        Step::Reopen if at.place >= map.start_keys.len() + map.open_row.keys.len() => return None,
        Step::Compare | Step::File | Step::Done => return None,
        _ => {}
    }
    let form_is_open = matches!(step, Step::Fill | Step::Review | Step::Save);
    let mut before = 0;
    for a in &map.after_save_answers {
        let first = before + 1;
        before += a.press.len();
        // The question of the save key has a step of its own.
        if map.end_keys.iter().any(|s| s.wait_for.as_ref() == Some(&a.when_shown)) {
            continue;
        }
        let Some(question) = page.find(&a.when_shown, a.line.as_ref()) else { continue };
        if let Some(stop) = dangerous(page, &question) {
            return Some(stop);
        }
        // The map may know only a part of the words. A line without a frame can hold the words of something else.
        if question.framed && words::about_printing(&question.words) && !a.press.iter().all(says_no) {
            let why = format!("the map would not say no to the printer: {}", page.told(&question.words));
            return Some(Soon(Action::NeedsPerson(why)));
        }
        if let Err(trouble) = if form_is_open { page.check(question.area.as_ref()) } else { Ok(()) } {
            return Some(tell(page, trouble, None));
        }
        if at.again >= AGAIN {
            return Some(Soon(unsure(format!("the old program asks the same thing again and again: {}", page.told(&question.words)))));
        }
        // The second key of a list goes in only while the same question is still open.
        let k = at.key.checked_sub(first).filter(|&k| k < a.press.len()).unwrap_or(0);
        let more = k + 1 < a.press.len();
        let then = At { key: if more { first + k + 1 } else { 0 }, again: at.again + usize::from(!more), ..at };
        return Some(press(page, &a.press[k], then.phase(step)));
    }
    None
}

/// The first keys after the program was started. They are left out when it already stands at its menu.
fn start(page: &Page, place: usize, step: Step, menu: &KeyStep, then: Phase) -> Next {
    match page.plan.map.start_keys.get(place) {
        None => Go(then),
        Some(s) if due(page, s) => press(page, &s.press, phase(step, place + 1)),
        Some(_) if place == 0 && due(page, menu) => Go(then),
        Some(s) => waiting_for(s),
    }
}

fn path(page: &Page, place: usize) -> Next {
    match page.plan.map.path_keys.get(place) {
        None => Go(phase(Step::Form, 0)),
        Some(_) if place == 0 && page.has_title() => Later(unsure("the form was already open before the first key")),
        Some(s) if due(page, s) => press(page, &s.press, phase(Step::Path, place + 1)),
        Some(s) => waiting_for(s),
    }
}

fn name(page: &Page, i: usize) -> String {
    format!("'{}'", page.plan.map.boxes[i].key)
}

/// Box `i` is next.
fn fill(page: &Page, at: At) -> Next {
    let i = at.place / 2;
    if let Err(trouble) = page.check(None) {
        return tell(page, trouble, Some(i));
    }
    let value = &page.plan.asked[i];
    // Letters go into a box only here: the form is the one we know and the cursor stands in this box.
    if page.cursor_in(i) {
        return match value.is_empty() {
            true => press(page, &ENTER, phase(Step::Fill, at.place + 2)),
            false => Do(Action::Key(Key::Text(value.clone())), phase(Step::Fill, at.place + 1)),
        };
    }
    if i > 0 && page.cursor_in(i - 1) {
        return stuck(page, i - 1);
    }
    if page.cursor_box().is_none() && page.cursor_on_its_own_box() && at.again < AGAIN {
        return press(page, &ENTER, At { again: at.again + 1, ..at }.phase(Step::Fill));
    }
    let place = page.cursor_box().map_or("no box".to_owned(), |b| format!("the box {}", name(page, b)));
    let lost = format!("the cursor stands in {place}, and the next one is {}", name(page, i));
    // Behind a key that exists some programs show that record and wait for any key.
    let map = &page.plan.map;
    if i > 0 && map.boxes[i - 1].column == map.key_column {
        let why = format!("the old program does not take the value in the box {}", name(page, i - 1));
        match page.shows_another(i) {
            (_, true) => return Later(Action::Refuse(why)),
            (true, _) => return Later(unsure(format!("{why}: {lost}"))),
            _ => {}
        }
    }
    if page.cursor_box().is_some() { Soon(unsure(lost)) } else { Later(unsure(lost)) }
}

/// Enter was pressed and the cursor did not leave. That is how these programs refuse a value without a word.
fn stuck(page: &Page, i: usize) -> Next {
    Later(Action::Refuse(format!("the old program does not take the value in the box {}", name(page, i))))
}

/// Box `i` was typed. A full box can move on by itself, and then the next step reads it. Else read it here and leave it.
fn typed(page: &Page, i: usize) -> Next {
    let then = phase(Step::Fill, 2 * (i + 1));
    if !page.cursor_in(i) {
        return Go(then);
    }
    match page.check(None) {
        Ok(()) => press(page, &ENTER, then),
        Err(trouble) => tell(page, trouble, None),
    }
}

/// What is wrong with the form, in words. `here` is the box where the cursor should stand.
fn tell(page: &Page, trouble: Trouble, here: Option<usize>) -> Next {
    match trouble {
        Trouble::NoForm => Later(unsure("the form is not there any more")),
        Trouble::Box(i) => Soon(unsure(format!("the box {} does not show what was typed", name(page, i)))),
        Trouble::Strange(row) => Soon(unsure(format!("the old screen shows something that the map does not know: {}", page.quote(row)))),
        Trouble::Says(row) => {
            let quote = page.quote(row);
            let end = if quote.contains('?') {
                Action::NeedsPerson(format!("the old program asks something that the map does not expect here: {quote}"))
            } else if here.is_some_and(|i| page.cursor_in(i)) {
                // It went on to the next box, so this is no refusal. We still do not type beside words we do not know.
                unsure(format!("the old program says something that the map does not know: {quote}"))
            } else {
                Action::Refuse(quote)
            };
            // With the cursor behind its words it waits for us. Else it may be a message that goes away.
            if page.cursor_line() == Some(row) { Soon(end) } else { Later(end) }
        }
    }
}

/// Key `place` of the keys that save. All boxes are read on this very screen.
fn save(page: &Page, place: usize) -> Next {
    let keys = &page.plan.map.end_keys;
    let all = page.plan.asked.len();
    // A key without words of its own belongs to the question that is already open.
    let Some(asks) = keys.iter().take(place + 1).rev().find(|s| s.wait_for.is_some()) else {
        return Later(unsure("the map has no save question"));
    };
    let in_the_last_box = page.cursor_in(all - 1);
    let Some(question) = find(page, asks) else {
        return match page.check(None) {
            Err(trouble) => tell(page, trouble, None),
            Ok(()) if in_the_last_box => stuck(page, all - 1),
            Ok(()) => waiting_for(asks),
        };
    };
    if let Some(stop) = question.area.as_ref().and_then(|_| dangerous(page, &question)) {
        return stop;
    }
    // The same for its own question: a Save button can stand beside "Print a receipt?".
    if question.framed && words::about_printing(&question.words) {
        return Soon(Action::NeedsPerson(format!("the save question is also about the printer: {}", page.told(&question.words))));
    }
    match page.check(question.area.as_ref()) {
        // Words that always stand on the form do not say that the program took the last box.
        Ok(()) if question.area.is_none() && in_the_last_box => stuck(page, all - 1),
        Ok(()) => press(page, &keys[place].press, phase(Step::Save, place + 1)),
        Err(trouble) => tell(page, trouble, None),
    }
}

/// The save key was pressed. From here on nothing is a refusal: the record can be there.
fn after_save(page: &Page) -> Next {
    let map = &page.plan.map;
    if map.end_keys.iter().any(|s| find(page, s).is_some()) {
        return Later(unsure("the save question did not go away"));
    }
    if map.leave_keys.is_empty() { left(page) } else { Go(phase(Step::Leave, 0)) }
}

fn leave(page: &Page, place: usize) -> Next {
    match page.plan.map.leave_keys.get(place) {
        None => left(page),
        // While the form stands there, a new question on it must not get a key that was meant for the form.
        Some(_) if page.has_title() && page.asks().is_some() => still_open(page),
        Some(s) if due(page, s) => press(page, &s.press, phase(Step::Leave, place + 1)),
        Some(s) => waiting_for(s),
    }
}

/// The file is looked at only when the form is gone, because some programs write their record at that moment.
fn left(page: &Page) -> Next {
    match (page.form_is_gone(), page.plan.file_check) {
        (false, _) => still_open(page),
        (true, true) => Do(Action::CheckFiles, phase(Step::File, 0)),
        (true, false) => Go(phase(Step::Reopen, 0)),
    }
}

fn still_open(page: &Page) -> Next {
    Later(unsure(format!("the form did not close after the save key. {}", page.news()).trim_end()))
}

/// The keys to the new record, from a fresh start of the program or from its menu.
fn reopen(page: &Page, place: usize) -> Next {
    let map = &page.plan.map;
    let first = map.start_keys.len();
    if place < first {
        return start(page, place, Step::Reopen, &map.open_row.keys[0], phase(Step::Reopen, first));
    }
    if let Some(s) = map.open_row.keys.get(place - first) {
        return match place == first && page.has_title() {
            true => Later(unsure("the typed form is still open, so it cannot be opened again")),
            false if due(page, s) => press(page, &s.press, phase(Step::Reopen, place + 1)),
            false => waiting_for(s),
        };
    }
    let compare = Go(phase(Step::Compare, 0));
    let Some(i) = page.plan.opens_by else { return compare };
    let here = page.cursor_in(i);
    if place == first + map.open_row.keys.len() {
        // Values that stand there before the key was typed are left over, and prove nothing.
        return match page.left_over(i) {
            Some(b) => {
                Later(unsure(format!("the typed form is still open: the box {} shows something before its key was typed", name(page, b))))
            }
            None if here => Do(Action::Key(Key::Text(page.plan.asked[i].clone())), phase(Step::Reopen, place + 1)),
            None => Later(unsure(format!("the old program did not ask for the box {} to open the record again", name(page, i)))),
        };
    }
    if !page.holds(i) {
        return Soon(unsure(format!("the box {} does not show what was typed", name(page, i))));
    }
    // A full box moved on by itself. Any other one waits for Enter, whatever the other boxes show by now.
    if here { press(page, &ENTER, phase(Step::Compare, 0)) } else { compare }
}

fn compare(page: &Page) -> Next {
    // "New number! Shall I add it?" means here that the record is not in the book. No key of the map belongs to that.
    // It is looked at first, because every value can still stand there from the typing.
    let mut answers = page.plan.map.after_save_answers.iter();
    if let Some(question) = answers.find_map(|a| page.find(&a.when_shown, a.line.as_ref())) {
        return Soon(unsure(format!("the old program does not find the new record: {}", page.told(&question.words))));
    }
    if let Some(wrong) = page.first_wrong() {
        return Later(unsure(format!("the record was opened again, and the box {} shows something else", name(page, wrong))));
    }
    if let Some(news) = page.asks() {
        return Later(unsure(format!("the record was opened again, and the old program asks something: {news}")));
    }
    Do(Action::ScreenVerified(page.evidence()), DONE)
}
