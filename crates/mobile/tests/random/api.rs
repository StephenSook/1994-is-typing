//! The few calls that the test needs, made by hand. Only the reader makes a screen outside of this crate.
use super::program::{job_json, map, pictures_json, values, walk};
use crate::{Doubt, OldScreen, Seen, Session, WalkRules, WriteMode};
use std::sync::Arc;

pub struct From {
    pub reader: u64,
    pub run: u64,
    pub since: u64,
    pub taken: u64,
}

pub fn start() -> Session {
    let rules = WalkRules { full_box_moves_on: true, pass_after: walk().pass_after };
    let map = serde_json::to_string(&map()).unwrap();
    Session::start(&map, &job_json("old_pc", &values()), WriteMode::OldPc, rules, &pictures_json()).unwrap()
}

pub fn clear(screen: &screen::Screen, at: &From) -> Seen {
    let &From { reader, run, since, taken } = at;
    Seen::Clear { screen: Arc::new(OldScreen { screen: screen.clone(), table: "cp860", since, taken, reader, run }) }
}

pub fn unsure(doubt: Doubt, at: &From) -> Seen {
    Seen::NotSure { doubt, cells: Vec::new(), reader: at.reader, run: at.run, taken: at.taken }
}

pub fn key_sent(session: &Session, at: u64) {
    session.key_sent(at).unwrap();
}
