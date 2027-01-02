//! The one proof about a record, with the real checker, for files of records of one length.

use contract::{Checked, FormMap, Vals};
use finder::learn::evidence::{Files, LAYOUTS, landed, tables};
use finder::learn::keys::Press;
use finder::learn::look::Frame;
use finder::learn::map::{Seen, build};
use finder::learn::proof::{Proof, Raw, Run, Step, prove};
use finder::learn::saved::{Said, State};

const LAYOUT: &str = r#"[{"file":"B.DAT","reader":"fixed","keyColumn":"NAME","layout":{"recordBytes":19,"headerBytes":0,"columns":[
 {"name":"NAME","at":0,"len":11,"type":"text-len"},{"name":"BERTH","at":11,"len":2,"type":"i16-le"},{"name":"CREW","at":13,"len":1,"type":"u8"},
 {"name":"CODE","at":14,"len":5,"type":"digits"}]}},
 {"file":"L.DAT","reader":"fixed","keyColumn":"WHAT","layout":{"recordBytes":8,"headerBytes":0,"columns":[{"name":"WHAT","at":0,"len":8,"type":"text"}]}}]"#;

fn row(name: &str, berth: i16, crew: u8, code: &[u8; 5]) -> Vec<u8> {
    let mut got = vec![name.len() as u8];
    got.extend(name.bytes());
    got.resize(11, 0);
    got.extend(berth.to_le_bytes());
    got.push(crew);
    got.extend(code);
    got
}

fn files(rows: &[Vec<u8>]) -> Files {
    Files::from([("B.DAT".into(), rows.concat()), ("L.DAT".into(), b"opened  ".to_vec()), (LAYOUTS.into(), LAYOUT.into())])
}

const KEYS: [&str; 4] = ["name", "berth", "crew", "code"];
const GOOD: [&str; 4] = ["Marlin", "312", "7", "40519"];
/// Row, column and width of the boxes.
const PLACES: [(u8, u8, u8); 4] = [(3, 10, 10), (4, 10, 5), (5, 10, 3), (6, 10, 5)];

fn asked(values: [&str; 4]) -> Vals {
    KEYS.into_iter().zip(values).map(|(a, b)| (a.to_owned(), b.to_owned())).collect()
}

/// The form with these three values in it.
fn shown(values: [&str; 4]) -> Frame {
    let mut f = Frame { rows: 25, cursor: (0, 0), cells: vec![32; 2000], colours: vec![7; 2000] };
    for (r, words) in [(0, "Boats of the harbour"), (3, "Name"), (4, "Berth"), (5, "Crew"), (6, "Code")] {
        f.cells[r * 80..r * 80 + words.len()].copy_from_slice(words.as_bytes());
    }
    for (r, v) in values.iter().enumerate() {
        f.cells[(r + 3) * 80 + 10..(r + 3) * 80 + 10 + v.len()].copy_from_slice(v.as_bytes());
    }
    f
}

const OLD: [(&str, i16, u8, &[u8; 5]); 2] = [("Pike", 11, 2, b"10001"), ("Tench", 12, 3, b"10002")];

fn old() -> Vec<Vec<u8>> {
    OLD.map(|(a, b, c, d)| row(a, b, c, d)).to_vec()
}

fn with(new: Vec<u8>) -> Files {
    files(&[old(), vec![new]].concat())
}

fn map() -> FormMap {
    map_of(&files(&old()), &with(good()))
}

fn map_of(before: &Files, after: &Files) -> FormMap {
    let one = |(at, column): ((u8, u8, u8), &str)| serde_json::json!({ "at": at, "column": column, "required": true, "capitals": false });
    let name = |key: &str| serde_json::json!({ "key": key, "label": key, "oldLabel": key, "at": (3, 10, 10) });
    let seen: Seen = serde_json::from_value(serde_json::json!({
        "formId": "b-new", "formName": "Boats", "programId": "b", "language": "en", "table": "cp437", "tableProof": "person", "keyboard": "us",
        "evidenceId": "e", "provenLetters": "Marlin0123456789", "startKeys": [], "pathKeys": [{ "press": { "key": "Enter" } }],
        "boxes": PLACES.into_iter().zip(["NAME", "BERTH", "CREW", "CODE"]).map(one).collect::<Vec<_>>(), "names": KEYS.map(name),
        "endKeys": [{ "press": { "key": "F10" } }], "leaveKeys": [], "afterSaveAnswers": [], "title": { "row": 0, "col": 0, "text": "Boats of the harbour" },
        "screenPrint": "0".repeat(64), "maskedCells": [], "file": "B.DAT", "keyColumn": "NAME", "openRow": { "by": "last", "keys": [{ "press": { "key": "End" } }] }, "dangerKeys": []
    }))
    .expect("what was seen");
    let built = build(seen, before, std::slice::from_ref(after)).expect("a map");
    assert!(built.map.problems().is_empty(), "{:?}", built.map.problems());
    assert_eq!(built.map.boxes[0].max_bytes, 10, "the first byte of the text is its length");
    assert!(built.map.boxes[0].number.is_none() && built.map.boxes[1].number.is_some());
    built.map
}

fn empty() -> Frame {
    shown([""; 4])
}

fn press(on: &Frame, key: &str) -> Step {
    Step { on: on.clone(), press: Press::Key(key.into()), from: None }
}

/// The keys of one letter after the other, with what the program shows after each of them.
fn type_into(at: usize, shows: &mut [String; 4], text: &str, from: Option<&str>) -> Vec<Step> {
    let one = |c: char| {
        let mut on = shown(std::array::from_fn(|i| shows[i].as_str()));
        on.cursor = (usize::from(PLACES[at].0), usize::from(PLACES[at].1) + shows[at].len());
        shows[at].push(c);
        Step { on, press: Press::Typed(c), from: from.map(str::to_owned) }
    };
    text.chars().map(one).collect()
}

fn no_run() -> Run {
    Run { steps: vec![press(&empty(), "F10")], last: Some(empty()) }
}

/// A good record: what the new row holds, and what the screen shows after a new start.
fn check(new: Vec<u8>, screen: [&str; 4]) -> Proof {
    let again = Run { steps: vec![press(&empty(), "End")], last: Some(shown(screen)) };
    let (before, after, values) = (files(&old()), with(new), asked(GOOD));
    let found = landed(&tables(&before, "cp437"), &tables(&after, "cp437"), Some("B.DAT"), &values).remove(0).found;
    assert!(found.contains_key("name"), "the learner finds the column of a text");
    prove(&Raw {
        map: &map(),
        before: &before,
        after: &after,
        asked: &values,
        run: &no_run(),
        again: Some((&again, &empty(), &after)),
        later: None,
    })
}

fn good() -> Vec<u8> {
    row("Marlin", 312, 7, b"40519")
}

#[test]
fn texts_with_a_length_and_small_numbers_are_a_record() {
    let got = check(good(), GOOD);
    assert!(got.said.state == State::Saved && got.opened_again, "{:?}", got.said.why);
}

#[test]
fn one_wrong_value_is_no_record() {
    let why = |new: Vec<u8>, screen: [&str; 4]| {
        let Said { state, why, .. } = check(new, screen).said;
        assert_eq!(state, State::NotSaved);
        why.unwrap_or_default()
    };
    let mut rest = good();
    rest[9] = b'x'; // letters behind the end of the text
    let said = [
        why(row("Marlin", 313, 7, b"40519"), GOOD), // another number in the file
        why(row("Marlin", 312, 8, b"40519"), GOOD),
        why(good(), ["Marlin", "312", "", "40519"]), // the screen does not show all of it
        why(rest, GOOD),
    ];
    for (n, w) in said.iter().enumerate() {
        assert!(!w.is_empty() && !w.contains("check file names"), "{n}: {w}");
    }
    assert!(said[3].starts_with("the checker:"), "{}", said[3]);
}

/// Dice that fall the same way in every run of the tests.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: usize) -> usize {
        self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 33) as usize % sides
    }
}

/// A new start of a made-up program. It finds the record and shows it, or it only echoes what is typed into an empty form. Some values were typed
/// in that run: before the key that finds the record, or after it.
#[test]
fn only_the_program_itself_can_show_the_record_again() {
    let (map, mut dice, mut seen) = (map(), Dice(11), [0, 0]);
    let now = |shows: &[String; 4]| shown(std::array::from_fn(|i| shows[i].as_str()));
    for turn in 0..3000 {
        let finds = dice.roll(3) > 0;
        let typed: [usize; 4] = std::array::from_fn(|_| [0, 0, 0, 1, 2][dice.roll(5)]); // 0: not typed, 1: before, 2: after
        let mut shows = [""; 4].map(str::to_owned);
        let mut steps = vec![press(&empty(), "Enter")];
        for i in (0..4).filter(|i| typed[*i] == 1) {
            steps.extend(type_into(i, &mut shows, GOOD[i], None));
            steps.push(press(&now(&shows), "Tab"));
        }
        steps.push(press(&now(&shows), "F3"));
        let asked_for = shows.clone();
        if finds {
            shows = GOOD.map(str::to_owned);
        }
        for i in (0..4).filter(|i| typed[*i] == 2) {
            shows[i].clear();
            let at = steps.len();
            steps.extend(type_into(i, &mut shows, GOOD[i], None));
            steps[at].on =
                Frame { cursor: steps[at].on.cursor, ..shown(std::array::from_fn(|i| if finds { GOOD[i] } else { &asked_for[i] })) };
            steps.push(press(&now(&shows), "Tab"));
        }
        let run = Run { steps, last: Some(now(&shows)) };
        let (before, after, values) = (files(&old()), with(good()), asked(GOOD));
        let got = prove(&Raw {
            map: &map,
            before: &before,
            after: &after,
            asked: &values,
            run: &no_run(),
            again: Some((&run, &empty(), &after)),
            later: None,
        });
        // The name finds the record, so it proves nothing by itself. Only a box into which no key went counts. And when somebody types into
        // the record after it came, its values stood there before the last key, so nobody can tell.
        // One letter (the crew) leaves no screen without the record.
        let truth = finds && typed[1..].contains(&0) && ![0, 1, 3].iter().any(|i| typed[*i] == 2);
        assert_eq!(got.opened_again, truth, "turn {turn}: {finds} {typed:?} {:?}", got.said.why);
        assert_eq!(got.said.state == State::Saved, truth, "{:?}", got.said.why);
        seen[usize::from(truth)] += 1;
    }
    assert!(seen.iter().all(|n| *n > 300), "{seen:?}");
}

/// A panel for a search, on other rows than the boxes of the form. It gets these values.
fn search(values: &[(&str, &str)]) -> Vec<Step> {
    let one = |(n, (key, value)): (usize, &(&str, &str))| {
        let typed = value.chars().enumerate().map(|(i, c)| (i, Press::Typed(c))).collect::<Vec<_>>();
        let key = (*key).to_owned();
        typed.into_iter().map(move |(i, press)| Step {
            on: Frame { cursor: (12 + n, 20 + i), ..empty() },
            press,
            from: (!key.is_empty()).then(|| key.clone()),
        })
    };
    values.iter().enumerate().flat_map(one).collect()
}

/// The program can copy what somebody asked for into the form, without any record. Only a value that nobody gave in this run counts.
#[test]
fn a_value_that_was_given_anywhere_proves_nothing() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let opened = |steps: Vec<Step>| {
        let run = Run { steps, last: Some(shown(GOOD)) };
        let form = empty();
        let again = Some((&run, &form, &after));
        let got = prove(&Raw { map: &map, before: &before, after: &after, asked: &values, run: &no_run(), again, later: None });
        assert_eq!(got.opened_again, got.said.state == State::Saved);
        got.opened_again
    };
    let all: Vec<_> = KEYS.into_iter().zip(GOOD).collect();
    assert!(!opened(search(&all)), "red before: all values were given to a search, and the form only repeats them");
    assert!(!opened(search(&all[1..])), "the name is left, and it names the record");
    assert!(opened(search(&all[..3])), "the code was not given");
    assert!(!opened(search(&[("", "Marlin"), ("", "312 7"), ("", "40519")])), "a text of a person holds the same values");
    assert!(opened(search(&[("name", "Marlin")])));
}

/// A key that went in while the cursor stood in a box proves nothing about that box, whatever the key was. And an empty form that shows the
/// same value proves nothing either.
#[test]
fn when_no_box_is_left_nobody_can_tell() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let opened = |touched: &[usize], form: &Frame| {
        let steps = touched.iter().map(|i| {
            let mut s = press(&empty(), "Down");
            s.on.cursor = (usize::from(PLACES[*i].0), usize::from(PLACES[*i].1));
            s
        });
        let run = Run { steps: steps.chain([press(&empty(), "Enter")]).collect(), last: Some(shown(GOOD)) };
        let raw = Raw {
            map: &map,
            before: &before,
            after: &after,
            asked: &values,
            run: &no_run(),
            again: Some((&run, form, &after)),
            later: None,
        };
        let got = prove(&raw);
        assert_eq!(got.opened_again, got.said.state == State::Saved);
        if !got.opened_again {
            assert!(got.said.why.as_deref().is_some_and(|w| w.starts_with("could not tell")), "{:?}", got.said.why);
        }
        got.opened_again
    };
    assert!(opened(&[], &empty()) && opened(&[0, 1, 2], &empty()));
    assert!(!opened(&[1, 2, 3], &empty()), "only the name is left, and the name finds the record");
    assert!(!opened(&[], &shown(GOOD)) && !opened(&[], &shown(["", "312", "7", "40519"])), "the empty form shows the same");
    assert!(opened(&[], &shown(["", "312", "7", "1"])));
}

/// Whatever the screen shows, a number that no box holds proves nothing.
#[test]
fn a_record_without_its_key_in_a_box_is_not_proven() {
    let mut map = map();
    map.boxes.remove(3); // CODE has no box now, and it is the key
    let (before, after, mut values) = (files(&old()), with(good()), asked(GOOD));
    values.remove("code");
    let run = Run { steps: vec![press(&empty(), "End")], last: Some(shown(GOOD)) };
    let form = empty();
    let again = Some((&run, &form, &after));
    for (key, why) in [
        ("NAME", "the checker: field CODE: new row has a value nobody asked for"),
        ("CODE", "no box of the form shows what names the record"),
    ] {
        map.key_column = key.into();
        let raw = Raw { map: &map, before: &before, after: &after, asked: &values, run: &no_run(), again, later: None };
        let said = prove(&raw).said.why.unwrap_or_default();
        assert!(said.ends_with(why), "{key}: {said}");
    }
}

/// An empty form that is not whole does not show that it was empty.
#[test]
fn what_nobody_can_read_says_nothing() {
    let mut map = map();
    let (same, after, good) = (files(&old()), with(good()), asked(GOOD));
    let again = Run { steps: vec![press(&empty(), "End")], last: Some(shown(GOOD)) };
    map.boxes.iter_mut().for_each(|b| b.required = false);
    let short = Frame { rows: 2, cells: vec![32; 160], colours: vec![7; 160], cursor: (0, 0) };
    for (form, opened) in [(empty(), true), (short, false)] {
        let again = Some((&again, &form, &after));
        let got = prove(&Raw { map: &map, before: &same, after: &after, asked: &good, run: &no_run(), again, later: None });
        assert_eq!(got.opened_again, opened);
    }
}

/// Red before: the search screen showed the value already when it came, and the program only repeated the name that was typed there. It
/// found no record, and ten such records made a map. The same screens with another value there before the key are a real search.
#[test]
fn a_value_that_stood_there_before_the_search_proves_nothing() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let search = |stood: [&str; 4]| {
        let mut shows = stood.map(str::to_owned);
        let mut steps = vec![press(&empty(), "F3")];
        steps.extend(type_into(0, &mut shows, GOOD[0], Some("name")));
        steps.push(press(&shown(std::array::from_fn(|i| shows[i].as_str())), "Enter"));
        let run = Run { steps, last: Some(shown(GOOD)) };
        prove(&Raw {
            map: &map,
            before: &before,
            after: &after,
            asked: &values,
            run: &no_run(),
            again: Some((&run, &empty(), &after)),
            later: None,
        })
    };
    let only_repeats = search(["", "312", "7", "40519"]);
    assert!(!only_repeats.opened_again && only_repeats.read_back.is_empty());
    assert!(only_repeats.said.why.is_some_and(|w| w.contains("it stood there before")));
    let found = search(["", "11", "7", "10001"]);
    assert!(found.opened_again, "{:?}", found.said.why);
    assert_eq!(
        found.read_back,
        [("berth".to_owned(), "312".to_owned()), ("code".to_owned(), "40519".to_owned())].into(),
        "7 stood there before"
    );
}

/// Red before: the new start put the file back as it was before the save, and the proof looked only at the files from before that start.
#[test]
fn a_new_start_that_undoes_the_save_is_no_record() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let run = Run { steps: vec![press(&empty(), "End")], last: Some(shown(GOOD)) };
    let again = |now: &Files| {
        prove(&Raw {
            map: &map,
            before: &before,
            after: &after,
            asked: &values,
            run: &no_run(),
            again: Some((&run, &empty(), now)),
            later: None,
        })
        .opened_again
    };
    let change = |file: &str, bytes: Option<&[u8]>| {
        let mut now = after.clone();
        now.remove(file);
        now.extend(bytes.map(|b| (file.to_owned(), b.to_vec())));
        now
    };
    assert!(again(&after), "the same files are the control");
    assert!(!again(&before), "the record is gone");
    assert!(
        !again(&change("B.DAT", None)) && !again(&change("B.DAT", Some(&[old(), vec![row("Marlin", 313, 7, b"40519")]].concat().concat())))
    );
    // Another file that the save changed is as before the save again, and the record still stands.
    let (mut first, mut saved) = (before.clone(), after.clone());
    first.insert("DAY.LOG".into(), b"pike".to_vec());
    saved.insert("DAY.LOG".into(), b"marlin".to_vec());
    let map = map_of(&first, &saved);
    let said = |now: &Files| {
        prove(&Raw {
            map: &map,
            before: &first,
            after: &saved,
            asked: &values,
            run: &no_run(),
            again: Some((&run, &empty(), now)),
            later: None,
        })
        .said
    };
    assert!(said(&saved).state == State::Saved, "{:?}", said(&saved).why);
    let mut back = after.clone();
    back.insert("DAY.LOG".into(), b"pike".to_vec());
    assert_eq!(said(&back).why.as_deref(), Some("after the new start DAY.LOG was again as before the save"));
}

/// Red before: a program that opens its newest record for every Enter passed all ten tests, and nobody had typed what names the record.
#[test]
fn a_record_counts_as_looked_up_only_by_its_own_value_and_as_older_only_with_one_behind_it() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let newer = files(&[old(), vec![good(), row("Carp", 9, 1, b"30303")]].concat());
    let carp = asked(["Carp", "9", "1", "30303"]);
    let prove = |from: Option<&str>, text: &str, later: Option<&Files>, now: &Files| {
        let later = later.map(|files| (files, &carp));
        let mut shows = [""; 4].map(str::to_owned);
        let mut steps = type_into(0, &mut shows, text, from);
        steps.push(press(&shown(std::array::from_fn(|i| shows[i].as_str())), "Enter"));
        let run = Run { steps, last: Some(shown(GOOD)) };
        prove(&Raw { map: &map, before: &before, after: &after, asked: &values, run: &no_run(), again: Some((&run, &empty(), now)), later })
    };
    let said = |got: Proof| (got.opened_again, got.looked_up, got.older);
    assert_eq!(said(prove(Some("name"), GOOD[0], None, &after)), (true, true, false));
    assert_eq!(said(prove(Some("name"), "Mar", None, &after)), (true, false, false), "only a part of the value");
    assert_eq!(said(prove(None, "x", None, &after)), (true, false, false), "the program showed it without being asked");
    assert_eq!(said(prove(Some("name"), GOOD[0], Some(&newer), &newer)), (true, true, true));
    for (later, now) in [(&after, &after), (&newer, &after), (&newer, &files(&[old(), vec![row("Carp", 9, 1, b"30303")]].concat()))] {
        assert_eq!(said(prove(Some("name"), GOOD[0], Some(later), now)), (false, false, false), "the files do not hold both records");
    }
}

/// Red before: nobody compared the second record with what was typed for it. A program that saved the first one once more, or a second one
/// with the same values, and always opened its newest record, passed as one that finds the older record.
#[test]
fn the_record_behind_it_is_the_one_that_was_typed_and_tells_the_two_apart() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let mut shows = [""; 4].map(str::to_owned);
    let mut steps = type_into(0, &mut shows, GOOD[0], Some("name"));
    steps.push(press(&shown([GOOD[0], "", "", ""]), "Enter"));
    let run = Run { steps, last: Some(shown(GOOD)) };
    let said = |next: [&str; 4], rows: &[Vec<u8>], still: &[Vec<u8>]| {
        let [later, now] = [rows, still].map(|more| files(&[old(), vec![good()], more.to_vec()].concat()));
        let (form, next) = (empty(), asked(next));
        let again = Some((&run, &form, &now));
        let raw = Raw { map: &map, before: &before, after: &after, asked: &values, run: &no_run(), again, later: Some((&later, &next)) };
        let got = prove(&raw);
        (got.opened_again, got.older)
    };
    use std::slice::from_ref;
    let (carp, other) = (["Carp", "9", "1", "30303"], row("Carp", 9, 1, b"30303"));
    let twin = row("Carp", 312, 7, b"40519");
    assert_eq!(said(carp, from_ref(&other), from_ref(&other)), (true, true), "the control");
    assert_eq!(said(carp, &[good()], &[good()]), (false, false), "it saved the first record once more");
    assert_eq!(said(GOOD, &[good()], &[good()]), (false, false), "the same key twice");
    assert_eq!(
        said(["Carp", "312", "7", "40519"], from_ref(&twin), from_ref(&twin)),
        (true, false),
        "nothing on the screen tells the two apart"
    );
    assert_eq!(said(carp, from_ref(&other), &[twin]), (false, false), "the new start changed the second one");
    assert_eq!(said(carp, &[other], &[]), (false, false), "the new start lost the second one");
}

/// Red before: Enter brought the record, and then its name went into another box that was still open. That counted as a look for it.
#[test]
fn what_goes_in_behind_the_record_looked_nothing_up() {
    let (map, before, after, values) = (map(), files(&old()), with(good()), asked(GOOD));
    let late = search(&[("name", GOOD[0])]).into_iter().map(|s| Step { on: Frame { cursor: s.on.cursor, ..shown(GOOD) }, ..s });
    let enter = press(&empty(), "Enter");
    let looked_up = |steps: Vec<Step>| {
        let run = Run { steps, last: Some(shown(GOOD)) };
        let got = prove(&Raw {
            map: &map,
            before: &before,
            after: &after,
            asked: &values,
            run: &no_run(),
            again: Some((&run, &empty(), &after)),
            later: None,
        });
        assert!(got.opened_again, "{:?}", got.said.why);
        got.looked_up
    };
    assert!(!looked_up([enter.clone()].into_iter().chain(late).collect()));
    assert!(looked_up([search(&[("name", GOOD[0])]), vec![enter]].concat()), "the control: the same letters before it");
}
