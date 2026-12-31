//! Only a box on the verified empty form can receive a value from the job.
use super::{ENTER, Key, Next, Phase, Rules, Screen, Session, Why};
use crate::form::box_name;

impl Session {
    pub(super) fn open_step(&mut self, i: usize, screen: &Screen, lines: &[String]) -> Next {
        let steps = &self.plan.map.open_row.keys;
        if let Some(name) = box_name(&steps[i].press) {
            let Some(index) = self.plan.boxes.iter().position(|b| b.key == name) else {
                return Next::Stop(Why::UnknownScreen, None, None);
            };
            if !Self::due(&steps[i], lines) {
                return Next::Wait(Why::UnknownScreen, None);
            }
            return self.lookup(index, Some(i), screen);
        }
        let last = if self.plan.open_by.is_some() { Phase::AskForRow } else { Phase::ReadBack };
        self.step_back(&steps[i], if i + 1 == steps.len() { last } else { Phase::Open(i + 1) }, screen, lines)
    }

    pub(super) fn lookup(&mut self, i: usize, step: Option<usize>, screen: &Screen) -> Next {
        if !self.plan.is_form(screen) || !self.plan.boxes.iter().all(|b| b.is_empty(screen)) {
            return Next::Wait(Why::NotTheForm, None);
        }
        self.accept(screen);
        let text = Key::Text(self.plan.boxes[i].asked.clone());
        Next::Press(vec![text], Phase::RowTyped(i, step), true, self.on_form(0))
    }

    pub(super) fn row_typed(&self, i: usize, step: Option<usize>, screen: &Screen) -> Next {
        let b = &self.plan.boxes[i];
        if !b.holds(screen) {
            return Next::Wait(Why::ShowsSomethingElse, Some(b.key.clone()));
        }
        let steps = &self.plan.map.open_row.keys;
        let next = step.map_or(steps.len(), |n| n + 1);
        let then = |n| if n < steps.len() { Phase::Open(n) } else { Phase::ReadBack };
        let enter = steps.get(next).filter(|s| s.press == ENTER);
        if step.is_some() && enter.is_none() {
            return Next::Go(then(next));
        }
        // A full lookup can already have opened the row.
        if b.is_full() && self.walk.full_box_moves_on {
            return Next::Go(then(next + 1));
        }
        let rules = Rules {
            form: Some(i..i + 1),
            own: enter.and_then(|s| s.wait_for.clone()),
            line: enter.and_then(|s| s.line.clone()),
            ..self.on_form(0)
        };
        Next::Press(vec![ENTER], then(next + 1), true, rules)
    }
}
