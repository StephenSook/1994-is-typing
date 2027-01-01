//! What the learner says about a save. The record can be in the file while nobody can prove the day of the save. Both stand in
//! one word, so nobody can read the one without the other.
#[allow(dead_code)]
#[path = "../../check/tests/saves/mod.rs"]
mod saves;

use contract::BookSource;
use finder::learn::danger::Press;
use finder::learn::look::Frame;
use finder::learn::proof::{Raw, Run, Step, prove};
use finder::learn::saved::{Said, State};

const TABLE: &str = "CVBCLIEN.DBF";

/// The learner about the real save of S.C.C.V., with this book after it, under this name of the program.
fn said(program: &str, change: impl Fn(&mut BookSource)) -> Said {
    said_of(program, |_| {}, change)
}

/// `more` changes both books, the one before the save too.
fn said_of(program: &str, more: impl Fn(&mut BookSource), change: impl Fn(&mut BookSource)) -> Said {
    said_about("sccv", program, None, more, change)
}

/// The learner about this real save. `number` stands on the last line of the screen, where no box is.
fn said_about(save: &str, program: &str, number: Option<&str>, more: impl Fn(&mut BookSource), change: impl Fn(&mut BookSource)) -> Said {
    said_when(save, program, number, &[], more, change)
}

/// `other` are boxes in which a person approved another word than in the real save.
fn said_when(
    save: &str,
    program: &str,
    number: Option<&str>,
    other: &[(&str, &str)],
    more: impl Fn(&mut BookSource),
    change: impl Fn(&mut BookSource),
) -> Said {
    // The captures are kept for the tests of the checker, and their paths start there.
    std::env::set_current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../check")).expect("folder");
    let (input, mut before, mut after) = saves::replay(save);
    // The cash register has no DBF table, so a person describes its file first.
    let layouts = serde_json::to_vec(&before.tables).expect("layouts");
    more(&mut before);
    more(&mut after);
    change(&mut after);
    for book in [&mut before, &mut after] {
        if save == "dhpos" {
            book.files.insert("*LAYOUTS".into(), layouts.clone());
        }
    }
    let (mut map, mut asked) = (input.map, input.job.values().expect("values").clone());
    other.iter().for_each(|(key, word)| drop(asked.insert((*key).into(), (*word).into())));
    map.program_id = program.into();
    // The screen of the program after a new start: every word in its box.
    let letters = text::Table::by_name(&map.text.storage.table).expect("letters");
    let mut cells = vec![b' '; 25 * 80];
    for b in &map.boxes {
        let value = asked.get(&b.key).cloned().unwrap_or_default();
        let mut words = value.chars();
        let marks = b.mask.clone().unwrap_or_else(|| "X".repeat(value.chars().count()));
        for (n, mark) in marks.chars().enumerate() {
            let sign = if matches!(mark, '9' | 'A' | 'X') { words.next().unwrap_or(' ') } else { mark };
            cells[usize::from(b.at.0) * 80 + usize::from(b.at.1) + n] = letters.byte(sign).expect("letter");
        }
    }
    if let Some(number) = number {
        cells[24 * 80 + 2..][..number.len()].copy_from_slice(number.as_bytes());
    }
    let frame = Frame { rows: 25, cursor: (0, 0), cells, colours: vec![7; 25 * 80] };
    // A new start, one key that no box belongs to, and then this screen.
    let form = Frame { cells: vec![b' '; 25 * 80], ..frame.clone() };
    let again = Run { steps: vec![Step { on: form.clone(), press: Press::Key("End".into()), from: None }], last: Some(frame) };
    let (before, after) = (&before.files, &after.files);
    prove(&Raw { map: &map, before, after, asked: &asked, run: &Run::default(), again: Some((&again, &form)), bad: None }).said
}

/// 01310-100 in São Paulo. The column holds a number, so the phone sends it without the zero.
#[test]
fn a_postcode_that_begins_with_zero_is_saved() {
    let about = |asked: &str, stored: &str| {
        let write = |book: &mut BookSource| {
            let data = book.files.get_mut(TABLE).expect("table");
            let at = data.len() - 1 - 178 + 86;
            data[at..at + 8].copy_from_slice(format!("{stored:>8}").as_bytes());
        };
        said_when("sccv", "sccv", None, &[("postcode", asked)], |_| {}, write).state
    };
    for good in ["1310100", "4001000", "8490999", "13010000"] {
        assert_eq!(about(good, good), State::SavedDateNotProven, "{good}");
    }
    for (asked, stored) in [("13010000", "1310100"), ("1310100", "13010000"), ("1310100", "1310200")] {
        assert_eq!(about(asked, stored), State::NotSaved, "{asked} {stored}");
    }
}

/// The screen shows 1234,56 and the file has 1234.56.
#[test]
fn m6_a_comma_on_the_screen_is_a_point_in_the_file() {
    for n in 1..=5 {
        let good = said_about(&format!("fluxo-{n}"), "fluxo", None, |_| {}, |_| {});
        assert_eq!((good.state, good.why), (State::SavedDateNotProven, None), "fluxo-{n}");
    }
}

/// The new member has the number 24. Another number with these two digits in it is another member.
#[test]
fn m7_the_number_of_another_record_is_no_proof() {
    let about = |number: &str| said_about("camera3-eac-pair-2", "camera3", Some(number), |_| {}, |_| {}).state;
    for good in ["24", "00024", "No. 24"] {
        assert_eq!(about(good), State::SavedDateNotProven, "{good}");
    }
    for bad in ["124", "245", "125", "24A", "24/12/26", "1.24", "24:10"] {
        assert_eq!(about(bad), State::NotSaved, "{bad}");
    }
    // The house number 24 stands in the box of the address. That is no word about the member with the number 24.
    let moved = |book: &mut BookSource| {
        let data = book.files.get_mut("SOCIOS.DBF").expect("members");
        let at = data.windows(18).rposition(|w| w == b"RUA DO EXEMPLO, 7 ").expect("address");
        data[at..at + 18].copy_from_slice(b"RUA DO EXEMPLO, 24");
    };
    let about = |number| said_when("camera3-eac-pair-2", "camera3", number, &[("address", "RUA DO EXEMPLO, 24")], |_| {}, moved).state;
    assert_eq!((about(Some("24")), about(None)), (State::SavedDateNotProven, State::NotSaved));
}

/// The learner does not hear which day the old computer had, so it never says that a date is right.
#[test]
fn m8_a_date_without_a_clock_is_never_proven() {
    let stamp =
        |day: &'static [u8; 8]| move |book: &mut BookSource| book.files.get_mut(TABLE).expect("table")[4483..4491].copy_from_slice(day);
    let head = |day: u8| move |book: &mut BookSource| book.files.get_mut(TABLE).expect("table")[3] = day;
    let all = [said("sccv", |_| {}), said("sccv", stamp(b"19940101")), said("sccv", head(29)), said("sccv", head(30))];
    for (n, said) in all.into_iter().enumerate() {
        assert_eq!((said.state, said.undated, said.why), (State::SavedDateNotProven, vec![TABLE.to_owned()], None), "{n}");
    }
}

/// The cash register has no date of its own in its table, and it changes three files that nobody reads.
#[test]
fn files_that_nobody_has_read_are_named() {
    let good = said_about("dhpos", "dhpos", None, |_| {}, |_| {});
    assert_eq!((good.state, good.why), (State::Saved, None));
    assert_eq!(good.not_read, ["KEYSHOP.POS", "POLE.DAT", "WLSDFKJN.DRY"]);
}

#[test]
fn a_save_with_a_broken_index_is_no_save() {
    for program in ["sccv", "learned"] {
        let good = said(program, |_| {});
        assert_eq!((good.state, &good.why), (State::SavedDateNotProven, &None), "{program}");
        let lost = said(program, |book| book.files.get_mut("CVICLI1.NTX").expect("index")[1024] = 22);
        assert_eq!(lost.state, State::NotSaved, "{program}");
        assert!(lost.why.expect("a reason").starts_with("the checker: "), "{program}");
    }
}

/// The learner works on a copy of the whole folder, so the program stands beside its book. No list of ours names it.
#[test]
fn the_program_beside_the_book_is_no_reason_to_say_no() {
    let put = |bytes: &'static [u8]| move |book: &mut BookSource| drop(book.files.insert("SCCV.EXE".into(), bytes.to_vec()));
    for program in ["sccv", "learned"] {
        let good = said_of(program, put(b"invented"), |_| {});
        assert_eq!((good.state, &good.why), (State::SavedDateNotProven, &None), "{program}");
        let other = said_of(program, put(b"invented"), put(b"changed!"));
        assert_eq!(other.state, State::NotSaved, "{program}");
        assert!(other.why.expect("a reason").contains("SCCV.EXE"), "{program}");
    }
}
