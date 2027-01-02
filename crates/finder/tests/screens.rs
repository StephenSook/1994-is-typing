//! `learn/test_screens.py` plays small programs against the hands of the learner and this gate. It runs here with the gate just built.

use std::process::Command;

#[test]
fn no_key_goes_to_a_screen_that_the_gate_did_not_see() {
    let test = concat!(env!("CARGO_MANIFEST_DIR"), "/../../learn/test_screens.py");
    let ran = Command::new("python3").args(["-B", test]).env("LEARN_BRAIN", env!("CARGO_BIN_EXE_learn")).output().expect("python3");
    let said = String::from_utf8_lossy(&ran.stderr);
    assert!(ran.status.success(), "{said}");
    let count: usize = said.lines().find_map(|l| l.strip_prefix("Ran ")?.split(' ').next()?.parse().ok()).unwrap_or(0);
    assert!(count >= 20, "only {count} tests ran");
}
