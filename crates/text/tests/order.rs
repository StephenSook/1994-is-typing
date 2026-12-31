mod common;

use common::map;
use contract::{
    LetterMap,
    LetterOrder::{Logical, Visual},
    TextRule,
};
use text::order::{
    Direction::{Ltr, Rtl},
    OrderError, Sample, detect_order, encode_proven_in_direction, from_stored_bytes, to_reading, to_stored, to_stored_bytes,
};
use text::{Table, TextError, encode_proven};

fn visual(shaped: bool) -> LetterMap {
    LetterMap { order: Visual, shaped, ..map(if shaped { "cp864" } else { "cp862" }) }
}

// Checked with ICU 79.1 ubidi_writeReordered (mirror and keep combining marks),
// and u_shapeArabic for the joined examples. The strings are in cell order.
fn check(plain: &str, cells: &str, shaped: bool) {
    let m = visual(shaped);
    assert_eq!(to_stored(plain, &m, Rtl), Ok(cells.into()), "{plain}");
    assert_eq!(to_reading(cells, &m, Rtl), Ok(plain.into()), "{cells}");
}

#[test]
fn hebrew_both_orders_work() {
    check("שלום", "םולש", false);
    check("שָלוֹם", "םוֹלשָ", false);
    for (order, bytes) in [(Logical, [0x99, 0x8c, 0x85, 0x8d]), (Visual, [0x8d, 0x85, 0x8c, 0x99])] {
        let m = LetterMap { order, ..map("cp862") };
        assert_eq!(to_stored_bytes("שלום", &m, Rtl), Ok(bytes.to_vec()));
        assert_eq!(from_stored_bytes(&bytes, &m, Rtl), Ok("שלום".into()));
    }
}

#[test]
fn persian_word_there_and_back() {
    check("پارسی", "یسراپ", false);
    check("پارسی", "\u{fbfd}\u{feb3}\u{fead}\u{fe8e}\u{fb58}", true);
    assert!(matches!(to_stored_bytes("پارسی", &visual(true), Rtl), Err(OrderError::Codec(TextError::Letters(_)))));
}

#[test]
fn digits_inside_persian_keep_order() {
    check("کالا ۱۲۳ نو", "ون ۱۲۳ الاک", false);
    check("کالا ۱۲۳ نو", "\u{feee}\u{fee7} ۱۲۳ \u{fefb}\u{fe8e}\u{fb90}", true);
}

#[test]
fn arabic_joined_forms() {
    check("سلام", "\u{fee1}\u{fefc}\u{feb3}", true);
    check("لا لأ لإ لآ", "\u{fef5} \u{fef9} \u{fef7} \u{fefb}", true);
    check("بلا بلأ بلإ بلآ", "\u{fef6}\u{fe91} \u{fefa}\u{fe91} \u{fef8}\u{fe91} \u{fefc}\u{fe91}", true);
    let m = visual(true);
    assert_eq!(to_stored_bytes("سلام", &m, Rtl), Ok(vec![0xef, 0x9e, 0xd3]));
    assert_eq!(from_stored_bytes(&[0xef, 0x9e, 0xd3], &m, Rtl), Ok("سلام".into()));
    assert_eq!(to_stored_bytes("باب", &LetterMap { order: Logical, ..m.clone() }, Rtl), Ok(vec![0xc8, 0xa8, 0xa9]));
    assert!(to_stored_bytes("بب", &m, Rtl).is_err()); // no final beh
    assert!(to_reading("\u{fe91}", &m, Rtl).is_err()); // initial form alone
    let dosbox = LetterMap { order: Visual, shaped: true, ..map("cp864-dosbox") };
    assert_eq!(to_stored_bytes("لإ", &dosbox, Rtl), Ok(vec![0x9b]));
    assert!(to_stored_bytes("لإ", &m, Rtl).is_err());
    assert_eq!(to_stored_bytes("بّاب", &dosbox, Rtl), Ok(vec![0xa9, 0xa8, 0xf0, 0xc8]));
    assert_eq!(to_stored_bytes("بّ", &dosbox, Rtl), Ok(vec![0xf1, 0xa9]));
    assert_eq!(to_stored_bytes("بّ", &m, Rtl), Ok(vec![0xa9, 0xf1]));
}

#[test]
fn persian_only_letters() {
    check("پچژکگی", "\u{fbfd}\u{fb95}\u{fb90}\u{fb8b}\u{fb7d}\u{fb58}", true);
}

#[test]
fn hebrew_with_latin_part_number() {
    check("אב AB-12X גד", "דג AB-12X בא", false);
    let m = visual(false);
    assert_eq!(to_stored("אב AB12X גד", &m, Ltr), Ok("בא AB12X דג".into()));
    let Err(OrderError::Unclear(mut choices)) = to_reading("בא AB12 דג", &m, Ltr) else { panic!("guessed a digit boundary") };
    choices.sort();
    assert_eq!(choices, ["אב AB12 גד", "אב AB1גד 2", "אב ABגד 12"]);
    for plain in choices {
        assert!(matches!(to_stored(&plain, &m, Ltr), Err(OrderError::Unclear(_))));
    }
}

#[test]
fn minus_brackets_and_slash() {
    check("אב (-12/34) גד", "דג (12/34-) בא", false);
    check("אב [12/31/94] גד", "דג [12/31/94] בא", false);
    check("אב 555-1234 גד", "דג 555-1234 בא", false);
}

#[test]
fn unclear_order_is_reported() {
    for (base, cells, a, b) in [(Rtl, "A 1", "A 1", "1 A"), (Rtl, "דג AB-12 בא", "אב AB-12 גד", "אב 12-AB גד"), (Ltr, "12א", "12א", "1א2")]
    {
        let m = visual(false);
        for result in [to_reading(cells, &m, base), to_stored(a, &m, base), to_stored(b, &m, base)] {
            let Err(OrderError::Unclear(readings)) = result else { panic!("guessed {result:?}") };
            assert!(readings.iter().any(|s| s == a) && readings.iter().any(|s| s == b), "{readings:?}");
        }
    }
    let same = Sample { stored: "אבא", cells: "אבא", shaped: false, screen_shaped: false, base: Rtl };
    let logical = Sample { stored: "שלום", cells: "םולש", ..same };
    let visual = Sample { stored: "םולש", ..logical };
    assert_eq!(detect_order(&[]).order, None);
    assert_eq!(detect_order(&[same]).order, None);
    let mixed = Sample { stored: "A 1", cells: "A 1", ..same };
    assert_eq!(detect_order(&[mixed]).order, None);
    assert_eq!(detect_order(&[Sample { stored: "1 A", ..mixed }]).order, Some(Logical));
    assert_eq!(detect_order(&[same, logical]).order, Some(Logical));
    assert_eq!(detect_order(&[visual]).order, Some(Visual));
    let conflict = detect_order(&[logical, visual]);
    assert_eq!(conflict.order, None);
    assert_eq!((conflict.logical, conflict.visual), (vec![0], vec![1]));
    assert_eq!(detect_order(&[logical, Sample { cells: "wrong", ..logical }]).order, None);
    assert_eq!(
        detect_order(&[Sample { stored: "سلام", cells: "\u{fee1}\u{fefc}\u{feb3}", screen_shaped: true, ..same }]).order,
        Some(Logical)
    );
}

#[test]
fn proven_keys_require_a_reversible_file_and_screen() {
    let mut rule = TextRule {
        input: map("cp862"),
        screen: visual(false),
        storage: visual(false),
        keyboard: "dos".into(),
        font_sha: None,
        proven_letters: "אב A1".into(),
    };
    assert!(encode_proven("אב", &rule).is_err());
    assert_eq!(encode_proven_in_direction("אב", &rule, Rtl), Ok(vec![0x80, 0x81]));
    assert!(encode_proven_in_direction("אג", &rule, Rtl).is_err());
    assert!(matches!(encode_proven_in_direction("A 1", &rule, Rtl), Err(OrderError::Unclear(_))));
    rule.storage.table_sha.clear();
    assert!(matches!(encode_proven_in_direction("אב", &rule, Rtl), Err(OrderError::Codec(TextError::TableShaMismatch(_)))));
}

#[test]
fn only_three_registered_tables_have_rtl_letters() {
    let names: Vec<_> = Table::names()
        .filter(|name| {
            let table = Table::by_name(name).expect("registered table");
            (0..=255)
                .filter_map(|b| table.letter(b))
                .any(|c| matches!(c,'\u{590}'..='\u{6ff}'|'\u{fb1d}'..='\u{fdff}'|'\u{fe70}'..='\u{fefc}'))
        })
        .collect();
    assert_eq!(names, ["cp862", "cp864", "cp864-dosbox"]);
}

#[test]
fn control_chars_unproven_shapes_and_excessive_search_are_refused() {
    let m = visual(true);
    assert_eq!(to_stored("a\u{202e}b", &m, Rtl), Err(OrderError::Letter('\u{202e}')));
    assert_eq!(to_stored("\u{fe8f}", &m, Rtl), Err(OrderError::Letter('\u{fe8f}')));
    assert_eq!(
        from_stored_bytes(&[0x9f], &LetterMap { order: Visual, shaped: true, ..map("cp864-dosbox") }, Rtl),
        Err(OrderError::Letter('\u{fe73}'))
    );
    assert_eq!(to_stored("A 1 ".repeat(100).as_str(), &m, Rtl), Err(OrderError::Unclear(vec![])));
    assert_eq!(to_stored("", &m, Rtl), Ok(String::new()));
}
