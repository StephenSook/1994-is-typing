//! The long text behind a deleted row. No list shows it, and the program can bring the row back. So a job from the phone leaves it
//! alone. Here a table of its own stands beside real saves of S.C.C.V., as in a learned program whose map lets the texts change.
mod saves;

use check::{Answer, BookFile, Input, Role};
use contract::{BookSource, SideChange, SideKind};
use saves::{ask, edited, job_on_the_book, replay, undo_of};

const TABLE: &str = "NOTES.DBF";
const TEXTS: &str = "NOTES.DBT";
const OLD: &str = "NOTES.FPT";
const ANNA: (u8, &str, u8) = (b' ', "ANNA", 1);
const DORA: (u8, &str, u8) = (b'*', "DORA", 2);
const WORDS: &[u8] = b"DELETED WORDS";

/// Each row has its mark, a name and the number of its block.
fn notes(rows: &[(u8, &str, u8)]) -> Vec<u8> {
    let mut d = vec![0x83, 126, 12, 31, rows.len() as u8, 0, 0, 0, 97, 0, 19, 0];
    d.resize(32, 0);
    for (name, kind, len) in [(b"NAME", b'C', 8), (b"TEXT", b'M', 10)] {
        let mut column = [0; 32];
        column[..4].copy_from_slice(name);
        (column[11], column[16]) = (kind, len);
        d.extend(column);
    }
    d.push(13);
    for (mark, name, block) in rows {
        d.push(*mark);
        d.extend(format!("{name:<8}{block:>10}").bytes());
    }
    d.push(26);
    d
}

/// One block of 512 bytes for each text, behind the head.
fn texts(all: &[&[u8]]) -> Vec<u8> {
    let mut d = vec![0; 512 * (all.len() + 1)];
    d[0] = all.len() as u8 + 1;
    for (n, text) in all.iter().enumerate() {
        d[512 * (n + 1)..][..text.len()].copy_from_slice(text);
        d[512 * (n + 1) + text.len()..][..2].fill(26);
    }
    d
}

fn with(book: &BookSource, rows: &[(u8, &str, u8)], all: &[&[u8]]) -> BookSource {
    let mut book = book.clone();
    book.files.extend([(TABLE.into(), notes(rows)), (TEXTS.into(), texts(all))]);
    book
}

/// A good job, the book before it and after it, and for an undo the files that the add left.
type Work = (Input, BookSource, BookSource, Option<check::Files>);

fn work(kind: &str) -> Work {
    let (mut add, before, after) = if kind == "edit" { edited() } else { replay("sccv") };
    let (before, after) = (with(&before, &[ANNA, DORA], &[b"LIVE", WORDS]), with(&after, &[ANNA, DORA], &[b"LIVE", WORDS]));
    for (file, kind) in [(TEXTS, SideKind::Memo), (TABLE, SideKind::Counter)] {
        add.map.side_changes.push(SideChange { file: file.into(), kind, column: None, note: "a line of the program".into() });
    }
    saves::as_another(&mut add, &[&before, &after]);
    if kind == "undo" { taken_back(&add, &before, &after) } else { (add, before, after, None) }
}

fn taken_back(add: &Input, before: &BookSource, after: &BookSource) -> Work {
    let answer = ask(add, before, after, None).expect("the add");
    let mut add = add.clone();
    (add.parent_sha, add.draft) = (answer.parent_sha, answer.receipt);
    let mut undo = undo_of(&add, before, after);
    undo.undoes.as_mut().expect("the add").other_rows = answer.other_rows;
    (undo, after.clone(), before.clone(), Some(after.files.clone()))
}

fn said((i, before, _, target): &Work, after: &BookSource) -> Result<Answer, String> {
    ask(i, before, after, target.as_ref()).map_err(|e| format!("{} {}: {}", e[0].code, e[0].about, e[0].why))
}

fn places(answer: Result<Answer, String>) -> Result<Vec<u32>, String> {
    answer.map(|a| a.deleted_places.iter().inspect(|p| assert_eq!(p.file, TABLE)).map(|p| p.row_number).collect())
}

/// An undo says what a person can do instead.
fn refused(kind: &str) -> Result<Vec<u32>, String> {
    let why = match kind {
        "undo" => "so only the program at the shop can take the record out",
        _ => "and the program can bring it back",
    };
    Err(format!("rows {TABLE}: cannot say: the text of a deleted record changed, {why}"))
}

#[test]
fn a_job_from_the_phone_leaves_the_text_of_a_deleted_row_alone() {
    for kind in ["add", "edit", "undo"] {
        let work = work(kind);
        assert_eq!(places(said(&work, &work.2)), Ok(vec![]), "{kind}");
        for n in 0..WORDS.len() {
            let mut bad = work.2.clone();
            bad.files.get_mut(TEXTS).expect("texts")[1024 + n] ^= 1;
            assert_eq!(places(said(&work, &bad)), refused(kind), "{kind} byte {n}");
        }
        let gone = with(&work.2, &[ANNA, DORA], &[b"LIVE", b""]);
        assert_eq!(places(said(&work, &gone)), refused(kind), "{kind}: no text is left");
        // The living text was looked at before as well.
        let living = with(&work.2, &[ANNA, DORA], &[b"LINE", WORDS]);
        assert!(said(&work, &living).is_err(), "{kind}");
    }
}

/// A program may give the block of a deleted row to the next text. The new record leads there and stands in the answer, and so
/// does the place of the row that lost its text.
#[test]
fn a_new_text_may_take_the_block_of_a_deleted_row() {
    let add = work("add");
    let carl = (b' ', "CARL", 2);
    let new = with(&add.2, &[ANNA, DORA, carl], &[b"LIVE", b"WORDS OF CARL"]);
    assert_eq!(places(said(&add, &new)), Ok(vec![2]));
    assert!(said(&add, &new).expect("a yes").row_changes.added.iter().any(|r| r.file == TABLE && r.row_number == 3));
    // At the end of the file, as most programs do it, nothing is lost and nothing is named.
    let more = with(&add.2, &[ANNA, DORA, (b' ', "CARL", 3)], &[b"LIVE", WORDS, b"WORDS OF CARL"]);
    assert_eq!(places(said(&add, &more)), Ok(vec![]));
    let both = with(&add.2, &[ANNA, DORA, (b' ', "CARL", 3)], &[b"LIVE", b"OTHER WORDS", b"WORDS OF CARL"]);
    assert_eq!(places(said(&add, &both)), refused("add"), "the new record leads to another block");

    // Nobody tells the undo what stood there before the add. The words that the add left there may stay.
    let undo = taken_back(&add.0, &add.1, &new);
    assert_eq!(places(said(&undo, &with(&add.1, &[ANNA, DORA], &[b"LIVE", b"WORDS OF CARL"]))), Ok(vec![]));
    assert_eq!(places(said(&undo, &add.1)), refused("undo"));
}

/// The reader opens one memo file for a table. Another one beside it is a file that nobody reads.
#[test]
fn a_second_memo_file_beside_a_table_is_kept() {
    let (mut i, mut before, mut after, _) = work("add");
    for book in [&mut before, &mut after] {
        book.files.insert(OLD.into(), texts(&[b"OTHER TEXT OF THE SHOP"]));
    }
    saves::as_another(&mut i, &[&before, &after]);
    let role = |list: &[BookFile], name: &str| list.iter().find(|f| f.file == name).expect("listed").role;
    assert_eq!([role(&i.files, TEXTS), role(&i.files, OLD)], [Role::Memo, Role::Kept]);
    let bad = |book: &BookSource| {
        let mut book = book.clone();
        book.files.get_mut(OLD).expect("old texts")[512] ^= 1;
        book
    };
    let code = |r: Result<Answer, Vec<check::Reason>>| r.map(|a| a.changed_not_read).map_err(|e| (e[0].code, e[0].about.clone()));
    let side = Err(("side", OLD.to_owned()));
    assert_eq!(code(ask(&i, &before, &after, None)), Ok(vec![]));
    assert_eq!(code(ask(&i, &before, &bad(&after), None)), side);
    let visit = |kind: &str| code(ask(&job_on_the_book(kind, &i, &before, &bad(&before), &[]), &before, &bad(&before), None));
    assert_eq!(visit("desk"), side);
    assert_eq!(visit("import"), Ok(vec![OLD.to_owned()]), "the answer names it");

    // A map that lets a job change it does not fit to the list.
    let mut wide = i.clone();
    wide.map.side_changes.push(SideChange { file: OLD.into(), kind: SideKind::Memo, column: None, note: "texts".into() });
    assert_eq!(code(ask(&wide, &before, &bad(&after), None)), Err(("map", OLD.to_owned())));

    // A list from before this rule takes it for the texts of the table.
    let texts = i.files.iter().find(|f| f.file == TEXTS).expect("texts").clone();
    let old = i.files.iter_mut().find(|f| f.file == OLD).expect("old texts");
    (old.role, old.of, old.why) = (Role::Memo, texts.of, None);
    old.head = {
        let mut one = before.clone();
        let data = one.files.remove(OLD).expect("old texts");
        one.files.insert(TEXTS.into(), data);
        check::files_of(&[&one], &i.map).expect("list").into_iter().find(|f| f.file == TEXTS).and_then(|f| f.head)
    };
    assert_eq!(code(ask(&i, &before, &after, None)), Err(("file", OLD.to_owned())));
}
