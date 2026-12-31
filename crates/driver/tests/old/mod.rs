//! Screens for the tests. `recorded` gives the real pages of one save in S.C.C.V. (packages/contract/recorded/flows).
//! `Page::put` changes such a page, and `Page::drawn` starts an empty one: a screen made with either is not a recording.
#![allow(clippy::unwrap_used, dead_code)]
use contract::{FormMap, Job, Key, NamedKey, Rows, Vals};
use driver::{Action, Driver};
use screen::Screen;
use std::path::PathBuf;
use std::sync::LazyLock;
use text::Table;

pub fn file(path: &str) -> String {
    std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..").join(path)).unwrap()
}

pub fn map(program: &str) -> FormMap {
    contract::read(&file(&format!("programs/{program}/map.json"))).unwrap()
}

/// The values of the recorded save, without the customer number, because a phone never sends it.
pub const SCCV: &[(&str, &str)] = &[
    ("name", "SAMPLE, MARIA MACIEIRA"),
    ("address", "RUA DO EXEMPLO, 7"),
    ("city", "CAMPINAS"),
    ("postcode", "13010000"),
    ("state", "SP"),
    ("phone", "00195550199"),
    ("rg", "1112223990"),
    ("cic", "11122233399099"),
    ("birthday", "05/06/62"),
    ("group", "N"),
];

pub fn vals(pairs: &[(&str, &str)]) -> Vals {
    pairs.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect()
}

/// The same values with some of them changed.
pub fn with(changed: &[(&str, &str)]) -> Vals {
    let mut all = vals(SCCV);
    all.extend(vals(changed));
    all
}

pub fn job_in(place: &str, map: &FormMap, values: &Vals) -> Job {
    serde_json::from_value(serde_json::json!({
        "id": "0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02", "deviceId": "2e8c3fa0-5179-4ebd-8c83-4d9f70613c24",
        "shopId": "5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "placeVersion": 1, "place": place, "kind": "add",
        "formId": map.form_id, "formVersion": map.version, "values": values,
    }))
    .unwrap()
}

pub fn job(map: &FormMap, values: &Vals) -> Job {
    job_in("cloud", map, values)
}

pub const ENTER: Key = Key::Key(NamedKey::Enter);

pub fn text(words: &str) -> Key {
    Key::Text(words.to_owned())
}

fn base64(text: &str) -> Vec<u8> {
    let (mut out, mut bits, mut n) = (Vec::new(), 0u32, 0);
    for b in text.bytes().take_while(|b| *b != b'=') {
        let digit = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".iter().position(|&v| v == b).unwrap();
        bits = (bits << 6) | digit as u32;
        n += 6;
        if n >= 8 {
            n -= 8;
            out.push((bits >> n) as u8);
        }
    }
    out
}

#[derive(Clone, PartialEq, Eq)]
pub struct Page {
    cells: Vec<u8>,
    colours: Vec<u8>,
    pub cursor: (u8, u8),
    table: &'static str,
}

/// Every page of the recording with the milliseconds at which it was seen.
static FLOW: LazyLock<Vec<(u64, Page)>> = LazyLock::new(|| {
    let flow: serde_json::Value = serde_json::from_str(&file("packages/contract/recorded/flows/sccv-add-customer.json")).unwrap();
    let mut page = Page::drawn("cp860");
    let mut all = Vec::new();
    for (ms, event) in flow["ms"].as_array().unwrap().iter().zip(flow["value"].as_array().unwrap()) {
        if event["t"] != "screen" {
            continue;
        }
        if event["full"].as_bool().unwrap() {
            (page.cells, page.colours) = (base64(event["cells"].as_str().unwrap()), base64(event["colours"].as_str().unwrap()));
        } else {
            for line in event["changed"].as_array().unwrap() {
                let at = line["row"].as_u64().unwrap() as usize * 80;
                page.cells[at..at + 80].copy_from_slice(&base64(line["cells"].as_str().unwrap()));
                page.colours[at..at + 80].copy_from_slice(&base64(line["colours"].as_str().unwrap()));
            }
        }
        page.cursor = serde_json::from_value(event["cursor"].clone()).unwrap();
        all.push((ms.as_u64().unwrap(), page.clone()));
    }
    all
});

/// The page that stood on the real screen at that moment of the recording.
pub fn recorded(at: u64) -> Page {
    FLOW.iter().rev().find(|(ms, _)| *ms <= at).unwrap().1.clone()
}

/// The moments at which the real screen changed, after one moment and up to another.
pub fn moments(after: u64, to: u64) -> Vec<u64> {
    FLOW.iter().map(|(ms, _)| *ms).filter(|ms| *ms > after && *ms <= to).collect()
}

impl Page {
    /// An empty screen to draw on. What stands on it is ours, not a recording.
    pub fn drawn(table: &'static str) -> Self {
        Self { cells: vec![32; 2000], colours: vec![7; 2000], cursor: (0, 0), table }
    }

    pub fn put(mut self, row: usize, col: usize, words: &str) -> Self {
        let table = Table::by_name(self.table).unwrap();
        for (i, c) in words.chars().enumerate() {
            self.cells[row * 80 + col + i] = table.byte(c).unwrap();
        }
        self
    }

    pub fn paint(mut self, row: usize, col: usize, len: usize, colour: u8) -> Self {
        self.colours[row * 80 + col..row * 80 + col + len].fill(colour);
        self
    }

    pub fn at(mut self, row: u8, col: u8) -> Self {
        self.cursor = (row, col);
        self
    }

    pub fn screen(&self) -> Screen {
        Screen::from_parts(&self.cells, &self.colours, Rows::R25, self.cursor, &Table::by_name(self.table).unwrap()).unwrap()
    }
}

/// How often the machine looks at the screen in these tests.
pub const LOOK: u64 = 20;

/// A driver, and a clock that goes on by itself.
pub struct Watch {
    pub driver: Driver,
    pub now: u64,
}

impl Watch {
    pub fn new(map: FormMap, job: Job, row_key: Option<&str>) -> Self {
        Self { driver: Driver::new(&map, &job, row_key).unwrap(), now: 1_000 }
    }

    /// The recorded save, up to the empty form with the cursor in the customer number.
    pub fn sccv() -> Self {
        Self::sccv_with(map("sccv"), &vals(SCCV))
    }

    pub fn sccv_with(map: FormMap, values: &Vals) -> Self {
        let job = job(&map, values);
        let mut w = Self::new(map, job, Some("23"));
        assert_eq!(w.until(&recorded(0)), Action::Key(ENTER));
        w
    }

    pub fn see(&mut self, page: &Page) -> Action {
        self.now += LOOK;
        self.driver.see(&page.screen(), self.now)
    }

    /// Shows one page until the driver says something else than Wait. A minute of silence is an error.
    pub fn until(&mut self, page: &Page) -> Action {
        for _ in 0..60_000 / LOOK {
            match self.see(page) {
                Action::Wait => {}
                other => return other,
            }
        }
        panic!("it waits for ever at {:?}", self.driver.phase());
    }

    /// Goes through the recorded pages and checks each answer.
    pub fn walk(&mut self, path: &[(u64, Action)]) {
        for (at, want) in path {
            assert_eq!(self.until(&recorded(*at)), *want, "at {at} ms of the recording");
        }
    }
}

fn say(words: &str) -> Action {
    Action::Key(text(words))
}

/// From the empty form to the save question, as recorded: the page, and the key that belongs to it.
pub fn to_the_save_question() -> Vec<(u64, Action)> {
    let enter = Action::Key(ENTER);
    vec![
        (699, say("23")),
        (1605, enter.clone()),
        (1831, say("S")),
        (2163, say("SAMPLE, MARIA MACIEIRA")),
        (3612, enter.clone()),
        (3832, say("RUA DO EXEMPLO, 7")),
        (4846, enter.clone()),
        (5063, say("CAMPINAS")),
        (5745, enter.clone()),
        (5965, say("13010000")),
        (6681, say("SP")),
        (7361, say("00195550199")),
        (8326, say("1112223990")),
        (9269, say("11122233399099")),
        (10380, say("05/06/62")),
        (11312, enter),
        (11961, say("N")),
    ]
}

/// From the save question to the point where the old program is opened again.
pub fn to_the_file_check() -> Vec<(u64, Action)> {
    vec![(12423, say("S")), (13080, Action::StartChecking), (13080, say("N")), (13416, Action::CheckFiles), (13416, Action::Reopen)]
}

/// A DRAWN empty form of a program that was never recorded: the title and the places of the real map, and our own labels.
pub fn drawn_empty(program: &str) -> Page {
    let map = map(program);
    let table = Table::by_name(&map.text.screen.table).unwrap().name();
    let mut page = Page::drawn(table).put(map.expect_title.row.into(), map.expect_title.col.into(), &map.expect_title.text);
    for (i, b) in map.boxes.iter().enumerate() {
        let (row, col) = (usize::from(b.at.0), usize::from(b.at.1));
        let taken = |b: &contract::BoxRule| {
            usize::from(b.at.0) == row && (usize::from(b.at.1)..usize::from(b.at.1 + b.at.2)).contains(&(col.max(2) - 2))
        };
        if col > 1 && !map.boxes.iter().any(taken) {
            page = page.put(row, col - 2, ":");
        }
        page = page.put(row, col, &in_box(&map, i, ""));
    }
    page
}

/// How the box looks with this value in it.
pub fn in_box(map: &FormMap, i: usize, value: &str) -> String {
    let mut left = value.chars();
    let mut put = |m: char| if matches!(m, '9' | 'A' | 'X') { left.next().unwrap_or(' ') } else { m };
    map.boxes[i].mask.as_ref().map_or_else(|| value.to_owned(), |mask| mask.chars().map(&mut put).collect())
}

/// A real map on its drawn form, filled up to the save question: the driver, and the form with every value in it.
/// The print of the map belongs to the real screen, so here it is taken from the drawn one.
pub fn drawn_form(program: &str, values: &Vals) -> (Watch, Page) {
    let mut map = map(program);
    let (row, col, _) = map.boxes[0].at;
    let mut page = drawn_empty(program).at(row, col);
    let holes: Vec<_> = map.boxes.iter().map(|b| b.at).chain(map.masked_cells.iter().copied()).collect();
    map.screen_print = text::raw_hex(&page.screen().print(&holes));
    let mut w = Watch::new(map.clone(), job(&map, values), None);
    let steps: Vec<_> = map.start_keys.iter().chain(&map.path_keys).cloned().collect();
    let mut menu = Page::drawn(page.table);
    for (i, s) in steps.iter().enumerate() {
        menu = s.wait_for.as_ref().map_or(menu.clone(), |cue| Page::drawn(page.table).put(3, 3, cue)).at(20, i as u8);
        assert_eq!(w.until(&menu), Action::Key(s.press.clone()), "key {i} of {program}");
    }
    for (i, b) in map.boxes.iter().enumerate() {
        let (row, col, _) = b.at;
        page = page.at(row, col);
        let value = &values[&b.key];
        if !value.is_empty() {
            assert_eq!(w.until(&page), Action::Key(text(value)), "box {}", b.key);
            page = page.put(row.into(), col.into(), &in_box(&map, i, value)).at(row, col + 1);
        }
        assert_eq!(w.until(&page), Action::Key(ENTER), "after box {}", b.key);
    }
    (w, page)
}

/// Values that fit each real form, from `programs/_tools/run_map.py`.
pub fn sample(program: &str) -> Vals {
    match program {
        "sccv" => vals(SCCV),
        "alankar" => vals(&[
            ("client", "MISC"),
            ("department", ""),
            ("name", "SAMPLE, MARIA MAPLE"),
            ("address", "7 Example Road"),
            ("address2", "Sample Nagar"),
            ("address3", ""),
            ("place", "ADYAR"),
            ("city", "CHENNAI"),
            ("pincode", "600020"),
            ("phone", "044-5550199"),
            ("fax", ""),
            ("about", "FRIEND"),
        ]),
        "camera3" => vals(&[
            ("name", "SAMPLE, MARIA MACIEIRA"),
            ("address", "RUA DO EXEMPLO, 7"),
            ("district", "CENTRO"),
            ("city", "CAMPINAS"),
            ("state", "SP"),
            ("postcode", "13010"),
            ("phone", "5550199"),
            ("cpf", "11122239963"),
            ("id", "1099"),
            ("birthday", "05/06/62"),
            ("person1", ""),
            ("person2", ""),
            ("person3", ""),
            ("person4", ""),
        ]),
        "dhpos" => vals(&[("stock", "900099"), ("description", "SAMPLE NOTE BOARD"), ("tax", "0"), ("price", "4.50"), ("sale", "3.95")]),
        "fluxo" => vals(&[
            ("number", "1001"),
            ("account", "SAMPLE POUPANÇA SÃO JOÃO"),
            ("agency", "101"),
            ("opening", "1234,56"),
            ("now", "987,65"),
            ("since", "05/06/2027"),
        ]),
        _ => Vals::new(),
    }
}
