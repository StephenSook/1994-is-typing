//! One record, one key. A number can be written in many ways, and all of them are the same customer.
mod saves;

use check::{Input, book_sha, check};
use contract::{BookSource, Proof};
use saves::{edit_of, edited, foxpro::index_again, replay, whole_book};

/// A runner that believes what the file says: its hash, its list of files and its three keys all follow the file.
#[track_caller]
fn answer(input: &Input, before: &BookSource, after: &BookSource, key: &str) -> Result<(), &'static str> {
    let mut i = input.clone();
    i.parent_sha = book_sha(&before.files);
    i.draft.sha = book_sha(&after.files);
    i.draft.other_files_changed = after
        .files
        .iter()
        .filter(|(name, bytes)| **name != i.map.file && before.files.get(*name) != Some(bytes))
        .map(|(name, _)| name.clone())
        .collect();
    if let Proof::Add { typed, .. } | Proof::Edit { typed, .. } = &mut i.draft.proof {
        for k in [&mut typed.changed_row_key, &mut typed.file_row_key, &mut typed.screen_row_key] {
            *k = key.to_owned();
        }
    }
    check(&i, before, after, None).map(drop).map_err(|e| e[0].code)
}

const SOCIOS: &str = "SOCIOS.DBF";

/// The new member of camera3. No box shows the number, so only the key itself can tell.
fn member(number: &[u8; 5]) -> (Input, BookSource, BookSource) {
    let (input, parent, mut after) = replay("camera3");
    let at = parent.files[SOCIOS].len(); // the old end mark is the delete mark of the new row
    after.files.get_mut(SOCIOS).expect("members")[at..at + 5].copy_from_slice(number);
    index_again(&mut after);
    (input, parent, after)
}

#[test]
fn a_number_written_in_another_way_is_not_a_new_customer() {
    let (input, parent, after) = member(b"   23");
    assert_eq!(answer(&input, &parent, &after, "23"), Ok(()));
    for number in [b"00022", b"  022", b"22   ", b" 22  ", b"  +22", b" 22.0", b"  22.", b"   22"] {
        let (input, parent, after) = member(number);
        let key = String::from_utf8_lossy(number).trim().to_owned();
        assert_eq!(answer(&input, &parent, &after, &key), Err("key"), "{key:?}");
    }
}

#[test]
fn a_new_number_must_be_written_as_the_program_writes_it() {
    for number in [b"00024", b"24   ", b"  +24", b" 24.0", b"   -0", b"   00", b"  1e3", b"   .5", b"*****", b"     "] {
        let (input, parent, after) = member(number);
        let key = String::from_utf8_lossy(number).trim().to_owned();
        assert_eq!(answer(&input, &parent, &after, &key), Err("key"), "{key:?}");
    }
    // The program goes on from the highest number, so it never gives a zero.
    let (input, parent, after) = member(b"    0");
    assert_eq!(answer(&input, &parent, &after, "0"), Err("key"));
}

/// The case of the review: the runner and the file agree on 023, and 23 is there already.
#[test]
fn the_same_number_with_a_zero_in_front_is_refused() {
    let (input, parent, after) = member(b"  022");
    assert_eq!(answer(&input, &parent, &after, "022"), Err("key"));
    assert_eq!(answer(&input, &parent, &after, "22"), Err("key"));
}

#[test]
fn two_old_rows_with_one_number_stop_the_book() {
    let (input, mut parent, mut after) = replay("camera3");
    let last = parent.files[SOCIOS].len() - 1 - 300;
    for book in [&mut parent, &mut after] {
        book.files.get_mut(SOCIOS).expect("members")[last + 1..last + 6].copy_from_slice(b"00021");
        index_again(book);
    }
    assert_eq!(answer(&input, &parent, &after, "23"), Err("key"));
}

/// Names are keys too. The program looks for them in capitals, and nobody sees a space at the end.
#[test]
fn a_name_that_looks_the_same_is_refused() {
    let (input, parent, after) = replay("alankar");
    let at = parent.files["ADDRESS.TRP"].len() - 1 + 36;
    for name in ["Sample, Anil Mango", "sample, anil mango", " SAMPLE, ANIL MANGO", "SAMPLE, ANIL MANGO\u{a0}"] {
        let mut i = serde_json::to_value(&input).expect("input");
        i["job"]["values"]["name"] = name.into();
        for k in ["asked", "found", "screenReadback"] {
            i["draft"][k]["name"] = name.into();
        }
        let table = text::Table::by_name(&input.map.text.storage.table).expect("table");
        let Some(bytes) = name.chars().map(|c| table.byte(c)).collect::<Option<Vec<u8>>>() else {
            continue;
        };
        for k in ["askedBytes", "foundBytes"] {
            i["draft"][k]["name"] = text::raw_hex(&bytes).into();
        }
        let mut twin = after.clone();
        let cell = &mut twin.files.get_mut("ADDRESS.TRP").expect("people")[at..at + 40];
        cell.fill(b' ');
        cell[..bytes.len()].copy_from_slice(&bytes);
        assert_eq!(answer(&serde_json::from_value(i).expect("input"), &parent, &twin, name), Err("key"), "{name:?}");
    }
}

#[test]
fn an_edit_names_its_row_as_the_file_does() {
    let (input, parent, after) = edited();
    assert_eq!(answer(&input, &parent, &after, "23"), Ok(()));
    for other in ["023", "+23", "23.0", " 23", "23 "] {
        assert_eq!(answer(&input, &parent, &after, other), Err("key"), "{other:?}");
        let mut i = serde_json::to_value(&input).expect("input");
        i["job"]["editsRow"]["key"] = other.into();
        assert_eq!(answer(&serde_json::from_value(i).expect("input"), &parent, &after, "23"), Err("key"), "{other:?}");
    }
    // The number of the edited row moves to the other end of its column. Its text is the same, its bytes are not.
    let mut moved = after.clone();
    let row = 418 + 22 * 178 + 1;
    let cell = &mut moved.files.get_mut("CVBCLIEN.DBF").expect("customers")[row..row + 5];
    assert_eq!(cell, b"   23");
    cell.copy_from_slice(b"23   ");
    assert_eq!(answer(&input, &parent, &moved, "23"), Err("key"));
}

/// The person approves 007 in a number box. The program would write 7, so a file with 007 was not written by it.
#[test]
fn a_number_in_a_box_is_written_as_the_program_writes_it() {
    let (input, parent, after) = replay("sccv");
    let at = parent.files["CVBCLIEN.DBF"].len();
    for (stored, asked) in [(b"01301000", "01301000"), (b"      -0", "-0")] {
        let mut i = serde_json::to_value(&input).expect("input");
        i["map"]["boxes"][4]["mask"].take();
        i["map"]["boxes"][4]["readBack"] = "trimmed".into();
        i["map"]["boxes"][4].as_object_mut().expect("box").remove("mask");
        i["job"]["values"]["postcode"] = asked.into();
        for k in ["asked", "found", "screenReadback"] {
            i["draft"][k]["postcode"] = asked.into();
        }
        for k in ["askedBytes", "foundBytes"] {
            i["draft"][k]["postcode"] = text::raw_hex(asked.as_bytes()).into();
        }
        let mut other = after.clone();
        other.files.get_mut("CVBCLIEN.DBF").expect("customers")[at + 85..at + 93].copy_from_slice(stored);
        assert_eq!(answer(&serde_json::from_value(i).expect("input"), &parent, &other, "23"), Err("found"), "{asked}");
    }
}

/// A visit at the desk changes many rows at once. A number that only looks different there would become two records.
#[test]
fn a_desk_visit_does_not_respell_a_number() {
    let (input, parent, after) = replay("camera3");
    let desk = |number: &[u8; 5], gone: &str, added: &str| {
        let mut after = after.clone();
        let data = after.files.get_mut(SOCIOS).expect("members");
        let last = parent.files[SOCIOS].len() - 1 - 300;
        assert_eq!(&data[last + 1..last + 6], b"   22");
        data[last + 1..last + 6].copy_from_slice(number);
        index_again(&mut after);
        let keys: Vec<_> = [added, "23", gone].into_iter().filter(|k| !k.is_empty()).collect();
        whole_book("desk", &input, &parent, &after, &keys)
    };
    assert_eq!(desk(b"   22", "", ""), Ok(()));
    // Another number is another customer. The same number in other clothes is not.
    assert_eq!(desk(b"  122", "22", "122"), Ok(()));
    assert_eq!(desk(b"00022", "22", "00022"), Err("key"));
    assert_eq!(desk(b" 22.0", "22", "22.0"), Err("key"));
}

/// Stars are what dBase leaves of a number that did not fit. The number is lost, so nobody can find the record again.
#[test]
fn a_whole_book_brings_no_new_key_that_is_not_a_number() {
    let (input, parent, after) = replay("camera3");
    let last = parent.files[SOCIOS].len() - 1 - 300;
    let with = |number: &[u8; 5]| {
        let mut book = after.clone();
        book.files.get_mut(SOCIOS).expect("members")[last + 1..last + 6].copy_from_slice(number);
        index_again(&mut book);
        book
    };
    for kind in ["desk", "import"] {
        assert_eq!(whole_book(kind, &input, &parent, &with(b"  122"), &["122", "23", "22"]), Ok(()), "{kind}");
        for number in [b"*****", b"  1e3", b"  -  "] {
            let key = String::from_utf8_lossy(number).trim().to_owned();
            let mut keys = [key.as_str(), "23"];
            keys.sort_unstable();
            assert_eq!(whole_book(kind, &input, &parent, &with(number), &[keys[0], keys[1], "22"]), Err("key"), "{kind} {key}");
        }
        // One that was there before we came stops the work of today: nobody can say which key the program made of it.
        let (mut old, mut now) = (parent.clone(), with(b"*****"));
        old.files.get_mut(SOCIOS).expect("members")[last + 1..last + 6].copy_from_slice(b"*****");
        index_again(&mut old);
        assert_eq!(whole_book(kind, &input, &old, &now, &["23"]), Err("index"), "{kind}");
        now.files.get_mut(SOCIOS).expect("members")[last + 10] ^= 1;
        index_again(&mut now);
        assert_eq!(whole_book(kind, &input, &old, &now, &["23", "*****"]), Err("index"), "{kind}");
    }
}

/// At the desk the program itself writes the number, so a new one has its shape. A book from outside may be older than that.
#[test]
fn a_desk_visit_writes_a_number_as_the_program_does() {
    let (input, parent, after) = replay("camera3");
    let last = parent.files[SOCIOS].len() - 1 - 300;
    for (number, keys) in [
        (b"00122", &["00122", "23", "22"][..]),
        (b"122  ", &["122", "23", "22"]),
        (b" +122", &["+122", "23", "22"]),
        (b"22   ", &["23", "22"]),
    ] {
        let mut book = after.clone();
        book.files.get_mut(SOCIOS).expect("members")[last + 1..last + 6].copy_from_slice(number);
        index_again(&mut book);
        assert_eq!(whole_book("desk", &input, &parent, &book, keys), Err("key"), "{keys:?}");
        assert_eq!(whole_book("import", &input, &parent, &book, keys), Ok(()), "{keys:?}");
    }
}

const STOCK: &str = "KEYSHOP.TBL";

/// Another number for one item of the cash register, with its byte in the index.
fn renumber(book: &mut BookSource, was: &str, now: &str) {
    let data = book.files.get_mut(STOCK).expect("stock");
    let place = data.chunks(120).position(|r| r[50..64] == *format!("{was:>14}").as_bytes()).expect("item");
    data[place * 120 + 50..place * 120 + 64].copy_from_slice(format!("{now:>14}").as_bytes());
    book.files.get_mut("KEYSHOP.IDX").expect("index")[place - 1] = (now.parse::<u64>().expect("number") % 256) as u8;
}

/// The cash register marks an item by the value of its number. Two items with one value are one item for it, in every job.
#[test]
fn a_stock_number_is_compared_by_its_value() {
    // A new item, and the same number with a zero in front in an old row.
    let (input, mut parent, mut after) = replay("dhpos");
    assert_eq!(answer(&input, &parent, &after, "900099"), Ok(()));
    for book in [&mut parent, &mut after] {
        renumber(book, "900022", "0900099");
    }
    assert_eq!(answer(&input, &parent, &after, "900099"), Err("key"));

    // An edit of one of the two.
    let (input, mut parent, mut after) = edit_of("dhpos", "description", &said(&replay("dhpos").0, "description"), "SAMPLE WOOD BOARD");
    assert_eq!(answer(&input, &parent, &after, "900099"), Ok(()));
    for book in [&mut parent, &mut after] {
        renumber(book, "900022", "0900099");
    }
    assert_eq!(answer(&input, &parent, &after, "900099"), Err("key"));
}

fn said(input: &Input, field: &str) -> String {
    input.job.values().expect("values")[field].clone()
}

/// Both were in the book before we came. No job can say which of them it means, so none is accepted.
#[test]
fn two_old_items_with_one_number_stop_the_book() {
    let (input, mut parent, mut after) = replay("dhpos");
    for book in [&mut parent, &mut after] {
        renumber(book, "900022", "0900021");
    }
    assert_eq!(answer(&input, &parent, &after, "900099"), Err("key"));
    for kind in ["desk", "import"] {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["900099"]), Err("key"), "{kind}");
    }
}

#[test]
fn a_desk_visit_or_an_import_does_not_respell_a_stock_number() {
    let (input, parent, after) = replay("dhpos");
    for kind in ["desk", "import"] {
        assert_eq!(whole_book(kind, &input, &parent, &after, &["900099"]), Ok(()), "{kind}");
        let mut other = after.clone();
        renumber(&mut other, "900022", "900122");
        assert_eq!(whole_book(kind, &input, &parent, &other, &["900099", "900122", "900022"]), Ok(()), "{kind}");
        let mut same = after.clone();
        renumber(&mut same, "900022", "0900022");
        assert_eq!(whole_book(kind, &input, &parent, &same, &["0900022", "900099", "900022"]), Err("key"), "{kind}");
    }
}

fn set_name(book: &mut BookSource, at: usize, name: &str) {
    let cell = &mut book.files.get_mut("ADDRESS.TRP").expect("people")[at..at + 40];
    cell.fill(b' ');
    cell[..name.len()].copy_from_slice(name.as_bytes());
    index_again(book);
}

#[test]
fn a_whole_book_cannot_add_a_second_spelling_of_a_name() {
    let (input, parent, mut after) = replay("alankar");
    let at = parent.files["ADDRESS.TRP"].len() - 1 + 36;
    let twin = "sample, anil mango";
    for kind in ["desk", "import"] {
        set_name(&mut after, at, "SAMPLE, MARIA MAPLE");
        assert_eq!(whole_book(kind, &input, &parent, &after, &["SAMPLE, MARIA MAPLE"]), Ok(()));
        set_name(&mut after, at, twin);
        assert_eq!(whole_book(kind, &input, &parent, &after, &[twin]), Err("key"), "{kind}");
        assert_eq!(whole_book(kind, &input, &after, &after, &[]), Ok(()), "old pair in {kind}");
    }
}

#[test]
fn new_names_are_compared_with_each_other_and_with_removed_names() {
    let (input, parent, mut after) = replay("alankar");
    let first = 450 + 36;
    for kind in ["desk", "import"] {
        for (name, expected) in [("sample, maria maple", Err("key")), ("sample, anil mango", Err("key")), ("sample, maria maples", Ok(()))]
        {
            set_name(&mut after, first, name);
            let keys = ["SAMPLE, MARIA MAPLE", name, "SAMPLE, ANIL MANGO"];
            assert_eq!(whole_book(kind, &input, &parent, &after, &keys), expected, "{kind} {name}");
        }
    }
}

/// Change the spelling of a real name. Half the time add a digit that makes it a different name.
#[test]
fn random_names_in_whole_books() {
    let (input, parent, mut after) = replay("alankar");
    let data = &parent.files["ADDRESS.TRP"];
    let width = usize::from(u16::from_le_bytes([data[10], data[11]]));
    let start = usize::from(u16::from_le_bytes([data[8], data[9]]));
    let names: Vec<_> = data[start..].chunks_exact(width).map(|row| std::str::from_utf8(&row[36..76]).expect("name").trim()).collect();
    assert!(names.iter().all(|name| !name.contains(|c: char| c.is_ascii_digit())));
    let rounds = std::env::var("RANDOM_KEYS").map_or(256, |s| s.parse::<usize>().expect("rounds"));
    let mut seed = 0x1994_2026_u64;
    let mut next = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed as usize
    };
    let mut good = 0;
    for i in 0..rounds {
        let old = names[next() % names.len()];
        let mut name = " ".repeat(next() % 4);
        name.extend(old.chars().map(|c| if next() % 2 == 0 { c.to_ascii_lowercase() } else { c }));
        let expected = if next() % 2 == 0 {
            name.push(char::from(b'0' + (next() % 10) as u8));
            good += 1;
            Ok(())
        } else {
            Err("key")
        };
        set_name(&mut after, data.len() - 1 + 36, &name);
        let kind = ["desk", "import"][i % 2];
        assert_eq!(whole_book(kind, &input, &parent, &after, &[&name]), expected, "{i} {kind} {name:?}");
    }
    assert!(good > 0 && good < rounds);
    println!("{good} distinct names accepted, {} ambiguous names refused", rounds - good);
}

/// Every table we ship gives one letter to one byte, so two names that read the same are stored the same.
#[test]
fn no_letter_has_two_bytes() {
    for name in text::Table::names() {
        let table = text::Table::by_name(name).expect("table");
        for byte in 0x20..=0xffu8 {
            if let Some(letter) = table.letter(byte) {
                assert_eq!(table.byte(letter), Some(byte), "{name} {letter:?}");
            }
        }
    }
}

/// The person in the last old row is called `old`, and the new one is called `new`.
fn two_people(old: &str, new: &str) -> Result<(), &'static str> {
    let (mut input, mut parent, mut after) = replay("alankar");
    input.map.text.proven_letters += "ßµ";
    // The program itself makes capitals in this box. Here only the rule of its index is asked, also for small letters.
    input.map.boxes.iter_mut().for_each(|b| b.letters = contract::Letters::AsTyped);
    let table = text::Table::by_name(&input.map.text.storage.table).expect("table");
    let bytes = |name: &str| name.chars().map(|c| table.byte(c).expect("letter")).collect::<Vec<u8>>();
    let end = parent.files["ADDRESS.TRP"].len() - 1;
    let width = after.files["ADDRESS.TRP"].len() - parent.files["ADDRESS.TRP"].len();
    let write = |book: &mut BookSource, row: usize, name: &str| {
        let cell = &mut book.files.get_mut("ADDRESS.TRP").expect("people")[row + 36..row + 76];
        cell.fill(b' ');
        cell[..bytes(name).len()].copy_from_slice(&bytes(name));
        index_again(book);
    };
    write(&mut parent, end - width, old);
    write(&mut after, end - width, old);
    write(&mut after, end, new);
    let mut i = serde_json::to_value(&input).expect("input");
    i["job"]["values"]["name"] = new.into();
    ["asked", "found", "screenReadback"].iter().for_each(|k| i["draft"][k]["name"] = new.into());
    ["askedBytes", "foundBytes"].iter().for_each(|k| i["draft"][k]["name"] = text::raw_hex(&bytes(new)).into());
    answer(&serde_json::from_value(i).expect("input"), &parent, &after, new)
}

/// The old program changes one byte at a time. It never makes two letters of one, and it knows nothing of Unicode.
#[test]
fn one_letter_stays_one_letter_in_a_key() {
    for (one, other) in [("Weiss", "Weiß"), ("WEISS", "Weiß"), ("Groszmann", "Großmann"), ("µ", "M")] {
        assert_eq!(two_people(one, other), Ok(()), "{one}, then {other}");
        assert_eq!(two_people(other, one), Ok(()), "{other}, then {one}");
    }
    for (one, other) in [("Weiß", "WEIß"), ("Müller", "MÜLLER"), ("Émile", "émile"), ("Großmann", "großmann")] {
        assert_eq!(two_people(one, other), Err("key"), "{one} and {other}");
        assert_eq!(two_people(other, one), Err("key"), "{other} and {one}");
    }
}
