//! Every part of every file of the five books, damaged in every kind of job. The program makes the cases itself. Each one must
//! be refused, or stand in the list below with the reason why it may pass. An entry that lets nothing through is an error too.
//!
//! Each part of a file is tried at its first and its last byte, and of many rows, items or keys five are tried. Every byte that the
//! job itself changed is tried too, and the whole place of the register that the new item takes. For every single
//! byte of every file, also of the long ones (more than an hour):
//! EVERY=byte cargo test --release -p check --test every_part -- --nocapture
//! EVERY=head tries beside the normal ones every byte of the memo files and of the heads of the tables.
mod parts;
mod saves;

use Where::*;
use check::{Answer, BookFile, Input, Role};
use contract::{BookSource, FormMap, Proof};
use saves::{ask, edit_of, replay, undo_of};
use std::collections::{BTreeMap, BTreeSet};

/// Where the damage is: only in the book from before the job, only in the new one, or in both, so it was there already.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Where {
    Parent,
    Child,
    Both,
}

/// What may pass: the part, where, in which jobs, and why.
const MAY_PASS: &[(&str, &[Where], &[&str], &str)] = &[
    // Bytes that lead nowhere. A change of one of them during a job from the phone is refused in a table, and passes in an index.
    (
        "column: address in the old computer",
        &[Both],
        &ALL,
        "where the column stood in the memory of that computer. It is another number in every book",
    ),
    ("column: behind the name", &[Both], &ALL, "the name ends with a zero, and what stands behind it was in the memory by chance"),
    ("column: empty places", &[Both], &ALL, "the format gives them no meaning. Fluxo and Alankar have chance bytes here"),
    ("column: decimals of a date or a memo", &[Both], &ALL, "neither has any. Fluxo writes a 2 here for its dates"),
    (
        "empty item: any byte",
        &[Both],
        &ALL,
        "the place has no number, so it holds no item. The program writes all of it when it takes the place",
    ),
    (
        "empty item that the record takes",
        &[Parent],
        &["add", "desk", "import"],
        "the item is compared whole after the job, with the request or with the empty form, and never with the empty place before it",
    ),
    ("item: bytes without a name", &[Both], &ALL, "between the columns of the register. Nobody knows them, so a job may not change them"),
    ("record of the job: bytes without a name", &[Both], &["add", "edit", "desk", "import"], "the same bytes in the new item"),
    ("record of the job: bytes without a name", &[Child], &AWAY, "the same bytes in the new item, and the answer names the item"),
    ("index head: a count of the program for itself", &[Child, Both], &ALL, "goes up with every save and says nothing about a record"),
    ("index page: free entry", &[Child, Both], &ALL, "a place that waits for a key. Its old bytes are never read"),
    ("index page: free bytes", &[Child, Both], &ALL, "between or behind the entries. No slot leads there"),
    // The undo right after the add starts from the very book that the add left, so there every byte counts.
    ("index head: a count of the program for itself", &[Parent], &BUT_UNDO, "the same"),
    ("index page: free entry", &[Parent], &BUT_UNDO, "the same"),
    ("index page: free bytes", &[Parent], &BUT_UNDO, "the same"),
    // Another good book. The words differ, and nothing is broken.
    ("row: words", &[Both], &ALL, "the customer had another word before the job too. In a column with an index it is refused"),
    ("item: words", &[Both], &ALL, "the same for an item of the register"),
    (
        "record of the job: words",
        &[Both],
        &["edit", "undo", "desk", "import"],
        "the record that is edited or taken out had another word before the job too",
    ),
    ("record of the job: words", &[Child], &AWAY, "nobody asked for other words there, and the answer names the record"),
    (
        "record of the job: a date or a counter of the program",
        &[Both],
        &["edit", "undo", "desk", "import"],
        "the same for a column that the program fills",
    ),
    ("record of the job: a date or a counter of the program", &[Parent], &["edit"], "the day before was another one"),
    (
        "record of the job: a date or a counter of the program",
        &[Child],
        &AWAY,
        "a person may type it there, and the answer names the record",
    ),
    ("table: day", &[Parent], &BUT_UNDO, "the last save before the job was on another day"),
    ("table: day", &[Both], &ALL, "the same"),
    (
        "table: day",
        &[Child],
        &["desk", "import", "undo"],
        "a day of the visit, the day of another computer, or the day that an undo did not touch",
    ),
    // A visit at the desk may mend an index, and the answer names it as repaired.
    ("index*", &[Parent], &["desk"], "the program can make it again. The index after the visit is proven whole"),
    ("stock index*", &[Parent], &["desk"], "the same for the index of the register"),
    // Files that nobody reads. They stand in programs/*/files.json with the reason, and the answer of a visit names them.
    ("counter*", &[Both], &ALL, "nobody reads it, and it was so before the job"),
    ("words*", &[Both], &ALL, "the same"),
    ("kept*", &[Both], &ALL, "the same"),
    ("counter*", &[Parent, Child], &["import"], "a book from outside has the totals of another shop, and the answer names the file"),
    ("words*", &[Parent, Child], &["import"], "the same"),
    ("kept*", &[Parent, Child], &["import"], "the same"),
    (
        "place that the program writes",
        &[Parent],
        &["add", "edit", "desk", "import"],
        "the few bytes that the real saves changed. Before the job another word stood there",
    ),
    ("place that the program writes", &[Child], &ALL, "another time, another number of the run, or the byte that nobody can explain"),
    ("place that the program writes", &[Both], &ALL, "it was so before the job"),
    ("counter of one length file: kept from before", &[Child], &["desk"], "a visit can end without a start of the program"),
    (
        "index file: kept from before",
        &[Child],
        &["import"],
        "a list of different names may leave out a record of the new book, and the answer names that record",
    ),
    ("words of one length file: kept from before", &[Child], &["add", "undo", "desk"], "the same for the price sign"),
    ("page file: kept from before", &[Child], &["add", "undo", "desk"], "the same for what it printed"),
    // A page is written anew as a whole, so after the job all of it is proven.
    ("page*", &[Parent], &["add", "edit", "desk"], "another thing was printed before the job, like the slip of a sale"),
    ("page*", &[Both], &ALL, "nobody reads it, and it was so before the job"),
    ("page*", &[Parent, Child], &["import"], "the same as for words"),
];
const ALL: [&str; 5] = JOBS;
const BUT_UNDO: [&str; 4] = ["add", "edit", "desk", "import"];
/// Away from the phone: at the desk of the shop, or a book from another computer.
const AWAY: [&str; 2] = ["desk", "import"];

const JOBS: [&str; 5] = ["add", "edit", "undo", "desk", "import"];

/// A good job: what was asked, the book before, the book after it, and for an undo the book that the add left.
struct Work {
    job: &'static str,
    input: Input,
    parent: BookSource,
    child: BookSource,
}

impl Work {
    /// The same job on other books. Only the hashes and the names of the changed files are said anew.
    fn ask(&self, parent: &BookSource, child: &BookSource, published: &BookSource) -> Result<Answer, &'static str> {
        let target = (self.job == "undo").then_some(&published.files);
        ask(&self.input, parent, child, target).map_err(|e| e[0].code)
    }
}

/// One letter of the saved record is corrected. In Fluxo it is the name, which stands in an index.
fn edit(id: &str) -> (Input, BookSource, BookSource) {
    match id {
        "dhpos" => edit_of(id, "description", "SAMPLE NOTE BOARD", "SAMPLE WOOD BOARD"),
        "alankar" => edit_of(id, "address", "7 Example Road", "9 Example Road"),
        "fluxo-1" => {
            let (input, parent, mut child) = edit_of(id, "account", "SAMPLE POUPANÇA SÃO JOÃO", "SAMPLE ROUPANÇA SÃO JOÃO");
            let index = child.files.get_mut("BANCONT.NTX").expect("index");
            let at = index.windows(13).rposition(|w| w == b"SAMPLE POUPAN").expect("entry");
            index[at + 7] = b'R';
            (input, parent, child)
        }
        _ => edit_of(id, "address", "RUA DO EXEMPLO, 7", "RUA DO EXEMPLO, 9"),
    }
}

fn work(id: &str, job: &'static str) -> Work {
    let (add, before, after) = replay(id);
    let (input, parent, child) = match job {
        "add" => (add, before, after),
        "edit" => edit(id),
        "undo" => (undo_of(&add, &before, &after), after, before),
        _ => {
            let Proof::Add { typed, .. } = &add.draft.proof else { panic!("an add") };
            (saves::job_on_the_book(job, &add, &before, &after, &[&typed.file_row_key]), before, after)
        }
    };
    Work { job, input, parent, child }
}

/// One thing that got through: the part and where, with an example.
type Passed = BTreeMap<(&'static str, Where, &'static str), String>;

/// A part has a narrower name when it is the record of this job, or a column that the map lets the program move by itself.
fn named(map: &FormMap, f: &BookFile, rows: usize, (part, piece): (&'static str, usize)) -> &'static str {
    const STOCK: [&str; 13] =
        ["DESC", "PRICE", "CATEGORY", "TAX", "SOLD", "VALUE", "ONHAND", "STOCK", "COST", "MODEL", "PACK", "VENDORNO", "SALE"];
    if f.file == map.file && part.starts_with("empty item") && piece / 1000 == 977 {
        return "empty item that the record takes";
    }
    if f.file != map.file || !["row: words", "item: words", "item: bytes without a name"].contains(&part) {
        return part;
    }
    let column = match &f.columns {
        Some(columns) => columns.split(", ").nth(piece % 1000).and_then(|c| c.split(' ').next()).expect("column"),
        None => STOCK[piece % 1000],
    };
    let moves = |c: &contract::SideChange| c.file == f.file && c.column.as_deref() == Some(column);
    let own = piece / 1000 == if f.columns.is_some() { rows - 1 } else { 977 };
    match own {
        true if part.starts_with("item: bytes") => "record of the job: bytes without a name",
        true if map.side_changes.iter().any(moves) => "record of the job: a date or a counter of the program",
        true => "record of the job: words",
        false => part,
    }
}

struct Look<'a> {
    id: &'a str,
    work: &'a Work,
    list: &'a [BookFile],
    tried: usize,
    passed: Passed,
}

impl Look<'_> {
    /// `harm` gives the damaged file, or None when there is nothing to damage.
    fn case(&mut self, part: &'static str, f: &BookFile, at: usize, places: &[Where], harm: &dyn Fn(&mut BookSource) -> bool) {
        for place in places {
            let (mut parent, mut child) = (self.work.parent.clone(), self.work.child.clone());
            let harmed = match place {
                Parent => harm(&mut parent),
                Child => harm(&mut child),
                Both => harm(&mut parent) && harm(&mut child),
            };
            if !harmed {
                continue;
            }
            self.tried += 1;
            // The book that the add left is the one that the undo starts from.
            let published = if *place == Both { parent.clone() } else { self.work.parent.clone() };
            let Ok(answer) = self.work.ask(&parent, &child, &published) else { continue };
            // What a visit at the desk changed and nobody has read stands in the answer.
            let changed = parent.files[&f.file] != child.files[&f.file];
            if AWAY.contains(&self.work.job) && changed && matches!(f.role, Role::Counter | Role::Words | Role::Kept) {
                assert!(answer.changed_not_read.contains(&f.file), "{} {part}: {} is not named", self.id, f.file);
            }
            if self.work.job == "desk" && *place == Parent && part.starts_with("index file") {
                assert!(answer.repaired.contains(&f.file), "{} {part}: {} is not named", self.id, f.file);
            }
            self.passed.entry((part, *place, self.work.job)).or_insert_with(|| format!("{} {} byte {at}", self.id, f.file));
        }
    }

    fn whole_files(&mut self) {
        const ALL: [Where; 3] = [Parent, Child, Both];
        for f in self.list {
            let name = &f.file;
            let data = |b: &BookSource| b.files[name].clone();
            self.case("file: gone", f, 0, &ALL, &|b| b.files.remove(name).is_some());
            self.case(whole(f, "emptied"), f, 0, &ALL, &|b| !std::mem::take(b.files.get_mut(name).expect("file")).is_empty());
            self.case(whole(f, "one byte shorter"), f, 0, &ALL, &|b| b.files.get_mut(name).expect("file").pop().is_some());
            for more in [0, b' ', 0x1a] {
                self.case(whole(f, "one byte longer"), f, 0, &ALL, &|b| {
                    b.files.get_mut(name).expect("file").push(more);
                    true
                });
            }
            self.case("file: another name", f, 0, &ALL, &|b| {
                let data = b.files.remove(name).expect("file");
                b.files.insert(name.to_lowercase(), data).is_none()
            });
            self.case("file: twice, in capitals and in small letters", f, 0, &ALL, &|b| {
                b.files.insert(name.to_lowercase(), data(b)).is_none()
            });
            for other in self.list.iter().filter(|o| o.role == f.role && o.file != *name) {
                self.case(whole(f, "another one of its kind"), f, 0, &ALL, &|b| {
                    let (one, two) = (data(b), b.files[&other.file].clone());
                    b.files.insert(name.clone(), two) != b.files.insert(other.file.clone(), one)
                });
            }
            let before = self.work.parent.files[name].clone();
            self.case(whole(f, "kept from before"), f, 0, &[Child], &|b| {
                b.files.insert(name.clone(), before.clone()) != Some(before.clone())
            });
        }
        let none = &self.list[0];
        self.case("file: one that nobody listed", none, 0, &ALL, &|b| b.files.insert("NEW.NDX".into(), vec![1, 2, 3]).is_none());
    }

    fn bytes(&mut self, every: Every) {
        for f in self.list {
            let touched = touched(f, &self.work.parent.files[&f.file], &self.work.child.files[&f.file]);
            for (places, book) in [(&[Parent][..], &self.work.parent), (&[Child, Both], &self.work.child)] {
                let data = &book.files[&f.file];
                let parts = parts::of(f, data);
                let rows = usize::from(data.get(4).copied().unwrap_or(0));
                let all: BTreeSet<_> =
                    chosen(f, data, &parts, every).into_iter().chain(touched.iter().copied().filter(|at| *at < data.len())).collect();
                for at in all {
                    let part = named(&self.work.input.map, f, rows, parts[at]);
                    self.case(part, f, at, places, &|b| {
                        b.files.get_mut(&f.file).expect("file").get_mut(at).map(|byte| *byte ^= 1).is_some()
                    });
                }
            }
            // The long run takes more than an hour. What it has found so far stays in its output when somebody stops it.
            if every != Every::Few {
                println!("{} {} {}: {} tried, passed {:?}", self.id, self.work.job, f.file, self.tried, self.passed.keys());
            }
        }
    }
}

/// What happened to a whole file, by its role.
fn whole(f: &BookFile, what: &'static str) -> &'static str {
    let role = match f.role {
        Role::Counter if f.size.is_some() => "counter of one length",
        Role::Counter => "counter",
        Role::Words if f.frame.is_some() => "page",
        Role::Words if f.size.is_some() => "words of one length",
        Role::Words => "words",
        Role::Kept => "kept",
        Role::Index if f.why.is_some() => "index without a rule",
        Role::Index => "index",
        Role::Table => "table",
        Role::Memo => "memo",
    };
    Box::leak(format!("{role} file: {what}").into_boxed_str())
}

/// Every byte that the good job changed, and the whole place that the register gives to its new item. What a job writes over is
/// the one place where a wrong byte of the old book leaves no trace, so each byte of it is tried.
fn touched(f: &BookFile, old: &[u8], new: &[u8]) -> BTreeSet<usize> {
    let mut all: BTreeSet<_> = (0..old.len().max(new.len())).filter(|at| old.get(*at) != new.get(*at)).collect();
    if f.role == Role::Table && f.columns.is_none() {
        let places: BTreeSet<_> = all.iter().map(|at| at / 120).collect();
        all.extend(places.into_iter().flat_map(|n| n * 120..(n + 1) * 120));
    }
    all
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Every {
    Few,
    Head,
    Byte,
}

/// The first and the last byte of each part. Of many rows, items or keys: the first two, the middle one and the last two.
fn chosen(f: &BookFile, data: &[u8], parts: &parts::Parts, every: Every) -> BTreeSet<usize> {
    if every == Every::Byte {
        return (0..parts.len()).collect();
    }
    let head = match f.role {
        Role::Memo => data.len(),
        Role::Table if f.columns.is_some() => usize::from(u16::from_le_bytes([data[8], data[9]])),
        _ => 0,
    };
    let mut pieces: BTreeMap<&str, BTreeMap<usize, Vec<usize>>> = BTreeMap::new();
    for (at, (part, piece)) in parts.iter().enumerate() {
        pieces.entry(part).or_default().entry(*piece).or_default().push(at);
    }
    let few = |mut all: Vec<Vec<usize>>| {
        let n = all.len();
        let keep = [0, 1, n / 2, n.saturating_sub(2), n - 1];
        let mut i = 0;
        all.retain(|_| (keep.contains(&i), i += 1).0);
        all
    };
    let mut got: BTreeSet<usize> = (0..if every == Every::Head { head } else { 0 }).collect();
    for (part, pieces) in pieces {
        // Every column of the chosen rows.
        let rows: BTreeMap<usize, Vec<Vec<usize>>> = if part.contains("words") && !part.contains("any byte") {
            pieces.into_iter().fold(BTreeMap::new(), |mut all, (piece, at)| {
                all.entry(piece / 1000).or_insert_with(Vec::new).push(at);
                all
            })
        } else {
            pieces.into_iter().map(|(piece, at)| (piece, vec![at])).collect()
        };
        for row in few(rows.into_values().map(|columns| columns.into_iter().flat_map(|c| [c[0], c[c.len() - 1]]).collect()).collect()) {
            got.extend(row);
        }
    }
    got
}

fn look(id: &str, job: &'static str) -> (usize, Passed) {
    let every = match std::env::var("EVERY").as_deref() {
        Ok("byte") => Every::Byte,
        Ok("head") => Every::Head,
        _ => Every::Few,
    };
    let work = work(id, job);
    work.ask(&work.parent, &work.child, &work.parent).unwrap_or_else(|code| panic!("{id} {job}: the good one is refused: {code}"));
    let program = id.split_once('-').map_or(id, |(program, _)| program);
    let text = std::fs::read_to_string(format!("../../programs/{program}/files.json")).expect("list");
    let mut list: Vec<BookFile> = serde_json::from_str(&text).expect("list");
    // later_steps.rs looks at the files that come with a sale.
    list.retain(|f| !f.later);
    let mut look = Look { id, work: &work, list: &list, tried: 0, passed: Passed::new() };
    look.whole_files();
    look.bytes(every);
    (look.tried, look.passed)
}

/// A star at the end of an entry stands for every part whose name begins so.
fn same(listed: &str, part: &str) -> bool {
    listed.strip_suffix('*').map_or(listed == part, |start| part.starts_with(start))
}

#[test]
fn nothing_passes_but_what_is_listed() {
    let ids = ["sccv", "alankar", "camera3", "dhpos", "fluxo-1"];
    let all: Vec<(usize, Passed)> = std::thread::scope(|s| {
        let runs: Vec<_> = ids.iter().flat_map(|id| JOBS.map(|job| s.spawn(move || look(id, job)))).collect();
        runs.into_iter().map(|run| run.join().expect("a run")).collect()
    });
    let tried: usize = all.iter().map(|(n, _)| n).sum();
    let mut passed = Passed::new();
    for ((part, place, job), example) in all.into_iter().flat_map(|(_, p)| p) {
        passed.entry((part, place, job)).or_insert(example);
    }
    println!("{tried} damaged books, {} kinds of damage passed", passed.len());
    let listed = |part: &str, place: Where, job: &str| {
        MAY_PASS.iter().any(|(p, places, jobs, _)| same(p, part) && places.contains(&place) && jobs.contains(&job))
    };
    let wrong: Vec<_> = passed.iter().filter(|((part, place, job), _)| !listed(part, *place, job)).collect();
    wrong.iter().for_each(|w| println!("NOT LISTED {w:?}"));
    let mut idle = Vec::new();
    for (part, places, jobs, why) in MAY_PASS {
        assert!(!why.is_empty());
        for place in *places {
            let used = |job: &str| passed.keys().any(|(p, at, j)| same(part, p) && at == place && *j == job);
            idle.extend(jobs.iter().filter(|job| !used(job)).map(|job| (part, place, job)));
        }
    }
    idle.iter().for_each(|i| println!("LISTED FOR NOTHING {i:?}"));
    assert!(tried > 20_000, "{tried}");
    assert!(wrong.is_empty() && idle.is_empty(), "{} not listed, {} listed for nothing", wrong.len(), idle.len());
}
