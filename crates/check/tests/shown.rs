//! One value and one box rule. What the phone shows for a value of the file.
use contract::BoxRule;
use serde_json::{Value, json};

fn rule(extra: Value) -> BoxRule {
    let mut b = json!({"key":"test","screen":"one","at":[1,1,8],"column":"TEST","required":false,"maxBytes":8,"letters":"as_typed","readBack":"trimmed"});
    b.as_object_mut().expect("box").extend(extra.as_object().expect("rules").clone());
    serde_json::from_value(b).expect("box")
}

#[test]
fn only_a_day_that_exists_is_a_date() {
    let b = rule(json!({"date":{"order":"dmy","calendar":"gregory","yearDigits":4,"century":null}}));
    for (day, shown) in [("20240229", "29/02/2024"), ("20230430", "30/04/2023"), ("20231231", "31/12/2023"), ("00010101", "01/01/0001")] {
        assert_eq!(check::display(&b, day).expect(day), shown);
    }
    let gone = ["20230229", "20240230", "20230431", "20230631", "20230931", "20231131", "20230132", "20230100", "20230001", "00000101"];
    for day in gone.into_iter().chain(["2023123", "202312311", "2023+1+2"]) {
        assert!(check::display(&b, day).is_err(), "{day}");
    }
}

#[test]
fn a_number_has_a_digit_in_front_and_its_exact_places() {
    let number = |places: u8| rule(json!({"number": {"stored": "dbf-N", "decimal": ",", "places": places}}));
    assert_eq!(check::display(&number(2), "0.50").expect("half"), "0,50");
    assert_eq!(check::display(&number(0), "-7").expect("whole"), "-7");
    for (places, s) in [(2, ".50"), (2, "7"), (2, "7.5"), (2, "a.50"), (2, "7.5b"), (0, "7."), (0, "7.0"), (0, "7a"), (0, "-")] {
        assert!(check::display(&number(places), s).is_err(), "{places} {s}");
    }
}

/// The German sharp s has no capital in the old tables, so it stays as it is in a box of capitals.
#[test]
fn a_letter_without_a_capital_fits_a_box_of_capitals() {
    let b = rule(json!({"letters": "capitals"}));
    for (word, fits) in [("WEIß", true), ("WEISS", true), ("WEIs", false), ("Ä", true), ("ä", false)] {
        assert_eq!(check::fits(&b, word), fits, "{word}");
    }
}
