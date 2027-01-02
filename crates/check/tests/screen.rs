//! The box that the old program shows after a new start.
mod saves;

use check::check;
use contract::{Checked, Proof};
use saves::replay;

/// Two checks stand here, one behind the other. The first compares each reopened box with the approved words. The second is a
/// rule of the contract for every receipt. So a run of random damage stays green when only the first one is switched off.
/// This test does not: it wants the answer of the first one, and then the second one alone.
#[test]
fn a_reopened_box_that_differs_is_refused_by_two_checks() {
    for id in ["sccv", "alankar", "camera3", "dhpos", "fluxo-1"] {
        let (input, parent, after) = replay(id);
        assert!(input.draft.problems().is_empty(), "{id}");
        let Proof::Add { typed, .. } = &input.draft.proof else { panic!("an add") };
        for key in typed.asked.keys() {
            for more in [" ", "X"] {
                let mut other = input.clone();
                let Proof::Add { typed, .. } = &mut other.draft.proof else { panic!("an add") };
                typed.screen_readback.get_mut(key).expect("box").push_str(more);
                let why = check(&other, &parent, &after, None).expect_err("another box").remove(0);
                assert_eq!((why.code, why.about.as_str()), ("screen", key.as_str()), "{id}");
                assert!(!other.draft.problems().is_empty(), "{id} {key}: the contract refuses it too");
            }
        }
    }
}
