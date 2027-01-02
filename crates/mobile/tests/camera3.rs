//! The gate that could type into a real old computer is not in the product (docs/plan/MOBILE.md). These tests keep what it does with
//! small letters, and that it refuses Camera 3 as its map is.
//!
//! The phone's gate against the real Camera 3, in capitals. The screens were recorded from the unchanged program by
//! spikes/eac/run.mjs, one after each key. A key that is not the recorded one ends the test.
#![allow(clippy::unwrap_used)]
use contract::{FormMap, Key, Letters, Mode, OldPcJob, Rows, Vals};
use oldscreen::driver::{Action, Look, Session, Stop, Walk, Why};
use oldscreen::form::Refused;
use screen::Screen;
use std::path::PathBuf;
use text::Table;

fn file(path: &str) -> String {
    std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..").join(path)).unwrap()
}

/// The map with the words that its way back to the record still lacks. They stand on the recorded screens.
fn with_words() -> FormMap {
    let mut map: FormMap = contract::read(&file("programs/camera3/map.json")).unwrap();
    for (step, words) in [(1, "Modifica Dados dos S\u{f3}cios"), (2, "Consulta Dados do Cadastro"), (5, "FINAL")] {
        assert_eq!(map.open_row.keys[step].wait_for.replace(words.into()), None);
    }
    map
}

/// The same without its danger key, whose word stands in the menu in front of the form. This is for these tests of letters only:
/// with the map as it is, the gate types nothing in Camera 3 (`no_product_path_uses_this_gate_and_it_types_nothing_with_the_map_as_it_is`).
fn map() -> FormMap {
    FormMap { danger_keys: Vec::new(), ..with_words() }
}

/// After the name the cursor stands in the program's own number.
fn walk() -> Walk {
    Walk { full_box_moves_on: true, pass_after: vec!["name".into()] }
}

fn job(values: &Vals) -> OldPcJob {
    let json = serde_json::json!({
        "id": "0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02", "deviceId": "2e8c3fa0-5179-4ebd-8c83-4d9f70613c24",
        "shopId": "5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "placeVersion": 1, "place": "old_pc", "kind": "add",
        "formId": "member", "formVersion": 1, "values": values,
    });
    serde_json::from_value(json).unwrap()
}

fn bytes(hex: &str) -> Vec<u8> {
    (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect()
}

/// What was typed, and the screen after each key. A camera sees an empty cell as a space.
struct Recorded {
    values: Vals,
    keys: Vec<Key>,
    screens: Vec<Screen>,
}

fn recorded(name: &str) -> Recorded {
    let told: serde_json::Value = serde_json::from_str(&file(&format!("crates/mobile/tests/recorded/camera3-{name}.json"))).unwrap();
    let table = Table::by_name("cp860").unwrap();
    let (mut keys, mut screens) = (Vec::new(), Vec::new());
    let mut page = vec![[32, 7]; 2000];
    for now in told["screens"].as_array().unwrap() {
        keys.extend(now.get("key").map(|k| serde_json::from_value::<Key>(k.clone()).unwrap()));
        for (row, line) in now["rows"].as_object().unwrap() {
            let [letters, colours] = [0, 1].map(|i| bytes(line[i].as_str().unwrap()));
            let start = row.parse::<usize>().unwrap() * 80;
            for (cell, pair) in page[start..start + 80].iter_mut().zip(letters.iter().zip(colours)) {
                *cell = [if *pair.0 == 0 { 32 } else { *pair.0 }, pair.1];
            }
        }
        screens.push(Screen::from_vram(&page.concat(), Rows::R25, &table).unwrap());
    }
    assert_eq!(screens.len(), keys.len() + 1);
    Recorded { values: serde_json::from_value(told["values"].clone()).unwrap(), keys, screens }
}

/// How many keys went out, and the end.
fn run(map: FormMap, values: &Vals, old: &Recorded) -> (usize, Action) {
    let mut session = Session::start(map, job(values), Mode::OldPc, walk()).unwrap();
    let mut at = 0;
    for _ in 0..20_000 {
        match session.see(Look::Clear(&old.screens[at])) {
            Action::Press(key) => {
                assert_eq!(key.key(), &old.keys[at], "key {at}");
                at += 1;
            }
            Action::Wait | Action::Unsure => {}
            end => return (at, end),
        }
    }
    panic!("it never ended");
}

#[test]
fn no_product_path_uses_this_gate_and_it_types_nothing_with_the_map_as_it_is() {
    let map: FormMap = contract::read(&file("programs/camera3/map.json")).unwrap();
    let old = recorded("maria");
    let start = Session::start(map, job(&old.values), Mode::OldPc, walk());
    assert!(matches!(start, Err(Refused::Map(why)) if why == "a key would go in without looking at the screen first"));
    let (keys, end) = run(with_words(), &old.values, &old);
    assert!(keys == 0 && matches!(&end, Action::NeedsPerson(Stop { why: Why::DangerKey, .. })), "{end:?}");
}

#[test]
fn the_names_in_capitals_go_in_and_are_read_back() {
    for (name, want) in [("maria", "SAMPLE, MARIA"), ("jose", "SAMPLE, JOS\u{c9}")] {
        let old = recorded(name);
        assert_eq!(old.values["name"], want);
        let (keys, end) = run(map(), &old.values, &old);
        let Action::ReadBack { fields, .. } = end else { panic!("{name} after {keys} keys: {end:?}") };
        assert_eq!(keys, old.keys.len());
        assert_eq!(fields.iter().find(|f| f.key == "name").unwrap().shown, want);
    }
}

#[test]
fn small_letters_never_reach_a_box_that_makes_capitals() {
    for (name, small) in [("maria", "SAMPLE, Maria"), ("jose", "SAMPLE, Jos\u{e9}")] {
        let old = recorded(name);
        let values = [("name".to_owned(), small.to_owned())];
        let values: Vals = old.values.clone().into_iter().chain(values).collect();
        assert!(
            matches!(Session::start(map(), job(&values), Mode::OldPc, walk()), Err(Refused::Job(why)) if why == "box name: this box takes capitals")
        );
    }
}

/// The fault that was in the map. With the box marked `as_typed` a small letter went out, and the screen then showed something else.
#[test]
fn a_map_without_the_rule_types_maria_and_then_stops() {
    let mut old = recorded("maria");
    let mut wrong = map();
    wrong.boxes.iter_mut().for_each(|b| b.letters = Letters::AsTyped);
    old.values.insert("name".into(), "SAMPLE, Maria".into());
    let typed = old.keys.iter().position(|k| *k == Key::Text("SAMPLE, MARIA".into())).unwrap();
    old.keys[typed] = Key::Text("SAMPLE, Maria".into());
    let (keys, end) = run(wrong, &old.values, &old);
    assert_eq!(keys, typed + 1);
    assert!(matches!(&end, Action::NeedsPerson(Stop { why: Why::ShowsSomethingElse, field: Some(f), .. }) if f == "name"), "{end:?}");
}
