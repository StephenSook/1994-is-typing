//! What the machine says it has done. The checker counts everything again and believes none of it.

use crate::typist::Stopped;
use check::Files;
use contract::{
    BookSource, BoxRule, Column, DateOrder, FormMap, Job, Place, ProgramManifest, Proof, ReceiptDraft, Row, ScreenEvidence, Table, Typed,
    Vals,
};

pub fn source(files: &Files, manifest: &ProgramManifest, map: &FormMap) -> BookSource {
    BookSource { files: files.clone(), tables: manifest.tables.clone(), storage_table: map.text.storage.table.clone() }
}

fn table_of(files: &Files, manifest: &ProgramManifest, map: &FormMap) -> Result<Table, Stopped> {
    let book = book::read_book(&source(files, manifest, map)).map_err(|_| Stopped::Entry("the book cannot be read".into()))?;
    book.tables.into_iter().find(|t| t.file == map.file).ok_or_else(|| Stopped::NeedsPerson("the map names no table of the book".into()))
}

/// The number for a new record when the program asks for one: the highest that was ever in the file, and one more.
/// `None` when the person gives the key, or when the program has no box for it.
pub fn next_number(files: &Files, manifest: &ProgramManifest, map: &FormMap, job: &Job) -> Result<Option<String>, Stopped> {
    let asked = job.values();
    let Some(rule) = map.boxes.iter().find(|b| b.column == map.key_column && b.number.is_some()) else { return Ok(None) };
    if !matches!(job, Job::Add { .. }) || asked.is_some_and(|v| v.contains_key(&rule.key)) {
        return Ok(None);
    }
    // A deleted row counts too. Its number can still stand in an old sale.
    let numbers = table_of(files, manifest, map)?.rows.into_iter().filter_map(|r| r.key.trim().parse::<u64>().ok());
    let next = (numbers.max().unwrap_or(0) + 1).to_string();
    if next.len() > usize::from(rule.at.2) {
        return Err(Stopped::NeedsPerson("the program has no free number left".into()));
    }
    Ok(Some(next))
}

/// The bytes that this value becomes in the file, as far as we can tell without looking there. Hex, without the spaces that fill.
fn stored(rule: &BoxRule, column: &Column, map: &FormMap, value: &str) -> Option<String> {
    let table = text::Table::by_name(&map.text.storage.table)?;
    let hex = |s: &str| Some(text::raw_hex(&s.chars().map(|c| table.byte(c)).collect::<Option<Vec<u8>>>()?));
    if value.is_empty() {
        return Some(String::new());
    }
    if let Some(date) = &rule.date {
        let parts: Vec<&str> = value.split('/').collect();
        let [a, b, c] = parts[..] else { return None };
        let (day, month, year) = match date.order {
            DateOrder::Dmy => (a, b, c),
            DateOrder::Mdy => (b, a, c),
            DateOrder::Ymd => (c, b, a),
        };
        // A program of 1994 puts 19 before two digits.
        let century = if date.year_digits == 2 { "19" } else { "" };
        return hex(&format!("{century}{year}{month}{day}"));
    }
    if let Some(number) = &rule.number
        && matches!(column.kind.as_str(), "N" | "F")
    {
        return hex(&value.replace(number.decimal.as_str(), "."));
    }
    hex(value)
}

/// As a column holds it, without the spaces that fill it.
fn bare(hex: &str) -> String {
    let mut pairs: Vec<&str> = (0..hex.len() / 2).map(|i| &hex[2 * i..2 * i + 2]).collect();
    while pairs.last() == Some(&"20") {
        pairs.pop();
    }
    pairs.into_iter().skip_while(|p| *p == "20").collect()
}

pub struct Saved<'a> {
    pub job: &'a Job,
    pub map: &'a FormMap,
    pub manifest: &'a ProgramManifest,
    pub parent_rev: u32,
    pub before: &'a Files,
    pub after: &'a Files,
    pub seen: &'a ScreenEvidence,
    /// The number that the machine picked.
    pub picked: Option<&'a str>,
    pub ms: u32,
}

/// The receipt of one new record. An error says that the files do not show what was typed.
pub fn add(s: &Saved) -> Result<ReceiptDraft, Stopped> {
    let wrong = |why: &str| Stopped::Entry(why.into());
    let (Job::Add { id, .. }, Some(asked)) = (s.job, s.job.values()) else { return Err(Stopped::NeedsPerson("no new record".into())) };
    let (old, new) = (table_of(s.before, s.manifest, s.map)?, table_of(s.after, s.manifest, s.map)?);
    let fresh: Vec<&Row> = new.live().filter(|r| !old.live().any(|o| o.number == r.number)).collect();
    let [row] = fresh[..] else { return Err(wrong("the file does not have one more record")) };

    let shown = |key: &str| s.seen.boxes.iter().find(|b| b.key == key).map(|b| b.shown.clone());
    let key_box = s.map.boxes.iter().find(|b| b.column == s.map.key_column).and_then(|b| shown(&b.key));
    let screen_row_key = key_box.or_else(|| s.picked.map(String::from)).ok_or_else(|| wrong("the screen does not show the key"))?;
    let (mut readback, mut found) = (Vals::new(), Vals::new());
    let (mut asked_bytes, mut found_bytes) = (Vals::new(), Vals::new());
    for (key, value) in asked {
        let rule = s.map.boxes.iter().find(|b| b.key == *key).ok_or_else(|| Stopped::NeedsPerson("a field without a box".into()))?;
        let column =
            new.columns.iter().find(|c| c.name == rule.column).ok_or_else(|| Stopped::NeedsPerson("a box without a column".into()))?;
        let (Some(words), Some(bytes)) = (row.values.get(&rule.column), row.bytes.get(&rule.column)) else {
            return Err(wrong("a column is missing"));
        };
        let bytes = bare(bytes);
        let masked = rule.mask.as_deref().and_then(|m| stored(rule, column, s.map, in_mask(m, value).trim_end()));
        let plain = stored(rule, column, s.map, value).ok_or_else(|| wrong("a value that the file cannot hold"))?;
        // Some programs keep the marks of the pattern in the file, and some do not.
        let want = masked.filter(|m| *m == bytes).unwrap_or(plain);
        if want != bytes {
            return Err(wrong("the file holds another value than the one that was typed"));
        }
        readback.insert(key.clone(), shown(key).unwrap_or_default());
        found.insert(key.clone(), check::display(rule, words).map_err(|_| wrong("a value in the file cannot be read"))?);
        asked_bytes.insert(key.clone(), want);
        found_bytes.insert(key.clone(), bytes);
    }
    let changed = |(name, bytes): (&String, &Vec<u8>)| (*name != s.map.file && s.before.get(name) != Some(bytes)).then(|| name.clone());
    Ok(ReceiptDraft {
        job_id: id.clone(),
        place: Place::Cloud,
        parent_rev: s.parent_rev,
        sha: check::book_sha(s.after),
        ms: s.ms,
        other_files_changed: s.after.iter().filter_map(changed).collect(),
        proof: Proof::Add {
            typed: Typed {
                file: s.map.file.clone(),
                changed_row_key: row.key.clone(),
                file_row_key: row.key.clone(),
                screen_row_key,
                asked: asked.clone(),
                screen_readback: readback,
                found,
                asked_bytes,
                found_bytes,
                not_seen_on_screen: Vec::new(),
                reopened_same: true,
                rows_before: old.live().count() as u32,
                rows_after: new.live().count() as u32,
            },
            old_rows_same: true,
        },
    })
}

fn in_mask(mask: &str, value: &str) -> String {
    let mut left = value.chars();
    mask.chars().map(|m| if matches!(m, '9' | 'A' | 'X') { left.next().unwrap_or(' ') } else { m }).collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use contract::BoxSeen;
    use serde_json::{Value, json};

    pub fn sccv(name: &str) -> String {
        std::fs::read_to_string(format!("{}/../../programs/sccv/{name}", env!("CARGO_MANIFEST_DIR"))).unwrap()
    }
    pub struct Real {
        pub manifest: ProgramManifest,
        pub map: FormMap,
        pub before: Files,
        pub after: Files,
        pub save: Value,
        pub job: Job,
        pub seen: ScreenEvidence,
    }
    /// One customer that was really typed (crates/check/tests/saves/sccv.json).
    pub fn real() -> Real {
        let root = format!("{}/../..", env!("CARGO_MANIFEST_DIR"));
        let manifest: ProgramManifest = serde_json::from_str(&sccv("manifest.json")).unwrap();
        let map: FormMap = serde_json::from_str(&sccv("map.json")).unwrap();
        let save: Value =
            serde_json::from_str(&std::fs::read_to_string(format!("{root}/crates/check/tests/saves/sccv.json")).unwrap()).unwrap();
        let book = |n: &String| (n.clone(), std::fs::read(format!("{root}/programs/sccv/book/{n}")).unwrap());
        let before: Files = manifest.book_files.iter().map(book).collect();
        let mut after = before.clone();
        for (name, changes) in save["changes"].as_object().unwrap() {
            let file = after.get_mut(name).unwrap();
            for change in changes.as_array().unwrap() {
                let (at, hex) = (change[0].as_u64().unwrap() as usize, change[1].as_str().unwrap());
                let bytes: Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect();
                file.resize(file.len().max(at + bytes.len()), 0);
                file[at..at + bytes.len()].copy_from_slice(&bytes);
            }
        }
        let mut values = save["run"]["values"].clone();
        values.as_object_mut().unwrap().remove("code");
        let job = serde_json::from_value(json!({
            "kind": "add", "id": "00000000-0000-4000-8000-000000000001", "deviceId": "00000000-0000-4000-8000-000000000002",
            "shopId": "00000000-0000-4000-8000-000000000003", "place": "cloud", "placeVersion": 1, "formId": map.form_id, "formVersion": map.version, "values": values,
        }));
        let boxes = save["run"]["again"].as_object().unwrap().iter();
        let boxes = boxes
            .map(|(k, v)| BoxSeen { key: k.clone(), shown: v.as_str().unwrap().into(), bytes: String::new(), hidden: false })
            .collect();
        Real { manifest, map, before, after, save, job: job.unwrap(), seen: ScreenEvidence { title: String::new(), boxes, raw: vec![] } }
    }
    fn told(r: &Real) -> Result<ReceiptDraft, Stopped> {
        add(&Saved {
            job: &r.job,
            map: &r.map,
            manifest: &r.manifest,
            parent_rev: 0,
            before: &r.before,
            after: &r.after,
            seen: &r.seen,
            picked: Some("23"),
            ms: 9616,
        })
    }

    /// The real checker takes the draft of a real save, and gives it back as it was.
    #[test]
    fn the_checker_agrees_with_the_draft_of_a_real_save() {
        let r = real();
        let draft = told(&r).unwrap();
        assert_eq!(draft.sha, r.save["sha"].as_str().unwrap());
        let input = check::Input {
            job: r.job.clone(),
            map: r.map.clone(),
            fields: vec![],
            files: vec![],
            parent_rev: 0,
            parent_sha: check::book_sha(&r.before),
            row_version: None,
            target_rev: None,
            undoes: None,
            machine_days: Some(check::MachineDays { start: "20261231".into(), end: "20261231".into() }),
            draft: draft.clone(),
        };
        let answer = check::check(&input, &source(&r.before, &r.manifest, &r.map), &source(&r.after, &r.manifest, &r.map), None).unwrap();
        assert_eq!(answer.receipt, draft, "publish takes the one of the checker, so the two must be the same");
    }

    #[test]
    fn the_next_number_is_one_more_than_the_highest() {
        let mut r = real();
        let next = |r: &Real, files: &Files| next_number(files, &r.manifest, &r.map, &r.job).unwrap();
        assert_eq!(next(&r, &r.before), Some("23".into()));
        assert_eq!(next(&r, &r.after), Some("24".into()));
        // The last record of the clean book is marked as deleted. Its number is not given out again.
        let (rows, width) = (&r.before["CVBCLIEN.DBF"], |at: usize| {
            usize::from(u16::from_le_bytes([r.before["CVBCLIEN.DBF"][at], r.before["CVBCLIEN.DBF"][at + 1]]))
        });
        let last = width(8) + 21 * width(10);
        assert_eq!(rows[last], b' ');
        let mut files = r.before.clone();
        files.get_mut("CVBCLIEN.DBF").unwrap()[last] = b'*';
        assert_eq!(next(&r, &files), Some("23".into()));
        let Job::Add { values, .. } = &mut r.job else { unreachable!() };
        values.insert("code".into(), "70".into());
        assert_eq!(next(&r, &r.before), None, "somebody asked for one");
    }

    #[test]
    fn a_file_that_does_not_hold_the_entry_gives_no_draft() {
        let mut r = real();
        r.after = r.before.clone();
        assert!(matches!(told(&r), Err(Stopped::Entry(_))), "no new record");
        let mut r = real();
        let Job::Add { values, .. } = &mut r.job else { unreachable!() };
        values.insert("city".into(), "SANTOS".into());
        assert!(matches!(told(&r), Err(Stopped::Entry(_))), "another city");
    }
}
