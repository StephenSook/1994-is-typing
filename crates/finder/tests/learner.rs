//! The rules of the learner that must be right. Files and names are made here.

use contract::Column;
use finder::learn::evidence::{self, Files};
use finder::learn::gate::{Part, Try, publish};
use finder::learn::invent::{Kind, Want, value};
use finder::learn::names::name;
use finder::learn::saved::State;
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
    let got = evidence::landed(&read(&[OLD]), &read(&[OLD, ('*', "Sample", "7")]), None, &typed());
    assert_eq!((got[0].alive, got[0].dead), (0, 1));
    let got = evidence::landed(&read(&[OLD]), &read(&[OLD, (' ', "Sample", "7")]), None, &typed());
    assert_eq!((got[0].alive, got[0].dead, got[0].old_rows_same), (1, 0, true));
    assert_eq!(got[0].found["name"], ["NAME"]);
    let got = evidence::landed(&read(&[OLD]), &read(&[(' ', "Pine", "1"), (' ', "Sample", "7")]), None, &typed());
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
fn a_box_without_words_takes_the_name_before_it() {
    let got = name(&[(Some("Codigo".to_owned()), (8, 22, 5)), (None, (8, 30, 5)), (Some("NOME".to_owned()), (9, 22, 35))]);
    assert_eq!(
        got.iter().map(|n| (n.key.as_str(), n.label.as_str())).collect::<Vec<_>>(),
        [("codigo", "Codigo"), ("codigo_2", "Codigo 2"), ("nome", "Nome")]
    );
}

/// docs/plan/CONTRACT.md wants a small letter first, and then only letters, digits and `_`.
#[test]
fn every_label_gives_a_key_that_the_contract_takes() {
    let long = "A".repeat(90);
    let labels = ["R.G.", "Data de Nascimento:", "2 Endereco", "CEP/UF", "###", &long];
    let boxes: Vec<_> = labels.iter().zip(5..).map(|(l, row)| (Some((*l).to_owned()), (row, 22, 5))).collect();
    let keys: Vec<String> = name(&boxes).into_iter().map(|n| n.key).collect();
    assert_eq!(keys, ["r_g", "data_de_nascimento", "box_2_endereco", "cep_uf", "box_5", &"a".repeat(80)]);
}

/// Red before: two boxes got one key, and the contract takes each key once.
#[test]
fn no_two_boxes_get_one_key() {
    let long = "A".repeat(90);
    let labels = ["2", "Box 2", "Code 2", "Code", "Code", &long, &long, "Box 2"];
    let boxes: Vec<_> = labels.iter().zip(5..).map(|(l, row)| (Some((*l).to_owned()), (row, 22, 5))).collect();
    let keys: Vec<String> = name(&boxes).into_iter().map(|n| n.key).collect();
    let cut = "a".repeat(78) + "_2";
    assert_eq!(keys, ["box_2", "box_2_2", "code_2", "code", "code_2_2", &"a".repeat(80), &cut, "box_2_2_2"]);
}

fn tries() -> Vec<Try> {
    let one = |part, n: usize| Try {
        part,
        values: [("name".to_owned(), format!("{part:?}{n}"))].into(),
        map: "m".into(),
        state: State::Saved,
        opened_again: true,
        looked_up: true,
        older: n == 0,
        read_back: [("town".to_owned(), format!("Town {}", n % 2))].into(),
    };
    let mut all: Vec<Try> = (0..5).map(|n| one(Part::Test, n)).collect();
    all.extend((0..5).map(|n| one(Part::Unseen, n)));
    all
}

#[test]
fn published_only_after_all_tests() {
    let first = tries()[0].values.clone();
    assert!(publish(&tries(), std::slice::from_ref(&first)).published);
    let no = |change: &dyn Fn(&mut Vec<Try>), why: &str| {
        let mut t = tries();
        change(&mut t);
        assert!(!publish(&t, std::slice::from_ref(&first)).published, "{why}");
    };
    no(&|t| t[2].state = State::NotSaved, "a test record is missing");
    no(&|t| t[2].opened_again = false, "it was not seen again");
    no(&|t| t[8].looked_up = false, "red before: it came without being looked up");
    no(&|t| t.iter_mut().for_each(|t| t.older = false), "red before: each one was the newest record");
    let same = |t: &mut Vec<Try>| t[5..].iter_mut().for_each(|t| t.read_back = [("town".to_owned(), "N".to_owned())].into());
    no(&same, "red before: the five new ones showed the same");
    no(&|t| t[2].read_back.clear(), "no value came from the program itself");
    no(
        &|t| t.iter_mut().for_each(|t| t.read_back = [("town".to_owned(), "N".to_owned())].into()),
        "red before: it shows the same every time",
    );
    no(&|t| t[2].values = t[1].values.clone(), "the same record twice");
    no(&|t| t[8].state = State::NotSaved, "a new record is missing");
    no(&|t| drop(t.pop()), "four new records");
    no(&|t| t[8].values = t[0].values.clone(), "a new record was seen before");
    no(&|t| t[8].map = "other".into(), "the map changed");
    // A copy that only looked around typed it already. That is no new record either.
    let typed_before = tries()[8].values.clone();
    assert!(!publish(&tries(), &[typed_before]).published);
    assert!(!publish(&tries(), &[]).published, "nobody said what was typed before");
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

/// The form of a program that counts its records can show the next number before anything is saved, so no screen proves it. And the name
/// beside that number can come twice. So no column names such a row.
#[test]
fn a_number_that_the_program_gives_out_names_no_row() {
    let key = |rows: &[(char, &str, &str)], typed: &str| evidence::key_column(&read(rows)[0], rows.len() as u32, &[typed.to_owned()]);
    let pine = (' ', "Pine", "2");
    assert_eq!(key(&[OLD, pine, (' ', "Sample", "3")], "NAME"), None, "the next number, and nobody typed it");
    assert_eq!(key(&[OLD, pine, (' ', "Sample", "9")], "NAME").as_deref(), Some("NAME"), "some other number is no count");
    assert_eq!(key(&[OLD, pine, (' ', "Sample", "3")], "CODE").as_deref(), Some("CODE"));
    assert_eq!(
        key(&[OLD, pine, (' ', "Oak", "9")], "NAME"),
        None,
        "a name that comes twice names nobody, and nobody typed the other column"
    );
    assert_eq!(key(&[OLD, (' ', "Oak", "1")], "NAME"), None);
}

/// Red before: one more than the highest number there is stopped the whole reader.
#[test]
fn a_counter_at_its_end_has_no_next_number() {
    let mut t = read(&[OLD, (' ', "Pine", "2"), (' ', "Sample", "3")]).remove(0);
    for r in &mut t.rows {
        r.values.insert("CODE".into(), u64::MAX.to_string());
    }
    assert_eq!(evidence::key_column(&t, 3, &["NAME".to_owned()]).as_deref(), Some("NAME"), "the same number in every row names nobody");
    assert!(!evidence::next_number(std::slice::from_ref(&t), "0"));
    assert!(!evidence::next_number(&[t], &u64::MAX.to_string()));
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

#[test]
fn a_number_in_bytes_does_not_shorten_its_box() {
    assert_eq!(finder::learn::map::limit(7, "i32-le", 4), 7);
    assert_eq!(finder::learn::map::limit(7, "digits", 5), 5);
    assert_eq!(finder::learn::map::limit(30, "C", 20), 20);
    assert_eq!(finder::learn::map::limit(30, "text-len", 21), 20, "the first byte is the length");
}

/// A copy that only looks may leave a file as it was, or exactly as an empty visit leaves it. Its name alone excuses nothing.
#[test]
fn a_file_may_change_only_into_what_an_empty_visit_leaves() {
    use finder::learn::gate::{Hashes, strayed};
    let all = |files: &[(&str, &str)]| files.iter().map(|(n, sha)| ((*n).to_owned(), (*sha).to_owned())).collect::<Hashes>();
    let first = all(&[("A.DBF", "one"), ("B.DBF", "two")]);
    let visits = [all(&[("A.DBF", "day"), ("B.DBF", "two"), ("LOG", "x")]), all(&[("A.DBF", "day"), ("B.DBF", "two")])];
    let said = |now: &[(&str, &str)]| strayed(&first, &all(now), &visits);
    assert!(said(&[("A.DBF", "one"), ("B.DBF", "two")]).is_empty() && said(&[("A.DBF", "day"), ("B.DBF", "two"), ("LOG", "x")]).is_empty());
    assert_eq!(
        said(&[("A.DBF", "other"), ("B.DBF", "two")]),
        ["A.DBF"],
        "red before: an empty visit changes this file too, so its name was free"
    );
    assert_eq!(said(&[("B.DBF", "two")]), ["A.DBF"], "red before: it is gone");
    assert_eq!(said(&[("A.DBF", "one"), ("B.DBF", "day"), ("NEW", "x")]), ["B.DBF", "NEW"]);
    let moments = [all(&[("A.DBF", "form"), ("B.DBF", "form")]), all(&[("A.DBF", "left"), ("B.DBF", "left")])];
    let at = |a: &str, b: &str| strayed(&first, &all(&[("A.DBF", a), ("B.DBF", b)]), &moments).len();
    assert_eq!([at("form", "form"), at("left", "left"), at("one", "left")], [0; 3]);
    assert_eq!([at("form", "left"), at("left", "form")], [1; 2], "red before: one file from each moment passed");
    let gone = [all(&[("A.DBF", "day")])];
    assert_eq!(strayed(&first, &all(&[("A.DBF", "day")]), &gone), ["B.DBF"], "gone counts also when the visit lost it too");
}
