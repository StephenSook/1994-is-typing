//! Every answer of the reader says which reader, which run and which time. A key needs the newest ones.
use super::*;

struct Bench {
    session: crate::Session,
    old: Program,
    at: From,
}

impl Bench {
    /// The first key is due with the next good look.
    fn new() -> Self {
        Self { session: api::start(), old: Program::new(), at: From { reader: 1, run: 0, since: 0, taken: 0 } }
    }

    fn see(&mut self, taken: u64) -> Result<Action, crate::CoreError> {
        (self.at.since, self.at.taken) = (taken, taken);
        self.session.see(api::clear(&self.old.screen(), &self.at))
    }

    fn doubt(&mut self, doubt: Doubt, reader: u64, taken: u64) -> Result<Action, crate::CoreError> {
        self.session.see(api::unsure(doubt, &From { reader, run: self.at.run, since: taken, taken }))
    }

    /// Goes on until `there`, one picture each 10 parts of time. Returns the time of the last key.
    fn until(&mut self, there: impl Fn(&Program) -> bool) -> u64 {
        for n in 1..5_000 {
            if let Ok(Action::Send { press }) = self.see(10 * n) {
                self.old.press(&key(press));
                api::key_sent(&self.session, 10 * n + 5);
                self.at.run += 1;
                if there(&self.old) {
                    return 10 * n + 5;
                }
            }
        }
        panic!("it never came there");
    }
}

fn sends(action: &Result<Action, crate::CoreError>) -> bool {
    matches!(action, Ok(Action::Send { .. }))
}

/// The pictures wait in a buffer over the Enter, and the reader gets them after `start_again`.
#[test]
fn pictures_from_before_the_key_are_not_used() {
    let mut b = Bench::new();
    // Enter after the name. Nothing on the screen shows whether it went in.
    let sent = b.until(|old| old.at == At::Fill(2));
    for taken in sent - 4..=sent {
        assert!(!sends(&b.see(taken)), "{taken}");
    }
    // The newest of three equal pictures is not enough. All of them must be later than the key.
    for taken in sent + 1..=sent + 9 {
        b.at.taken = taken;
        b.at.since = sent;
        assert!(!sends(&b.session.see(api::clear(&b.old.screen(), &b.at))));
    }
    let later: Vec<_> = (sent + 10..sent + 15).map(|taken| b.see(taken)).collect();
    assert!(later[..4].iter().all(|a| *a == Ok(Action::Wait)) && sends(&later[4]), "{later:?}");
}

/// Until somebody says when the key went out, no picture can be later than it.
#[test]
fn no_key_before_the_last_one_is_told() {
    let mut b = Bench::new();
    let first = (1..=5).map(|taken| b.see(taken)).last().unwrap();
    assert!(sends(&first));
    b.at.run += 1;
    b.old.press(&Key::Key(contract::NamedKey::Enter));
    assert!((6..40).all(|taken| b.see(taken) == Ok(Action::Wait)));
}

/// A lamp shows in the newest picture. Its result comes first, and five older good ones come after it.
#[test]
fn a_newer_doubt_cancels_older_clear_pictures() {
    for at_once in [false, true] {
        let mut b = Bench::new();
        if !at_once {
            b.until(|old| old.at == At::Fill(1));
        }
        let start = 60_000;
        for n in 1..=4 {
            assert!(!sends(&b.see(start + n)));
        }
        assert!(b.doubt(Doubt::Cells, 1, start + 100).is_ok());
        for n in 5..20 {
            assert!(!sends(&b.see(start + n)), "{n}");
        }
        // Newer ones count again, from the start.
        let later: Vec<_> = (101..106).map(|n| b.see(start + n)).collect();
        assert!(later[..4].iter().all(|a| *a == Ok(Action::Wait)) && sends(&later[4]), "{later:?}");
    }
}

#[test]
fn a_doubt_of_another_reader_after_a_key_is_a_moved_camera() {
    for doubt in [Doubt::Cells, Doubt::Counting, Doubt::NoScreen, Doubt::Moved] {
        let mut b = Bench::new();
        let sent = b.until(|old| old.at == At::Fill(1));
        let action = b.doubt(doubt, 2, sent + 10);
        assert!(matches!(action, Ok(Action::NeedsPerson { why: crate::WhyStopped::CameraMoved, .. })), "{doubt:?} {action:?}");
        assert!((20..60).all(|n| !sends(&b.see(sent + n))));
    }
}

/// Five quiet looks are five looks of one reader in one run.
#[test]
fn looks_of_two_readers_or_runs_are_not_added() {
    for change in [|b: &mut Bench| b.at.reader += 1, |b: &mut Bench| b.at.run += 1] {
        let mut b = Bench::new();
        assert!((1..=4).all(|n| b.see(n) == Ok(Action::Wait)));
        change(&mut b);
        let later: Vec<_> = (5..10).map(|n| b.see(n)).collect();
        assert!(later[..4].iter().all(|a| *a == Ok(Action::Wait)) && sends(&later[4]), "{later:?}");
    }
}

/// The time of a key that nobody asked for, or from before the picture that asked for it, is a mistake of the caller.
#[test]
fn a_wrong_time_of_a_key_is_an_error() {
    let mut b = Bench::new();
    assert_eq!(b.session.key_sent(9), Err(crate::CoreError::KeyTime));
    assert!(sends(&(11..=15).map(|taken| b.see(taken)).last().unwrap()));
    assert_eq!(b.session.key_sent(14), Err(crate::CoreError::KeyTime));
    assert_eq!(b.session.key_sent(15), Ok(()));
    assert_eq!(b.session.key_sent(16), Err(crate::CoreError::KeyTime));
}
