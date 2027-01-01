//! The one proof about a record, with the real checker, for files of records of one length.

use contract::{Checked, FormMap, Vals};
use finder::learn::danger::Press;
use finder::learn::evidence::{Files, LAYOUTS, landed, tables};
use finder::learn::look::Frame;
use finder::learn::map::{Seen, build};
use finder::learn::proof::{Fate, Proof, Raw, Run, Step, prove};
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
    let (before, after) = (files(&old()), with(row("Marlin", 312, 7, b"40519")));
    let one = |(at, column): ((u8, u8, u8), &str)| serde_json::json!({ "at": at, "column": column, "required": true, "capitals": false });
    let name = |key: &str| serde_json::json!({ "key": key, "label": key, "oldLabel": key, "at": (3, 10, 10), "byPerson": false });
    let seen: Seen = serde_json::from_value(serde_json::json!({
        "formId": "b-new", "formName": "Boats", "programId": "b", "language": "en", "table": "cp437", "tableProof": "person", "keyboard": "us",
        "evidenceId": "e", "provenLetters": "Marlin0123456789", "startKeys": [], "pathKeys": [{ "press": { "key": "Enter" } }],
        "boxes": PLACES.into_iter().zip(["NAME", "BERTH", "CREW", "CODE"]).map(one).collect::<Vec<_>>(), "names": KEYS.map(name),
        "endKeys": [{ "press": { "key": "F10" } }], "leaveKeys": [], "afterSaveAnswers": [], "title": { "row": 0, "col": 0, "text": "Boats of the harbour" },
        "screenPrint": "0".repeat(64), "maskedCells": [], "file": "B.DAT", "keyColumn": "NAME", "openRow": { "by": "last", "keys": [{ "press": { "key": "End" } }] }, "dangerKeys": []
    }))
    .expect("what was seen");
    let built = build(seen, &before, std::slice::from_ref(&after)).expect("a map");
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
    prove(&Raw { map: &map(), before: &before, after: &after, asked: &values, run: &no_run(), again: Some((&again, &empty())), bad: None })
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

/// A made-up program gets a wrong value in the box `code`. It takes some letters or all, and then it does one of the things that old programs
/// do with such a record. What it did is known, and the proof sees only files, screens and keys.
#[test]
fn the_proof_agrees_with_every_made_up_program_about_a_wrong_value() {
    let (map, mut dice, mut seen) = (map(), Dice(7), std::collections::BTreeMap::new());
    for turn in 0..6000 {
        let wrong = "ABCDE";
        let takes = [5, 5, 5, dice.roll(6)][dice.roll(4)];
        let mut shows = ["Marlin", "312", "7", ""].map(str::to_owned);
        let mut steps = vec![press(&empty(), "Enter")];
        steps.extend(type_into(3, &mut shows, &wrong[..takes], Some("code")));
        let here = |shows: &[String; 4], cursor: (usize, usize)| Frame { cursor, ..shown(std::array::from_fn(|i| shows[i].as_str())) };
        let mut last = here(&shows, (6, 10 + takes));
        let mut after = files(&old());
        let add = |after: &mut Files, file: &str, bytes: &[u8]| after.get_mut(file).expect("the file").extend(bytes);
        let truth = if takes < 5 {
            // The learner sends the letter a second time and stops there. The one in the browser goes on with the other letters.
            let broke = dice.roll(6) == 0;
            let sent =
                if broke { String::new() } else { [wrong[takes..=takes].repeat(2), wrong[takes..].to_owned()][dice.roll(2)].clone() };
            steps.extend(sent.chars().map(|c| Step { on: last.clone(), press: Press::Typed(c), from: Some("code".into()) }));
            if broke { Fate::CannotSay } else { Fate::Refused }
        } else {
            steps.push(press(&last, "Enter"));
            match dice.roll(5) {
                // The program does not let us go on.
                0 => Fate::Refused,
                // It empties the box.
                1 => {
                    shows[3].clear();
                    last = here(&shows, (3, 10));
                    Fate::Refused
                }
                // The run breaks on the way.
                2 => {
                    last = here(&shows, (3, 10));
                    Fate::CannotSay
                }
                // It goes on to the key that saves.
                _ => {
                    last = here(&shows, (3, 10));
                    steps.push(press(&last, "F10"));
                    Fate::Refused
                }
            }
        };
        // What the files say comes before the screens.
        let mut truth = truth;
        match dice.roll(12) {
            0 | 1 => {
                let code = [*b"ABCDE", *b"AB   "][dice.roll(2)];
                add(&mut after, "B.DAT", &row("Marlin", 312, 7, &code));
                truth = Fate::Accepted;
            }
            2 | 3 => {
                let code = [[0; 5], *b"00000", *b"     "][dice.roll(3)];
                add(&mut after, "B.DAT", &row("Marlin", [0, 312][dice.roll(2)], 7, &code));
                truth = if truth == Fate::Refused { Fate::Unfinished } else { truth };
            }
            4 => {
                let at = dice.roll(2) * 19;
                let new = row("Marlin", 312, 7, [b"ABCDE", b"10001"][dice.roll(2)]);
                after.get_mut("B.DAT").expect("the file")[at..at + 19].copy_from_slice(&new);
                truth = Fate::Changed;
            }
            5 => {
                let note = [b"ABCDE   ", b"a row   "][dice.roll(2)];
                add(&mut after, "L.DAT", note);
                truth = if note[0] == b'A' {
                    Fate::Accepted
                } else if truth == Fate::Refused {
                    Fate::Unfinished
                } else {
                    truth
                };
            }
            6 => {
                after.get_mut("B.DAT").expect("the file").pop();
                truth = Fate::CannotSay;
            }
            7 => {
                after.insert("WORK.TMP".into(), [&b"1 "[..], wrong.to_lowercase().as_bytes()].concat());
                truth = Fate::CannotSay;
            }
            8 => {
                after.insert("WORK.TMP".into(), b"1".to_vec());
            }
            _ => {}
        }
        // Many programs clear the form at the end, whatever they did.
        if takes == 5 && steps.len() > 7 && dice.roll(2) == 0 {
            last = empty();
        }
        let run = Run { steps, last: (dice.roll(20) > 0).then_some(last) };
        if run.last.is_none() && matches!(truth, Fate::Refused | Fate::Unfinished) {
            truth = Fate::CannotSay;
        }
        let values = asked(["Marlin", "312", "7", wrong]);
        let got =
            prove(&Raw { map: &map, before: &files(&old()), after: &after, asked: &values, run: &run, again: None, bad: Some("code") });
        let bad = got.bad.expect("a wrong value");
        assert_eq!(bad.fate, truth, "turn {turn}, {takes} letters: {}", bad.how);
        assert_eq!(got.said.state, State::NotSaved);
        *seen.entry(format!("{truth:?}")).or_insert(0) += 1;
    }
    assert!(seen.len() == 5 && seen.values().all(|n| *n > 300), "{seen:?}");
}

/// A new start of a made-up program. It finds the record and shows it, or it only echoes what is typed into an empty form. Some values were typed
/// in that run: before the key that finds the record, or after it.
#[test]
fn only_the_program_itself_can_show_the_record_again() {
    let (map, mut dice, mut seen) = (map(), Dice(11), [0, 0]);
    for turn in 0..3000 {
        let finds = dice.roll(3) > 0;
        let typed: [usize; 4] = std::array::from_fn(|_| [0, 0, 0, 1, 2][dice.roll(5)]); // 0: not typed, 1: before, 2: after
        let mut shows = [""; 4].map(str::to_owned);
        let mut steps = vec![press(&empty(), "Enter")];
        for i in (0..4).filter(|i| typed[*i] == 1) {
            steps.extend(type_into(i, &mut shows, GOOD[i], None));
            steps.push(press(&empty(), "Tab"));
        }
        steps.push(press(&empty(), "F3"));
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
            steps.push(press(&empty(), "Tab"));
        }
        let run = Run { steps, last: Some(shown(std::array::from_fn(|i| shows[i].as_str()))) };
        let (before, after, values) = (files(&old()), with(good()), asked(GOOD));
        let got = prove(&Raw {
            map: &map,
            before: &before,
            after: &after,
            asked: &values,
            run: &no_run(),
            again: Some((&run, &empty())),
            bad: None,
        });
        // The name finds the record, so it proves nothing by itself.
        let truth = finds && typed[1..].contains(&0) && !typed.contains(&2);
        assert_eq!(got.opened_again, truth, "turn {turn}: {finds} {typed:?} {:?}", got.said.why);
        assert_eq!(got.said.state == State::Saved, truth, "{:?}", got.said.why);
        seen[usize::from(truth)] += 1;
    }
    assert!(seen.iter().all(|n| *n > 300), "{seen:?}");
}

/// The neighbour of a box begins one place behind its last column.
#[test]
fn a_letter_beside_the_box_is_no_letter_for_the_box() {
    let mut steps = type_into(3, &mut ["Marlin", "312", "7", ""].map(str::to_owned), "A", Some("code"));
    steps.push(steps[0].clone());
    for (col, fate) in [(9, Fate::CannotSay), (10, Fate::Refused), (14, Fate::Refused), (15, Fate::CannotSay)] {
        for s in &mut steps {
            s.on.cursor = (6, col);
        }
        let run = Run { steps: steps.clone(), last: Some(steps[0].on.clone()) };
        let values = asked(["Marlin", "312", "7", "ABCDE"]);
        let same = files(&old());
        let got = prove(&Raw { map: &map(), before: &same, after: &same, asked: &values, run: &run, again: None, bad: Some("code") });
        assert_eq!(got.bad.expect("a wrong value").fate, fate, "column {col}");
    }
}

/// A dBase table with a name, a code and a long text in its own file. The mark `x` is none that the format knows, so a table with such a row
/// cannot be read.
fn dbf(rows: &[(&str, &str, u32, char)]) -> Vec<u8> {
    let mut got = vec![0x83, 126, 12, 31];
    got.extend((rows.len() as u32).to_le_bytes());
    got.extend([129u16.to_le_bytes(), 26u16.to_le_bytes()].concat());
    got.resize(32, 0);
    for (name, kind, len) in [("NAME", b'C', 10), ("CODE", b'C', 5), ("NOTE", b'M', 10)] {
        let mut field = name.as_bytes().to_vec();
        field.resize(11, 0);
        field.extend([kind, 0, 0, 0, 0, len]);
        field.resize(32, 0);
        got.extend(field);
    }
    got.push(13);
    for (name, code, note, mark) in rows {
        got.extend(format!("{mark}{name:<10}{code:<5}{:>10}", if *note == 0 { String::new() } else { note.to_string() }).bytes());
    }
    got.push(26);
    got
}

/// What nobody can read is no refusal, and never "nothing was left". Only an unfinished row that explains it is an answer.
#[test]
fn a_dbase_file_that_nobody_can_read_is_an_answer_only_when_its_new_rows_explain_it() {
    let mut map = map();
    map.file = "D.DBF".into();
    map.boxes[3].column = "CODE".into();
    let shop = [("Pike", "10001", 1, ' '), ("Tench", "10002", 0, ' ')];
    let memo = [vec![0; 512], b"an old note\x1a".to_vec()].concat();
    let before = Files::from([("D.DBF".into(), dbf(&shop)), ("D.DBT".into(), memo.clone())]);
    assert_eq!(tables(&before, "cp437").len(), 1, "the reader knows this file");
    let fate = |after: &Files| {
        let steps = type_into(3, &mut ["Marlin", "312", "7", ""].map(str::to_owned), "A", Some("code"));
        let steps = [steps.clone(), steps].concat();
        let run = Run { last: Some(steps[0].on.clone()), steps };
        let asked = asked(["Marlin", "312", "7", "ABCDE"]);
        prove(&Raw { map: &map, before: &before, after, asked: &asked, run: &run, again: None, bad: Some("code") })
            .bad
            .expect("a wrong value")
    };
    let with = |file: &str, bytes: Vec<u8>| {
        let mut f = before.clone();
        f.insert(file.into(), bytes);
        f
    };
    let changed = |rows: &[(&str, &str, u32, char)], at: usize, by: u8| {
        let mut d = dbf(rows);
        d[at] = d[at].wrapping_add(by);
        with("D.DBF", d)
    };
    assert_eq!(fate(&before).fate, Fate::Refused);
    assert_eq!(fate(&changed(&shop, 3, 1)).fate, Fate::Refused, "another date, and everything can be read");
    let unfinished = [shop[0], shop[1], ("Marlin", "", 0, 'x')];
    for (at, by) in [(0, 0), (1, 1), (3, 1)] {
        let got = fate(&changed(&unfinished, at, by));
        assert_eq!((got.fate, got.left), (Fate::Unfinished, vec!["NAME".to_owned()]), "byte {at}");
    }
    assert_eq!(fate(&with("D.DBF", dbf(&[shop[0], shop[1], ("Marlin", "ABC", 0, 'x')]))).fate, Fate::Accepted);
    assert_eq!(fate(&with("D.DBF", dbf(&[shop[0], ("Tench", "ABCDE", 0, 'x')]))).fate, Fate::Changed);
    // Each group of bytes in the head, alone and together with an unfinished row: version, number of rows, size of the head and of a row, what
    // is reserved, the fields, the end of the fields. What the reader does not look at is no reason to call the file unreadable when it stands alone.
    for (at, alone) in
        [(0, true), (4, true), (5, true), (8, true), (10, true), (43, true), (48, true), (128, true), (14, false), (28, false), (60, false)]
    {
        for by in [1, 255] {
            if alone {
                assert_eq!(fate(&changed(&shop, at, by)).fate, Fate::CannotSay, "only byte {at}");
            }
            assert_eq!(fate(&changed(&unfinished, at, by)).fate, Fate::CannotSay, "byte {at} and a row");
        }
    }
    // The long texts: changed so that nobody can read them, cut off, gone. Alone, and beside an unfinished row.
    for rows in [&shop[..], &unfinished[..]] {
        let mut gone = with("D.DBF", dbf(rows));
        gone.remove("D.DBT");
        let mut all = vec![gone];
        for bytes in [memo[..512].to_vec(), memo[..memo.len() - 1].to_vec(), Vec::new()] {
            all.push(with("D.DBF", dbf(rows)));
            all.last_mut().expect("files").insert("D.DBT".into(), bytes);
        }
        for (n, after) in all.iter().enumerate() {
            assert_eq!(fate(after).fate, Fate::CannotSay, "{n} with {} rows", rows.len());
        }
    }
    // A table that nobody could read before the run either.
    let mut odd = with("E.DBF", b"none".to_vec());
    assert_eq!(fate(&odd).fate, Fate::CannotSay);
    odd.remove("E.DBF");
    odd.remove("D.DBF");
    assert_eq!(fate(&odd).fate, Fate::CannotSay, "the table is gone");
}

/// A short value cannot be looked for in a file that nobody can read. And an empty form that nobody can read does not show that it was empty.
#[test]
fn what_nobody_can_read_says_nothing() {
    let mut map = map();
    let same = files(&old());
    let values = asked(["Marlin", "312", "AB", "40519"]);
    let steps = type_into(2, &mut ["Marlin", "312", "", ""].map(str::to_owned), "A", Some("crew"));
    let run = Run { last: Some(steps[0].on.clone()), steps: [steps.clone(), steps].concat() };
    let mut after = same.clone();
    let fate = |after: &Files| {
        prove(&Raw { map: &map, before: &same, after, asked: &values, run: &run, again: None, bad: Some("crew") }).bad.expect("bad").fate
    };
    assert_eq!(fate(&after), Fate::Refused);
    after.insert("WORK.TMP".into(), b"1".to_vec());
    assert_eq!(fate(&after), Fate::CannotSay);

    let again = Run { steps: vec![press(&empty(), "End")], last: Some(shown(GOOD)) };
    let (after, good) = (with(good()), asked(GOOD));
    map.boxes.iter_mut().for_each(|b| b.required = false);
    let short = Frame { rows: 2, cells: vec![32; 160], colours: vec![7; 160], cursor: (0, 0) };
    for (form, opened) in [(empty(), true), (short, false)] {
        let got =
            prove(&Raw { map: &map, before: &same, after: &after, asked: &good, run: &no_run(), again: Some((&again, &form)), bad: None });
        assert_eq!(got.opened_again, opened);
    }
}
