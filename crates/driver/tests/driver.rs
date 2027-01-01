//! The rules of the plan, one test each. Every page says whether it is recorded, recorded and then changed, or drawn.
#![allow(clippy::unwrap_used)]
mod old;

use contract::{Answer, Key, LetterProof, NamedKey, Phase, QuestionLine, Step};
use driver::{Action, BEGIN, Driver, step};
use old::*;

const REFUSAL: &str = "Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui R";

fn key(words: &str) -> Action {
    Action::Key(text(words))
}

/// The driver after the first pages of the recorded save, up to the one before `at`.
fn before(at: u64) -> Watch {
    let mut w = Watch::sccv();
    w.walk(&to_the_save_question().into_iter().take_while(|(ms, _)| *ms < at).collect::<Vec<_>>());
    w
}

/// An end is an end: whatever the screen shows later, no key follows.
fn stays(w: &mut Watch, end: &Action) {
    for ms in [2163, 12423, 13080, 0] {
        for _ in 0..20 {
            assert_eq!(w.see(&recorded(ms)), *end);
        }
    }
}

fn unsure(action: &Action) -> &str {
    let Action::Unsure(why) = action else { panic!("not unsure: {action:?}") };
    why
}

fn needs_person(action: &Action) -> &str {
    let Action::NeedsPerson(why) = action else { panic!("no person asked for: {action:?}") };
    why
}

/// Recorded form, with the cursor put into the next box but one.
#[test]
fn wrong_box_stops_before_typing() {
    let mut w = before(2163);
    let end = w.until(&recorded(2163).at(10, 22));
    let why = unsure(&end);
    assert!(why.contains("address") && why.contains("name"), "{why}");
    stays(&mut w, &end);
}

/// Recorded pages, with one letter changed in a box.
#[test]
fn readback_mismatch_never_saves() {
    // One letter came out wrong. The Enter that would leave the box is not pressed.
    let mut w = before(3612);
    let end = w.until(&recorded(3612).put(9, 22, "SAMPLE, MARIO MACIEIRA"));
    assert!(unsure(&end).contains("name"));
    assert!(!unsure(&end).contains("MARIO"), "a reason names the box, not what a person typed");
    stays(&mut w, &end);

    // A box was right when it was typed and is wrong at the save question.
    for (row, col, words) in [(11, 22, "CAMPINAX"), (8, 26, "4"), (12, 22, "1301-0000"), (17, 22, "05/06/63")] {
        let mut w = before(12423);
        let end = w.until(&recorded(12423).put(row, col, words));
        unsure(&end);
        stays(&mut w, &end);
    }
    assert_eq!(before(12423).until(&recorded(12423)), key("S"), "the page as recorded is saved");
}

/// Recorded questions, then the same with other words or in another place.
#[test]
fn yes_no_question_answered() {
    assert_eq!(before(1831).until(&recorded(1831)), key("S"));
    let mut w = before(12423);
    // Two spaces stand before "(S/N)?" on the real screen, and one in the map.
    w.walk(&to_the_file_check()[..3]);

    let ask = |words: &str| before(1831).until(&recorded(1831).put(23, 14, &format!("{words:<50}")));
    for other in
        ["Codigo novo! Deseja apagar (S/N)?", "Codigo novo! Deseja cadastrar outro (S/N)?", " Codigo novo! Deseja cadastrar (S/N)?"]
    {
        needs_person(&ask(other));
    }
    // The right words on another line are not the question of the map.
    let moved = recorded(1605).put(20, 14, "Codigo novo! Deseja cadastrar (S/N)?").at(20, 51);
    unsure(&before(1831).until(&moved));
}

/// DRAWN screens: no list of Camera 3 or of the cash book was ever recorded. The words, their row and their column are from
/// the two real maps, and the colours are ours.
#[test]
fn picks_from_a_list() {
    let (base, bright) = (0x07, 0x70);
    let values = vals(&[
        ("name", "SAMPLE, MARIA"),
        ("address", ""),
        ("district", ""),
        ("city", ""),
        ("state", ""),
        ("postcode", ""),
        ("phone", ""),
        ("cpf", "11122239963"),
        ("id", ""),
        ("birthday", ""),
        ("person1", ""),
        ("person2", ""),
        ("person3", ""),
        ("person4", ""),
    ]);
    let (mut w, full) = drawn_form("camera3", &values);
    let save = full.clone().put(23, 2, "Escolha a Opção :  Confirmar   Modificar   Abandonar").paint(23, 21, 9, bright).at(23, 21);
    assert_eq!(w.until(&save), Action::Key(ENTER));
    let more = full.put(23, 13, "DESEJA CADASTRAR MAIS UM SOCIO ?  Sim ou Não").at(23, 47);
    let yes = more.clone().paint(23, 47, 3, bright);
    let no = more.paint(23, 47, 3, base).paint(23, 54, 3, bright);
    assert_eq!(w.until(&yes), Action::StartChecking);
    assert_eq!(w.until(&yes), Action::Key(Key::Key(NamedKey::Right)));
    // Enter now would still pick "Sim". The list moves by its colour alone.
    for _ in 0..100 {
        assert_eq!(w.see(&yes), Action::Wait);
    }
    assert_eq!(w.until(&no), Action::Key(ENTER));
    assert_eq!(w.until(&Page::drawn("cp860").put(4, 4, "Cadastramento")), Action::CheckFiles);

    let values = vals(&[
        ("number", "1001"),
        ("account", "SAMPLE POUPANÇA"),
        ("agency", "101"),
        ("opening", "1234,56"),
        ("now", "987,65"),
        ("since", "05/06/2027"),
    ]);
    let (mut w, full) = drawn_form("fluxo", &values);
    let save = full.clone().put(22, 2, "Confirma Inclusão ?  SimNao").paint(22, 23, 3, bright).at(22, 23);
    assert_eq!(w.until(&save), Action::Key(ENTER));
    // The question is gone, and an empty form stands there again. Two times Esc leaves it.
    let (again, menu) = (drawn_empty("fluxo").at(9, 35), Page::drawn("cp850").put(5, 5, "Fornecedores"));
    assert_eq!(w.until(&again), Action::StartChecking);
    assert_eq!(w.until(&again), Action::Key(Key::Key(NamedKey::Esc)));
    assert_eq!(w.until(&menu), Action::Key(Key::Key(NamedKey::Esc)));
    assert_eq!(w.until(&old::menu("fluxo", "Cadastro")), Action::CheckFiles);
}

/// Recorded pages, and one where the question is gone and the form is not.
#[test]
fn leaves_screen_before_file_check() {
    let saved = |upto: usize| {
        let mut w = before(12423);
        w.walk(&to_the_file_check()[..upto]);
        w
    };
    // The key that leaves is pressed, and nothing happened yet.
    let mut w = saved(3);
    for _ in 0..200 {
        assert_eq!(w.see(&recorded(13080)), Action::Wait);
    }
    assert_eq!(w.until(&recorded(13416)), Action::CheckFiles);
    assert_eq!(w.until(&recorded(13416)), Action::Reopen);

    let mut w = saved(3);
    let still_open = recorded(13080).put(23, 14, &" ".repeat(60)).at(9, 22);
    let end = w.until(&still_open);
    unsure(&end);
    stays(&mut w, &end);
}

fn reopened(values: &contract::Vals) -> Watch {
    let mut w = Watch::sccv_with(map("sccv"), values);
    w.walk(&to_the_save_question());
    w.walk(&to_the_file_check());
    w.walk(&[(0, Action::Key(ENTER)), (14545, key("23")), (15158, Action::Key(ENTER))]);
    w
}

/// Recorded pages of the second opening, then the same with another record or none.
#[test]
fn reopens_and_compares() {
    let Action::ScreenVerified(seen) = reopened(&vals(SCCV)).until(&recorded(15217)) else { panic!("not verified") };
    let shown = |key: &str| seen.boxes.iter().find(|b| b.key == key).unwrap();
    assert_eq!(seen.title, "Manutencao    de    Clientes");
    assert_eq!(seen.boxes.len(), 11);
    for (key, value) in SCCV {
        assert_eq!(shown(key).shown, *value);
    }
    // The number that the runner gave is told, though the job does not hold it.
    assert_eq!((shown("code").shown.as_str(), shown("code").bytes.as_str()), ("23", "3233"));
    assert_eq!(shown("phone").bytes, text::raw_hex(b"(0019)555-0199"), "the bytes are the screen's own, with its marks");
    assert_eq!((seen.raw.len(), seen.raw[9].contains("SAMPLE, MARIA MACIEIRA")), (25, true));

    let end = reopened(&vals(SCCV)).until(&recorded(15217).put(9, 22, "SAMPLE, MARIO MACIEIRA"));
    assert!(unsure(&end).contains("name"));
    // "New number! Shall I add it?" means that the record is not in the book. The map's S would add an empty one.
    let end = reopened(&vals(SCCV)).until(&recorded(1831));
    assert!(unsure(&end).contains("Codigo novo! Deseja cadastrar (S/N)?"));
}

/// The recorded page of a known customer, shown while a new one is typed.
#[test]
fn old_refusal_is_quoted() {
    let mut w = before(1831);
    let end = w.until(&recorded(15217));
    assert_eq!(end, Action::Refuse(REFUSAL.to_owned()));
    stays(&mut w, &end);
    // The very same page after the record was opened again is the proof.
    assert!(matches!(reopened(&vals(SCCV)).until(&recorded(15217)), Action::ScreenVerified(_)));

    // A box that does not let the cursor go says no without a word. Recorded page, cursor put back into the box.
    let mut w = before(7361);
    let stuck = recorded(7361).at(13, 24);
    assert_eq!(w.until(&stuck), Action::Key(ENTER));
    let Action::Refuse(why) = w.until(&stuck) else { panic!("not refused") };
    assert!(why.contains("state"), "{why}");
}

/// The recorded menu in the middle of a form, the recorded form with an error over it (changed), and a drawn DOS prompt.
#[test]
fn strange_screen_is_unsure() {
    let dos = Page::drawn("cp860").put(0, 0, "C:\\>").at(0, 4);
    let error = recorded(3832).put(15, 0, "Error BASE/1003  Variable does not exist: MNOMECLI").at(15, 50);
    for strange in [recorded(0), dos.clone(), error.clone()] {
        let mut w = before(3832);
        let end = w.until(&strange);
        unsure(&end);
        stays(&mut w, &end);
    }
    assert!(unsure(&before(3832).until(&error)).contains("Error BASE/1003"));
    // The same before anything was opened, and after the save key.
    unsure(&Watch::new(map("sccv"), job(&map("sccv"), &vals(SCCV)), Some("23")).until(&dos));
    let mut w = before(12423);
    w.walk(&to_the_file_check()[..2]);
    unsure(&w.until(&recorded(12423).put(23, 14, "Erro de gravacao no disco                ")));
}

/// Recorded form with one word moved by one place.
#[test]
fn moved_words_stop_before_typing() {
    let first = recorded(699);
    let moved = [
        first.clone().put(9, 11, " Nome.....:"),
        first.clone().put(6, 25, " Manutencao    de    Clientes"),
        first.clone().put(19, 40, "x"),
        first.clone().put(23, 14, "<Esc>-Retorna <ENTER>-Tabela de Codigo "),
    ];
    for page in moved {
        let mut w = Watch::sccv();
        let end = w.until(&page);
        needs_person(&end);
        stays(&mut w, &end);
    }
    assert_eq!(Watch::sccv().until(&first), key("23"));
    // The print is good for the first box only. Later the words are compared with the form as it was then.
    let end = before(3832).until(&recorded(3832).put(14, 10, " Telefone."));
    assert!(unsure(&end).contains("Telefone"));
    // Its own date is masked, so another day is fine.
    assert_eq!(before(3832).until(&recorded(3832).put(13, 56, "01/01/27")), key("RUA DO EXEMPLO, 7"));
}

/// Recorded pages, looked at every 20 ms.
#[test]
fn screen_must_be_still_before_a_key() {
    let mut w = Watch::sccv();
    let page = recorded(699);
    let start = w.now;
    assert_eq!(w.until(&page), key("23"));
    assert!(w.now - start >= 120, "{} ms", w.now - start);

    // The cursor alone moves, then the colour alone. The words stay the same.
    let mut w = Watch::sccv();
    let bright = page.clone().paint(8, 22, 5, 0x70);
    for i in 0..200 {
        let now = if i % 4 < 2 {
            page.clone()
        } else if i % 8 < 4 {
            page.clone().at(8, 23)
        } else {
            bright.clone()
        };
        assert_eq!(w.see(&now), Action::Wait);
    }
    assert_eq!(w.until(&page), key("23"));
    // One key for one screen: until something changes, the next one waits.
    for _ in 0..200 {
        assert_eq!(w.see(&page), Action::Wait);
    }
    // A screen that never stands still ends too.
    let mut w = Watch::sccv();
    let mut end = Action::Wait;
    for i in 0..2_000 {
        end = w.see(&page.clone().put(20, 5, ["/", "-"][i % 2]));
        if end != Action::Wait {
            break;
        }
    }
    unsure(&end);

    // Two looks with the machine asleep between them are not a screen that stood still for that time.
    let mut w = Watch::sccv();
    assert_eq!(w.see(&page), Action::Wait);
    w.now += 3_600_000;
    assert_eq!(w.see(&page), Action::Wait);
}

/// The recorded page that offers "<E>xclui", recorded pages with a question about deleting, and drawn footers.
#[test]
fn danger_key_is_never_pressed() {
    let good = map("sccv");
    let refused = |map: contract::FormMap| {
        let job = job(&map, &vals(SCCV));
        let Err(end) = Driver::new(&map, &job, Some("23")) else { panic!("a dangerous map was taken") };
        needs_person(&end);
    };
    // The map itself presses the key that its own list calls dangerous.
    let mut bad = good.clone();
    bad.after_save_answers[1].press = vec![text("E")];
    refused(bad);
    // The question is about deleting, posting, closing the day or purging, in the languages of the old programs.
    for words in [
        "Confirma exclusao (S/N)?",
        "Delete this record (Y/N)?",
        "Post entries now?",
        "Fechar o caixa (S/N)?",
        "Vuoi eliminare?",
        "Purge file?",
    ] {
        let mut bad = good.clone();
        bad.after_save_answers.push(answer(words, text("S")));
        refused(bad);
    }
    // The map forgot which key is dangerous. The screen still says it.
    let mut bad = good.clone();
    bad.danger_keys.clear();
    bad.after_save_answers.push(Answer { when_shown: "ja cadastrado".into(), press: vec![text("E")], line: None });
    let mut w = Watch::sccv_with(bad, &vals(SCCV));
    w.walk(&to_the_save_question()[..2]);
    needs_person(&w.until(&recorded(15217)));
    let mut bad = map("fluxo");
    bad.danger_keys.clear();
    bad.path_keys[0].press = Key::Key(NamedKey::F6);
    let job = job(&bad, &fluxo());
    let mut w = Watch::new(bad, job, None);
    let menu = Page::drawn("cp850").put(5, 5, "Cadastro").put(24, 2, "Esc-Sair  Enter-Confirma  F2-Consulta  F5-Altera  F6-Exclui");
    needs_person(&w.until(&menu));

    // The same words in the footer stop nobody who presses another key.
    let mut w = Watch::new(map("fluxo"), old::job(&map("fluxo"), &fluxo()), None);
    assert_eq!(w.until(&menu), Action::Key(ENTER));
    // In a box an E is a letter.
    let mut w = Watch::sccv_with(good, &with(&[("name", "E")]));
    w.walk(&to_the_save_question()[..3]);
    assert_eq!(w.until(&recorded(2163)), key("E"));
}

fn fluxo() -> contract::Vals {
    vals(&[
        ("number", "1001"),
        ("account", "SAMPLE"),
        ("agency", "101"),
        ("opening", "1234,56"),
        ("now", "987,65"),
        ("since", "05/06/2027"),
    ])
}

fn answer(words: &str, press: Key) -> Answer {
    let line = QuestionLine { row: 23, col: 14, width: 66, text: words.to_owned() };
    Answer { when_shown: words.to_owned(), press: vec![press], line: Some(line) }
}

/// The recorded form with a DRAWN question about printing. None of our programs was recorded while it asked one.
#[test]
fn printer_question_is_answered_no() {
    const PRINT: &str = "Imprimir a ficha agora (S/N)?";
    let page = recorded(13080).put(23, 14, PRINT).at(23, 43);
    let run = |map: contract::FormMap| {
        let mut w = Watch::sccv_with(map, &vals(SCCV));
        w.walk(&to_the_save_question());
        w.walk(&to_the_file_check()[..2]);
        w.until(&page)
    };
    let mut asks = map("sccv");
    asks.after_save_answers.push(answer(PRINT, text("N")));
    assert_eq!(run(asks), key("N"));
    // A map that does not know the question gets no key pressed.
    assert!(unsure(&run(map("sccv"))).contains("Imprimir a ficha agora"));
    // A map that would say yes is not used at all.
    for (words, yes) in [(PRINT, text("S")), ("Print the receipt?", text("Y")), ("Stampare la scheda?", ENTER)] {
        let mut bad = map("sccv");
        bad.after_save_answers.push(answer(words, yes));
        let job = job(&bad, &vals(SCCV));
        needs_person(&Driver::new(&bad, &job, Some("23")).err().unwrap());
    }
}

/// No screen at all: the letters are looked at before the first key.
#[test]
fn letters_not_proven_is_refused() {
    let start = |map: contract::FormMap, name: &str| {
        let job = job(&map, &with(&[("name", name)]));
        Driver::new(&map, &job, Some("23")).err()
    };
    assert_eq!(start(map("sccv"), "SAMPLE, JOÃO"), None);
    for name in ["SAMPLE, ŁUCJA", "SAMPLE, 山田", "SAMPLE\u{7f}", "SAMPLE\nX"] {
        let Some(Action::Refuse(why)) = start(map("sccv"), name) else { panic!("{name} was taken") };
        assert!(why.contains("name"), "{why}");
    }
    // Without a proven table only plain letters and digits are typed.
    let mut guess = map("sccv");
    guess.text.input.proof = LetterProof::None;
    assert!(matches!(start(guess.clone(), "SAMPLE, JOÃO"), Some(Action::Refuse(_))));
    // The pure step refuses too, on the very first screen.
    let job = job(&guess, &with(&[("name", "JOÃO"), ("code", "23")]));
    assert!(matches!(step(&guess, &job, &recorded(0).screen(), BEGIN), (Action::Refuse(_), Phase { step: Step::Done, .. })));
}

/// The recorded form with a DRAWN name. No page with a slash in a box was recorded.
#[test]
fn slash_in_a_name_is_a_letter() {
    let mut w = Watch::sccv_with(map("sccv"), &with(&[("name", "SAMPLE S/A"), ("address", "RUA A/B")]));
    w.walk(&to_the_save_question()[..3]);
    assert_eq!(w.until(&recorded(2163)), key("SAMPLE S/A"));
    let typed = recorded(2163).put(9, 22, "SAMPLE S/A").at(9, 32);
    assert_eq!(w.until(&typed), Action::Key(ENTER));
    assert_eq!(w.until(&typed.at(10, 22)), key("RUA A/B"));
}
