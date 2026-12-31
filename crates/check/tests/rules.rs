use contract::BoxRule;
use serde_json::json;

fn rule(extra: serde_json::Value) -> BoxRule {
    let mut b = json!({"key":"test","screen":"one","at":[1,1,16],"column":"TEST","required":true,"maxBytes":16,"letters":"capitals","readBack":"trimmed"});
    for (k, v) in extra.as_object().expect("rules") {
        b[k] = v.clone();
    }
    serde_json::from_value(b).expect("box")
}

#[test]
fn dates_check_the_century_and_calendar() {
    let b = rule(json!({"date":{"order":"dmy","calendar":"gregory","yearDigits":2,"century":{"from":1930,"evidenceId":"sample"}}}));
    assert_eq!(check::display(&b, "20291231").expect("29"), "31/12/29");
    assert_eq!(check::display(&b, "19300101").expect("30"), "01/01/30");
    assert!(check::display(&b, "20300101").is_err());
    assert!(check::display(&b, "19000229").is_err());
    assert_eq!(check::display(&b, "20000229").expect("leap"), "29/02/00");
    assert!(check::display(&b, "éééé").is_err());
}

#[test]
fn numbers_do_not_round() {
    let b = rule(json!({"number":{"stored":"dbf-N","decimal":",","places":2}}));
    assert_eq!(check::display(&b, "-9.50").expect("decimal"), "-9,50");
    for s in ["1.005", "1.5", "1e3", "1. 0", "-", "NaN", "1,00"] {
        assert!(check::display(&b, s).is_err());
    }
}

#[test]
fn masks_use_the_approved_characters() {
    let b = rule(json!({"mask":"(AA)-99X","readBack":"masked"}));
    assert!(check::fits(&b, "AB12C"));
    for s in ["AB1", "(AB)-12C", "Ab12C", "AAABC", "A812C", "AB12CD", ""] {
        assert!(!check::fits(&b, s));
    }
}
