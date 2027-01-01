//! The list of files itself. Everything starts from it, so a list with a mistake in it stops the work.
#[path = "saves/mod.rs"]
mod saves;
use check::{BookFile, Input, Role, check, files_of};
use contract::{BookSource, SideChange, SideKind};
use saves::replay;

/// The program of the save under another name, so that it is one that the checker does not know. It brings the list that the
/// checker has for it.
fn learned() -> (Input, BookSource, BookSource) {
    let (mut i, a, b) = replay("fluxo-3");
    i.files = serde_json::from_str(include_str!("../../../programs/fluxo/files.json")).expect("list");
    i.map.program_id = "learned".into();
    (i, a, b)
}

fn refused(change: impl FnOnce(&mut Input)) -> (&'static str, String) {
    let (mut i, a, b) = learned();
    change(&mut i);
    let why = check(&i, &a, &b, None).expect_err("a list with a mistake").remove(0);
    (why.code, why.about)
}

fn one(list: &mut [BookFile], is: impl Fn(&BookFile) -> bool) -> &mut BookFile {
    list.iter_mut().find(|f| is(f)).expect("a file of this kind")
}

#[test]
fn a_learned_program_brings_its_own_list() {
    let (i, a, b) = learned();
    assert!(check(&i, &a, &b, None).is_ok());
}

#[test]
fn nobody_can_hand_in_a_list_for_a_program_that_we_know() {
    assert_eq!(refused(|i| i.map.program_id = "fluxo".into()), ("map", "files".into()));
}

#[test]
fn without_a_list_there_is_no_answer() {
    assert_eq!(refused(|i| i.files.clear()), ("map", "files".into()));
}

#[test]
fn every_mistake_in_a_list_has_the_name_of_its_file() {
    let (i, ..) = learned();
    let name = |role: Role| i.files.iter().find(|f| f.role == role).expect("role").file.clone();
    let (index, kept, table) = (name(Role::Index), name(Role::Kept), name(Role::Table));
    assert_eq!(refused(|i| i.files.push(i.files[0].clone())), ("map", i.files[0].file.clone()), "twice");
    assert_eq!(refused(|i| one(&mut i.files, |f| f.role == Role::Index).of = None), ("map", index.clone()), "no table");
    assert_eq!(refused(|i| one(&mut i.files, |f| f.role == Role::Index).of = Some(kept.clone())), ("map", index), "no table of that name");
    assert_eq!(refused(|i| one(&mut i.files, |f| f.role == Role::Kept).why = None), ("map", kept.clone()), "no reason");
    let rule = SideChange { file: kept.clone(), kind: SideKind::Counter, column: None, note: "moves".into() };
    assert_eq!(refused(|i| i.map.side_changes.push(rule)), ("map", kept.clone()), "the map and the list disagree");
    let rule = SideChange { file: table.clone(), kind: SideKind::Index, column: None, note: "sorted".into() };
    assert_eq!(refused(|i| i.map.side_changes.push(rule)), ("map", table), "a table and no index");
}

/// An index that holds only some of the records looks sound. Nobody may take it for one that leads to all of them.
#[test]
fn an_index_of_some_records_is_not_taken_for_a_whole_one() {
    let (i, mut book, _) = replay("camera3");
    let index = |book: &BookSource| files_of(&[book], &i.map).expect("list").into_iter().find(|f| f.file == "SOCIOS02.CDX").expect("index");
    assert_eq!(index(&book).tags.len(), 1);
    book.files.get_mut("SOCIOS02.CDX").expect("index")[1536 + 14] |= 8;
    assert!(index(&book).tags.is_empty());
}
