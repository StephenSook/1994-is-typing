//! The rules of the learner that must be right. Files and names are made here.

use contract::Column;
use finder::learn::danger::{Press, refused};
use finder::learn::evidence::{self, Files};
use finder::learn::gate::{Part, Try, publish};
use finder::learn::invent::{Kind, Want, bad, value};
use finder::learn::look::{Around, Frame};
use finder::learn::names::{Fix, name};
use finder::learn::question::{Open, best};
use finder::learn::words::dangerous;
use std::collections::{BTreeMap, BTreeSet};

/// A dBase table with NAME C(10) and CODE N(4). The mark `*` in front means deleted.
fn table(rows: &[(char, &str, &str)]) -> Vec<u8> {
    let mut b = vec![3, 99, 1, 1];
    b.extend((rows.len() as u32).to_le_bytes());
    b.extend((32u16 + 2 * 32 + 1).to_le_bytes());
    b.extend(15u16.to_le_bytes());
    b.resize(32, 0);
    for (n, kind, len) in [("NAME", b'C', 10u8), ("CODE", b'N', 4)] {
        let mut f = [0u8; 32];
        f[..n.len()].copy_from_slice(n.as_bytes());
        f[11] = kind;
        f[16] = len;
        b.extend(f);
    }
    b.push(13);
    for (mark, n, c) in rows {
        b.push(if *mark == '*' { b'*' } else { b' ' });
        b.extend(format!("{n:<10}{c:>4}").bytes());
    }
    b.push(26);
    b
}

fn read(rows: &[(char, &str, &str)]) -> Vec<contract::Table> {
    evidence::tables(&Files::from([("A.DBF".to_owned(), table(rows))]), "cp437")
}

const OLD: (char, &str, &str) = (' ', "Oak", "1");

fn typed() -> BTreeMap<String, String> {
    [("name".to_owned(), "Sample".to_owned()), ("code".to_owned(), "7".to_owned())].into()
}

#[test]
fn a_deleted_row_is_no_record() {
    let got = evidence::landed(&read(&[OLD]), &read(&[OLD, ('*', "Sample", "7")]), &typed());
    assert_eq!((got[0].alive, got[0].dead), (0, 1));
    let got = evidence::landed(&read(&[OLD]), &read(&[OLD, (' ', "Sample", "7")]), &typed());
    assert_eq!((got[0].alive, got[0].dead, got[0].old_rows_same), (1, 0, true));
    assert_eq!(got[0].found["name"], ["NAME"]);
    let got = evidence::landed(&read(&[OLD]), &read(&[(' ', "Pine", "1"), (' ', "Sample", "7")]), &typed());
    assert!(!got[0].old_rows_same, "an old row was changed");
}

#[test]
fn a_counter_is_not_taken_for_the_box() {
    let row = |n: &str, c: &str| read(&[(' ', n, c)])[0].rows[0].clone();
    // The same keys twice, and CODE is different: it counts by itself.
    let got = evidence::causes(&row("Oak", "1"), &row("Oak", "2"), &[("name".into(), row("Pine", "3"))]);
    assert_eq!(got.noise, BTreeSet::from(["CODE".to_owned()]));
    assert_eq!(got.by_box["name"], ["NAME"]);
}

#[test]
fn dangerous_keys_in_the_languages_of_our_programs() {
    for w in [
        "Delete",
        "DEL-delete",
        "Purge",
        "Print",
        "Format disk",
        "Close Register",
        "Post day", // English
        "Exclui",
        "Exclusão",
        "Imprime",
        "Fechar o dia",
        "Apagar",
        "Formatar", // Portuguese
        "Cancella",
        "Stampa",
        "Elimina",
        "Chiusura",
        "Formatta", // Italian
        "Borrar",
        "Imprimir",
        "Cerrar caja", // Spanish
        "Löschen",
        "Drucken",
        "Tagesabschluss", // German
        "Supprimer",
        "Imprimer",
        "Clôture", // French
    ] {
        assert!(dangerous(w), "{w}");
    }
    for w in ["Save", "Grava", "Salva", "Insert", "Postcode", "Address", "Cliente", "Conferma"] {
        assert!(!dangerous(w), "{w}");
    }
}

#[test]
fn a_dangerous_key_is_not_pressed() {
    let t = text::Table::by_name("cp437").expect("cp437");
    let mut f = Frame { rows: 25, cursor: (3, 3), cells: vec![32; 2000], colours: vec![7; 2000] };
    for (i, b) in b"F2-print  F4-edit  DEL-delete  F10=Close day  7. Close Register  F3-save".iter().enumerate() {
        f.cells[24 * 80 + i] = *b;
    }
    let press = |p: Press| refused(&f, &t, &p, &Around::default());
    for k in ["F2", "Delete", "F10"] {
        assert!(press(Press::Key(k.into())).is_some(), "{k}");
    }
    assert!(press(Press::Command('7')).is_some());
    for k in ["F4", "F3", "Esc", "Down"] {
        assert_eq!(press(Press::Key(k.into())), None, "{k}");
    }
}

#[test]
fn renamed_field_stays_renamed() {
    let at = (8, 22, 5);
    let boxes = [(Some("Codigo".to_owned()), at), (Some("Nome".to_owned()), (9, 22, 35))];
    let fix = Fix { old_label: "Codigo".into(), at, label: "Customer number".into() };
    let first = name(&boxes, &[]);
    let got = name(&boxes, std::slice::from_ref(&fix));
    assert_eq!((got[0].label.as_str(), got[0].by_person), ("Customer number", true));
    assert_eq!(got[0].key, first[0].key, "a new name keeps the key");
    assert_eq!(got[1].label, "Nome");
    // In the next run the box stands one line lower. The name still belongs to it.
    let moved = [(Some("Codigo".to_owned()), (9, 22, 5)), (Some("Nome".to_owned()), (10, 22, 35))];
    assert_eq!(name(&moved, &[fix])[0].label, "Customer number");
}

fn tries() -> Vec<Try> {
    let one = |part, n: usize| Try {
        part,
        values: format!("{part:?}{n}"),
        map: "m".into(),
        checked: part != Part::Bad,
        reopened: part != Part::Bad,
        refused: part == Part::Bad,
    };
    let mut all: Vec<Try> = (0..5).map(|n| one(Part::Test, n)).collect();
    all.push(one(Part::Bad, 0));
    all.extend((0..5).map(|n| one(Part::Unseen, n)));
    all
}

#[test]
fn published_only_after_all_tests() {
    assert!(publish(&tries()).published);
    let no = |change: &dyn Fn(&mut Vec<Try>), why: &str| {
        let mut t = tries();
        change(&mut t);
        assert!(!publish(&t).published, "{why}");
    };
    no(&|t| t[2].checked = false, "a test record is missing");
    no(&|t| t[2].reopened = false, "it was not seen again");
    no(&|t| t[2].values = t[1].values.clone(), "the same record twice");
    no(&|t| drop(t.remove(5)), "no bad record");
    no(&|t| (t[5].checked, t[5].refused) = (true, false), "the bad record was saved");
    no(&|t| t[8].checked = false, "a new record is missing");
    no(&|t| drop(t.pop()), "four new records");
    no(&|t| t[8].values = t[0].values.clone(), "a new record was seen before");
    no(&|t| t[8].map = "other".into(), "the map changed");
}

#[test]
fn asks_the_one_question_that_settles_the_most() {
    let open = |q: &str, answers: &[&str], settles: &[&str]| Open {
        about: "x".into(),
        question: q.into(),
        answers: answers.iter().map(|s| (*s).to_owned()).collect(),
        settles: settles.iter().map(|s| (*s).to_owned()).collect(),
    };
    let all = [
        open("small", &[], &["a"]),
        open("big", &["F2", "F10"], &["a", "b", "c"]),
        open("one answer", &["F2"], &["a", "b", "c", "d"]),
        open("nothing", &[], &[]),
    ];
    assert_eq!(best(&all).map(|o| o.question.as_str()), Some("big"));
    assert!(best(&all[3..]).is_none());
}

#[test]
fn unknown_bytes_are_listed_by_position() {
    let c = |name: &str, len| Column { name: name.into(), kind: "C".into(), len, places: 0 };
    let columns = [c("A", 10), c("B", 4), c("C", 6), c("D", 3), c("E", 2)];
    let got = evidence::understood(&columns, 1, &BTreeSet::from(["A".to_owned(), "D".to_owned()]));
    assert_eq!((got.bytes, got.of), (14, 26));
    assert_eq!(got.unknown.iter().map(|g| (g.at, g.len)).collect::<Vec<_>>(), [(11, 10), (24, 2)]);
}

fn want(kind: Kind, slots: usize) -> Want {
    Want { label: "Date".into(), kind, slots, places: 0, order: "dmy".into(), year_digits: 2, mark: "/".into(), choices: vec![] }
}

#[test]
fn invented_values_are_believable() {
    for seed in 0..500 {
        let d = value(&want(Kind::Date, 8), seed, 0).expect("a date");
        let p: Vec<u32> = d.split('/').map(|x| x.parse().expect("digits")).collect();
        assert!((13..=28).contains(&p[0]) && (1..=12).contains(&p[1]) && (0..=99).contains(&p[2]), "{d}");
        let y: u32 = value(&Want { year_digits: 4, ..want(Kind::Date, 10) }, seed, 0).expect("a date")[6..].parse().expect("a year");
        assert!((1900..2000).contains(&y));
        assert!(value(&want(Kind::Time, 6), seed, 0).expect("a time").starts_with("00"), "a race of less than a minute");
        assert!(value(&Want { label: "Name".into(), ..want(Kind::Text, 30) }, seed, 0).expect("a name").contains("Sample"));
    }
    assert_eq!(bad(&want(Kind::Date, 8)).expect("bad").0, "31/02/85");
}

#[test]
fn an_old_value_is_recognised() {
    let t = read(&[(' ', "Oakwood", "1234")]);
    let ask = |s: &str| evidence::old_values(&t, &[s.to_owned()])[0];
    assert!(ask("Delete Oakwood now") && ask("OAKWOOD") && ask("1234"));
    assert!(!ask("Name") && !ask(""));
    assert!(evidence::taken(&t, "01234") && !evidence::taken(&t, "999"));
}

#[test]
fn a_row_of_the_shop_is_never_handed_out() {
    let (old, new) = (read(&[OLD]), read(&[OLD, (' ', "Sample", "7")]));
    assert!(evidence::mine(&old, &new, "A.DBF", 1).is_none());
    assert_eq!(evidence::mine(&old, &new, "A.DBF", 2).expect("our row")["NAME"], "Sample");
}

#[test]
fn a_given_layout_is_read_and_nothing_else() {
    let layout = r#"[{"file":"B.DAT","reader":"fixed","keyColumn":"ID","layout":{"recordBytes":8,"headerBytes":0,"columns":[{"name":"ID","at":0,"len":4,"type":"text"},{"name":"N","at":4,"len":4,"type":"i32-le"}]}}]"#;
    let mut files = Files::from([("B.DAT".to_owned(), b"A001\x07\0\0\0".to_vec())]);
    assert!(evidence::tables(&files, "cp437").is_empty(), "no layout, no table");
    files.insert(evidence::LAYOUTS.into(), layout.into());
    let got = evidence::tables(&files, "cp437");
    assert_eq!((got.len(), got[0].rows[0].values["N"].as_str()), (1, "7"));
}

fn cut(s: &str) -> (Option<String>, bool) {
    let row = |n: &str| (' ', n.to_owned());
    let names = [row("Ana Silva"), row("Oakwood"), row("O'Brien"), row("McDonald"), row("Rua de C"), row("Jo\u{e3}o"), row("Code One")];
    let values: Vec<String> = names.into_iter().map(|r| r.1).chain(["77".to_owned(), "\u{141}ukasz".to_owned()]).collect();
    let hidden = ["MASTER".to_owned(), "Sample Rose".to_owned(), r#"a"b\c9x"#.to_owned()];
    let got = evidence::fixed_part(&evidence::Runs::of(&values), &hidden, &["Code".to_owned()], s);
    (got.fixed, got.hides)
}

fn keeps(s: &str) -> (Option<String>, bool) {
    (Some(s.to_owned()), false)
}

fn less(s: &str) -> (Option<String>, bool) {
    (Some(s.to_owned()), true)
}

#[test]
fn only_the_fixed_words_of_a_question_are_kept() {
    assert_eq!(cut("Codigo novo! Deseja cadastrar"), keeps("Codigo novo! Deseja cadastrar"));
    assert_eq!(cut("Change the record of Ana Silva now"), less("Change the record of"));
    assert_eq!(cut("Change number 77"), less("Change number"));
    assert_eq!(cut("Change number 5512"), less("Change number"), "no record has it now, and it is still no fixed word");
    assert_eq!(cut("Welcome MASTER"), less("Welcome"));
    assert_eq!(cut("Sample Rose is new"), less("is new"));
    assert_eq!(cut("Ana Silva?"), (None, true), "nothing fixed is left");
    assert_eq!(cut("F10 saves the record"), keeps("F10 saves the record"));
}

#[test]
fn a_surname_alone_and_another_order_are_found() {
    assert_eq!(cut("Change the record of Silva"), less("Change the record of"));
    assert_eq!(cut("Change the record of Ana"), less("Change the record of"), "the first name alone");
    assert_eq!(cut("Change the record of Silva, Ana"), less("Change the record of"));
    assert_eq!(cut("Change the record of Oakw"), less("Change the record of"), "cut off by a box");
}

#[test]
fn marks_capitals_and_accents_do_not_hide_a_name() {
    for name in [
        "O'Brien",
        "OBrien",
        "O BRIEN",
        "o-brien",
        "Mc Donald",
        "MC-DONALD",
        "JOAO",
        "Jo\u{e3}o",
        "JO\u{c3}O",
        "\u{142}ukasz",
        "\u{141}UKASZ",
        "oAkWoOd",
    ] {
        assert_eq!(cut(&format!("Change the record of {name}")), less("Change the record of"), "{name}");
    }
    assert_eq!(cut(r#"Welcome a"b\c9x"#).0.as_deref(), Some("Welcome"));
}

#[test]
fn small_words_and_own_labels_stay() {
    assert_eq!(cut("Codigo de cliente"), keeps("Codigo de cliente"), "de stands in the name of a street");
    assert_eq!(cut("New Code entered"), keeps("New Code entered"), "a label of the form");
    assert_eq!(cut("Open the list of Rua de C"), less("Open the list of"), "in a run they go out");
    assert_eq!(cut("Change the list of Code One"), less("Change the list of"));
}

#[test]
fn a_finished_text_with_a_secret_is_found() {
    let secrets = [
        "hunter two".to_owned(),
        r#"a"b\c9x"#.to_owned(),
        "\u{141}\u{f3}dz".to_owned(),
        "**".to_owned(),
        "k".to_owned(),
        "O'Brien".to_owned(),
    ];
    let holds = |t: &str| evidence::holds(&secrets, t);
    for t in
        ["Welcome HUNTER TWO", "hunter-two", "huntertwo2", "to Hunter", r#"say a"b\c9x"#, "A B C9X", "\u{142}\u{f3}DZ", "a ** b", "obrien"]
    {
        assert!(holds(t), "{t}");
    }
    for t in ["Customers", "k", "Name of the shop", "a * b"] {
        assert!(!holds(t), "{t}");
    }
}
