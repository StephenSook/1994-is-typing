mod common;

use common::map;
use contract::{BadLetter, LetterProof, LetterWhy, TextRule};
use text::{TextError, decode, encode, encode_all_tables, encode_proven, raw_hex};

fn rule(letters: &str) -> TextRule {
    TextRule {
        input: map("cp860"),
        screen: map("cp860"),
        storage: map("cp860"),
        keyboard: "pt".into(),
        font_sha: None,
        proven_letters: letters.into(),
    }
}

fn bad(at: usize, letter: &str, why: LetterWhy) -> BadLetter {
    BadLetter { at, letter: letter.into(), why }
}

#[test]
fn wrong_table_is_not_saved() {
    let mut planted = map("cp860");
    let stored = encode("não", &planted).expect("known word");
    assert_eq!(stored, b"n\x84o");
    planted.table = "cp850".into();
    let error = TextError::TableShaMismatch("cp850".into());
    assert_eq!(encode("não", &planted), Err(error.clone()));
    assert_eq!(decode(&stored, &planted), Err(error.clone()));
    assert_eq!(decode(&[], &planted), Err(error.clone()));
    assert_eq!(encode_all_tables("", &[map("cp860"), planted.clone()]), Err(error.clone()));
    let mut form = rule("não");
    form.storage = planted.clone();
    assert_eq!(encode_proven("não", &form), Err(error.clone()));
    form.storage = map("cp860");
    form.screen = planted;
    assert_eq!(encode_proven("", &form), Err(error));
}

#[test]
fn table_unknown_blocks_letters() {
    let mut form = rule("A9ã ");
    for proof in [LetterProof::None, LetterProof::Mark] {
        form.input.proof = proof;
        assert_eq!(encode_proven("A9", &form).expect("tested keys"), b"A9");
        assert_eq!(
            encode_proven("Aã 9", &form),
            Err(TextError::Letters(vec![bad(1, "ã", LetterWhy::NotProven), bad(2, " ", LetterWhy::NotProven)]))
        );
    }
    form.input.table = "850".into();
    let error = TextError::UnknownTable("850".into());
    assert_eq!(encode_proven("A", &form), Err(error.clone()));
    assert_eq!(encode("", &form.input), Err(error.clone()));
    assert_eq!(decode(&[], &form.input), Err(error));
    assert_eq!(encode_all_tables("a", &[]), Err(TextError::NoTables));
}

#[test]
fn only_proven_letters_in_the_right_case() {
    let mut form = rule("ãXł");
    form.storage = map("cp850");
    assert_eq!(encode_proven("ãX", &form).expect("input bytes"), [0x84, b'X']);
    assert_eq!(
        encode_proven("ãÃxłx", &form),
        Err(TextError::Letters(vec![
            bad(1, "Ã", LetterWhy::NotProven),
            bad(2, "x", LetterWhy::NotProven),
            bad(3, "ł", LetterWhy::NotInTable),
            bad(4, "x", LetterWhy::NotProven)
        ]))
    );
    assert_eq!(encode_proven("A", &rule("")), Err(TextError::Letters(vec![bad(0, "A", LetterWhy::NotProven)])));
}

#[test]
fn remaining_tables_must_agree_on_each_letter() {
    let maps = [map("cp860"), map("cp850")];
    assert_eq!(encode_all_tables("ação", &maps), Err(TextError::Letters(vec![bad(2, "ã", LetterWhy::TwoTablesDisagree)])));
    assert_eq!(encode_all_tables("ç", &maps).expect("same picture"), [0x87]);
    for pair in [maps.clone(), [maps[1].clone(), maps[0].clone()]] {
        assert_eq!(
            encode_all_tables("╞ãłã", &pair),
            Err(TextError::Letters(vec![
                bad(0, "╞", LetterWhy::TwoTablesDisagree),
                bad(1, "ã", LetterWhy::TwoTablesDisagree),
                bad(2, "ł", LetterWhy::NotInTable),
                bad(3, "ã", LetterWhy::TwoTablesDisagree)
            ]))
        );
    }
}

#[test]
fn raw_bytes_in_receipt() {
    assert_eq!(raw_hex(&[0, 10, 0xc6, 0xff]), "000ac6ff");
    assert_eq!(raw_hex(&encode_proven("não", &rule("não")).expect("proven")), "6e846f");
    assert_eq!(raw_hex(&[]), "");
}

#[test]
fn sccv_screen_shows_descricao() {
    // This checks the picture mapping only. A live screen needs the emulator.
    let cells = b"Descri\x87\x84o";
    let screen = text::Table::by_name("cp860").expect("screen table");
    let shown: Option<String> = cells.iter().map(|&b| screen.picture(b)).collect();
    assert_eq!(shown.as_deref(), Some("Descrição"));
    assert_ne!(decode(cells, &map("cp850")).expect("other table"), "Descrição");
}
