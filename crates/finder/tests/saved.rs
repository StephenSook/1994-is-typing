//! What the learner says about a save. The record can be in the file while nobody can prove the day of the save. Both stand in
//! one word, so nobody can read the one without the other.
#[allow(dead_code)]
#[path = "../../check/tests/saves/mod.rs"]
mod saves;

use contract::BookSource;
use finder::learn::look::Frame;
use finder::learn::saved::{Said, State, saved};

const TABLE: &str = "CVBCLIEN.DBF";

/// The learner about the real save of S.C.C.V., with this book after it, under this name of the program.
fn said(program: &str, change: impl Fn(&mut BookSource)) -> Said {
    // The captures are kept for the tests of the checker, and their paths start there.
    std::env::set_current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../check")).expect("folder");
    let (input, before, mut after) = saves::replay("sccv");
    change(&mut after);
    let (mut map, asked) = (input.map, input.job.values().expect("values").clone());
    map.program_id = program.into();
    // The screen of the program after a new start: every word in its box.
    let letters = text::Table::by_name("cp860").expect("letters");
    let mut cells = vec![b' '; 25 * 80];
    for b in &map.boxes {
        let mut words = asked[&b.key].chars();
        let marks = b.mask.clone().unwrap_or_else(|| "X".repeat(asked[&b.key].chars().count()));
        for (n, mark) in marks.chars().enumerate() {
            let sign = if matches!(mark, '9' | 'A' | 'X') { words.next().unwrap_or(' ') } else { mark };
            cells[usize::from(b.at.0) * 80 + usize::from(b.at.1) + n] = letters.byte(sign).expect("letter");
        }
    }
    let frame = Frame { rows: 25, cursor: (0, 0), cells, colours: vec![7; 25 * 80] };
    saved(&map, &before.files, &after.files, &asked, Some(&frame))
}

#[test]
fn a_save_with_an_old_day_is_not_said_to_be_simply_saved() {
    for program in ["sccv", "learned"] {
        let good = said(program, |_| {});
        assert_eq!((good.state, good.undated.len(), &good.why), (State::Saved, 0, &None), "{program}");
        let old = said(program, |book| book.files.get_mut(TABLE).expect("table")[3] = 30);
        assert_eq!((old.state, old.undated, old.why), (State::SavedDateNotProven, vec![TABLE.to_owned()], None), "{program}");
        let lost = said(program, |book| book.files.get_mut("CVICLI1.NTX").expect("index")[1024] = 22);
        assert_eq!(lost.state, State::NotSaved, "{program}");
        assert!(lost.why.expect("a reason").starts_with("the checker: "), "{program}");
    }
}
