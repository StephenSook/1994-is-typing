//! The set of exact pictures: what it must hold, and that the real recording fits it.
use super::*;

/// The recording of the real program, page by page, without the stand-in. The values of the job are the recorded ones.
/// It shows that the boxes look as this crate draws them, in letters and colours.
#[test]
fn the_real_recording_goes_through_to_the_read_back() {
    let times = program::times();
    let mut s = session();
    let mut keys = Vec::new();
    let mut end = None;
    for (i, &at) in times.iter().enumerate() {
        // While somebody types, a page stands for less than a tenth of a second. Here only the ones that stand still count,
        // and the one with the whole number for the lookup, which the recording leaves at once.
        let stands = times.get(i + 1).is_none_or(|next| next - at >= 150);
        if !stands && at != 15_158 {
            continue;
        }
        let (cells, colours) = program::recorded(at);
        let cells: Vec<u8> = cells.into_iter().map(|b| if b == 0 { 32 } else { b }).collect();
        let screen = Screen::from_parts(&cells, &colours, Rows::R25, (0, 0), &program::table()).unwrap();
        loop {
            match settled_end(&mut s, &screen) {
                Action::Press(key) => keys.push(key.key().clone()),
                Action::Wait => break,
                other => {
                    end.get_or_insert(other);
                    break;
                }
            }
        }
    }
    assert!(matches!(end, Some(Action::ReadBack { .. })), "{keys:?} {end:?}");
    let mut old = Program::new();
    run(&mut session(), &mut old);
    assert_eq!(keys, old.keys);
}

/// A phase without its picture does not start, and neither does a picture that shows something else.
#[test]
fn every_picture_is_needed() {
    let start = |all: &[oldscreen::driver::Picture]| Session::start(map(), job(&values()), Mode::OldPc, walk(), all).err();
    assert_eq!(start(&pictures()), None);
    for i in 0..pictures().len() {
        let mut all = pictures();
        let gone = all.remove(i);
        let why = start(&all);
        assert!(matches!(why, Some(Refused::Map(_))), "{:?} {why:?}", gone.at);
        let mut all = pictures();
        all.push(gone);
        assert!(matches!(start(&all), Some(Refused::Map(_))), "twice the same moment");
        let mut all = pictures();
        all[i].cells = vec![32; 2000];
        assert!(matches!(start(&all), Some(Refused::Map(_))), "an empty {:?}", all[i].at);
        for size in [0, 1999, 2001, 3440] {
            let mut all = pictures();
            all[i].cells.resize(size, 32);
            assert!(matches!(start(&all), Some(Refused::Map(_))));
        }
    }
}

/// The list names every key that can follow the save, and nothing else ever goes out there.
#[test]
fn the_list_of_keys_after_the_save_is_complete() {
    let text = |t: &str| Key::Text(t.into());
    let list = session().keys_after_save();
    let names: Vec<&str> = list.iter().map(|k| k.0.as_str()).collect();
    assert_eq!(names, ["question 'Deseja continuar'", "openRow[0]", "box code", "box code"]);
    let keys: Vec<Key> = list.into_iter().map(|k| k.1).collect();
    assert_eq!(keys, [text("N"), enter(), text("23"), enter()]);
    let mut old = Program::new();
    run(&mut session(), &mut old);
    assert!(old.keys.ends_with(&keys));
    assert_eq!(old.keys[old.keys.len() - keys.len() - 1], text("S"));
    // After the save, every page of the recording, in any order and for as long as it likes, gets only a key of the list.
    for start in [At::GoOn, At::Menu, At::Code, At::Known] {
        for at in program::times() {
            let mut s = session();
            let mut old = Program::new();
            until(&mut s, &mut old, |p| p.at == start && !p.book.is_empty());
            let sent = old.keys.iter().rposition(|k| *k == text("S")).unwrap() + 1;
            let next = keys.get(old.keys.len() - sent);
            let (cells, colours) = program::recorded(at);
            let screen = Screen::from_parts(&cells, &colours, Rows::R25, (0, 0), &program::table()).unwrap();
            if let Some(key) = (0..2 * QUIET).find_map(|_| key(&s.see(Look::Clear(&screen)))) {
                assert_eq!(Some(&key), next, "{start:?} {at}");
            }
        }
    }
}

/// A yes, or the key that saves, has no place after the save.
#[test]
fn a_map_that_could_add_again_does_not_start() {
    let start = |m| Session::start(m, job(&values()), Mode::OldPc, walk(), &pictures()).err();
    for again in ["S", "s"] {
        let mut m = map();
        m.after_save_answers[1].press = vec![Key::Text(again.into())];
        assert!(matches!(start(m), Some(Refused::Map(why)) if why.contains("adds or saves")));
        let mut m = map();
        m.open_row.keys[0].press = Key::Text(again.into());
        assert!(matches!(start(m), Some(Refused::Map(why)) if why.contains("adds or saves")));
    }
    // Two keys for one question: the second one would go out without a picture.
    let mut m = map();
    m.after_save_answers[1].press.push(enter());
    assert!(matches!(start(m), Some(Refused::Map(_))));
    // A clock over a box would hide the value.
    let mut m = map();
    m.masked_cells.push((9, 30, 4));
    assert!(matches!(start(m), Some(Refused::Map(_))));
    let mut m = map();
    m.masked_cells = (0..3).map(|r| (r, 0, 80)).collect();
    assert!(matches!(start(m), Some(Refused::Map(_))));
}
