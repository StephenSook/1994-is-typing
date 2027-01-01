//! A stand-in for S.C.C.V. on a real old computer. Its screens were recorded from the real program, and it goes from
//! one to the next as its own source says (programs/sccv/source/CVMTCLI.PRG). It is no proof for the real program.
#![allow(clippy::unwrap_used, dead_code)]
use contract::{FormMap, Key, NamedKey, OldPcJob, Rows, Vals};
use oldscreen::driver::{Moment, Picture, Walk};
use screen::Screen;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{LazyLock, Mutex};
use text::Table;

pub fn file(path: &str) -> String {
    std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..").join(path)).unwrap()
}

pub fn map() -> FormMap {
    static MAP: LazyLock<FormMap> = LazyLock::new(|| contract::read(&file("programs/sccv/map.json")).unwrap());
    MAP.clone()
}

pub const VALUES: [(&str, &str); 11] = [
    ("code", "23"),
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

pub fn values() -> Vals {
    VALUES.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect()
}

pub fn job_json(place: &str, values: &Vals) -> String {
    serde_json::json!({
        "id": "0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02", "deviceId": "2e8c3fa0-5179-4ebd-8c83-4d9f70613c24",
        "shopId": "5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01", "placeVersion": 1, "place": place, "kind": "add",
        "formId": "customer", "formVersion": 1, "values": values,
    })
    .to_string()
}

pub fn job(values: &Vals) -> OldPcJob {
    serde_json::from_str(&job_json("old_pc", values)).unwrap()
}

/// As recorded: a full box moves on, and after the birthday the cursor stands in the program's own date.
pub fn walk() -> Walk {
    Walk { full_box_moves_on: true, pass_after: vec!["birthday".into()] }
}

pub fn table() -> Table {
    Table::by_name("cp860").unwrap()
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

/// Letters and colours.
type Cells = (Vec<u8>, Vec<u8>);

/// When the recorded screen changed.
pub fn times() -> Vec<u64> {
    let flow: serde_json::Value = serde_json::from_str(&file("packages/contract/recorded/flows/sccv-add-customer.json")).unwrap();
    let events = flow["ms"].as_array().unwrap().iter().zip(flow["value"].as_array().unwrap());
    events.filter(|(_, e)| e["t"] == "screen").map(|(ms, _)| ms.as_u64().unwrap()).collect()
}

/// Whole recorded pages, letters and colours, by the milliseconds of the recording.
pub(super) fn recorded(at: u64) -> Cells {
    // The recording is read once. The random test makes thousands of computers.
    static PAGES: Mutex<BTreeMap<u64, Cells>> = Mutex::new(BTreeMap::new());
    PAGES.lock().unwrap().entry(at).or_insert_with(|| replay(at)).clone()
}

fn replay(at: u64) -> Cells {
    let flow: serde_json::Value = serde_json::from_str(&file("packages/contract/recorded/flows/sccv-add-customer.json")).unwrap();
    let (mut cells, mut colours) = (vec![32; 2000], vec![7; 2000]);
    for (ms, event) in flow["ms"].as_array().unwrap().iter().zip(flow["value"].as_array().unwrap()) {
        if ms.as_u64().unwrap() > at || event["t"] != "screen" {
            continue;
        }
        if event["full"].as_bool().unwrap() {
            (cells, colours) = (base64(event["cells"].as_str().unwrap()), base64(event["colours"].as_str().unwrap()));
        } else {
            for line in event["changed"].as_array().unwrap() {
                let row = line["row"].as_u64().unwrap() as usize * 80;
                cells[row..row + 80].copy_from_slice(&base64(line["cells"].as_str().unwrap()));
                colours[row..row + 80].copy_from_slice(&base64(line["colours"].as_str().unwrap()));
            }
        }
    }
    (cells, colours)
}

const MENU: u64 = 0;
const OPENED: u64 = 1_000;
const IS_NEW: u64 = 1_900;
const FILLING: u64 = 2_200;
const IS_RIGHT: u64 = 12_500;
const GO_ON: u64 = 13_200;
const MENU_AGAIN: u64 = 13_500;
const SHOWN: u64 = 15_300;

/// The exact pictures of the whole way, from the recording of the real program.
pub fn pictures() -> Vec<Picture> {
    let all = [
        (Moment::Way(0), MENU),
        (Moment::Opened, OPENED),
        (Moment::Asks { answer: 0, after: "code".into() }, IS_NEW),
        (Moment::Filling, FILLING),
        (Moment::End(0), IS_RIGHT),
        (Moment::AfterSave { answer: 1 }, GO_ON),
        (Moment::Open(0), MENU_AGAIN),
        (Moment::Shown, SHOWN),
    ];
    let cut = |(at, ms)| {
        let (cells, colours) = recorded(ms);
        Picture { at, cells, colours }
    };
    all.into_iter().map(cut).collect()
}

/// The same set with other words on one of its pictures, or with one picture more.
pub fn pictures_with(at: Moment, from: &Screen) -> Vec<Picture> {
    let all = || (0..25).flat_map(|r| (0..80).map(move |c| (r, c)));
    let cells = all().map(|(r, c)| from.byte_at(r, c).unwrap()).collect();
    let mut out = pictures();
    out.retain(|p| p.at != at);
    out.push(Picture { at, cells, colours: all().map(|(r, c)| attribute(from, r, c)).collect() });
    out
}

pub fn attribute(screen: &Screen, row: u8, col: u8) -> u8 {
    let c = screen.colour_at(row, col).unwrap();
    c.foreground | (c.background_if_bright() << 4)
}

/// The screen with other words on it, in the colours that stand there.
pub fn with_words(screen: &Screen, row: u8, col: u8, words: &str) -> Screen {
    let mut pairs: Vec<u8> = (0..25)
        .flat_map(|r| (0..80).map(move |c| (r, c)))
        .flat_map(|(r, c)| [screen.byte_at(r, c).unwrap(), attribute(screen, r, c)])
        .collect();
    for (i, c) in words.chars().enumerate() {
        pairs[2 * (usize::from(row) * 80 + usize::from(col) + i)] = table().byte(c).unwrap();
    }
    Screen::from_vram(&pairs, Rows::R25, &table()).unwrap()
}

pub fn pictures_json() -> String {
    static ALL: LazyLock<String> = LazyLock::new(|| serde_json::to_string(&pictures()).unwrap());
    ALL.clone()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum At {
    Menu,
    Code,
    IsNew,
    Fill(usize),
    Date,
    IsRight,
    GoOn,
    Known,
}

/// What can go wrong at the old computer.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Fault {
    #[default]
    None,
    /// One letter gets lost on the way.
    LosesALetter,
    /// The save answers as always, but the row never comes into the book.
    ForgetsTheRow,
    /// The row comes back with another name.
    ChangesTheName,
    /// It takes no key at all.
    Hangs,
    /// The first box after the question gets no letters: they land one box later.
    CursorOneFurther,
    /// A question that no map knows.
    AsksSomethingNew,
    /// After the save it asks for a new record once more. A yes adds the same one again.
    AsksAgain,
    /// The same, after the last question was answered with no.
    AsksAfterNo,
    /// The opened record keeps only the last of its three commands.
    ErasesTheCommands,
    /// The opened record stands under another heading.
    OtherHeading,
}

pub struct Program {
    map: FormMap,
    /// The recorded page of each moment, by its time in the recording.
    pages: Vec<(u64, Cells)>,
    pub at: At,
    boxes: Vec<String>,
    pub book: Vec<Vec<String>>,
    pub fault: Fault,
    pub keys: Vec<Key>,
}

impl Program {
    pub fn new() -> Self {
        let map = map();
        let n = map.boxes.len();
        Self {
            map,
            pages: [MENU, OPENED, IS_NEW, FILLING, IS_RIGHT, GO_ON, SHOWN].map(|ms| (ms, recorded(ms))).into(),
            at: At::Menu,
            boxes: vec![String::new(); n],
            book: Vec::new(),
            fault: Fault::None,
            keys: Vec::new(),
        }
    }

    pub fn press(&mut self, key: &Key) {
        self.keys.push(key.clone());
        if self.fault == Fault::Hangs {
            return;
        }
        match key {
            Key::Key(NamedKey::Enter) => self.enter(),
            Key::Text(text) => {
                let lost = (self.fault == Fault::LosesALetter && self.at == At::Fill(1)).then_some(2);
                for (_, c) in text.chars().enumerate().filter(|(i, _)| Some(*i) != lost) {
                    self.letter(c.to_ascii_uppercase());
                }
            }
            Key::Key(_) => {}
        }
    }

    fn slots(&self, i: usize) -> usize {
        let b = &self.map.boxes[i];
        b.mask.as_ref().map_or(usize::from(b.at.2), |m| m.chars().filter(|c| matches!(c, '9' | 'X' | 'A')).count())
    }

    fn enter(&mut self) {
        match self.at {
            At::Menu => {
                self.boxes.fill(String::new());
                self.at = At::Code;
            }
            At::Code => {
                if let Some(row) = self.book.iter().find(|r| r[0] == self.boxes[0]) {
                    self.boxes = row.clone();
                    self.at = At::Known;
                } else {
                    self.at = At::IsNew;
                }
            }
            At::Fill(i) => self.leave(i),
            At::Date => self.at = At::Fill(10),
            At::Known => {
                self.boxes.fill(String::new());
                self.at = At::Code;
            }
            _ => {}
        }
    }

    fn leave(&mut self, i: usize) {
        self.at = match i {
            9 => At::Date,
            10 => At::IsRight,
            _ => At::Fill(i + 1),
        };
    }

    fn letter(&mut self, c: char) {
        match (self.at, c) {
            (At::Code, '0'..='9') if self.boxes[0].len() < 5 => self.boxes[0].push(c),
            (At::IsNew, 'S') if matches!(self.fault, Fault::AsksAgain | Fault::AsksAfterNo) && !self.book.is_empty() => {
                self.book.push(self.book[0].clone());
                self.at = At::GoOn;
            }
            (At::IsNew, 'S') => self.at = At::Fill(if self.fault == Fault::CursorOneFurther { 2 } else { 1 }),
            (At::IsNew, 'N') => self.enter(),
            (At::Fill(i), c) => {
                // The birthday shows its strokes already. The typed ones only step over them.
                self.boxes[i].push(c);
                if self.boxes[i].chars().count() == self.slots(i) {
                    self.leave(i);
                }
            }
            (At::IsRight, 'S') => {
                let mut row = self.boxes.clone();
                if self.fault == Fault::ChangesTheName {
                    row[1] = "SAMPLE, MARIO MACIEIRA".into();
                }
                if self.fault != Fault::ForgetsTheRow {
                    self.book.push(row);
                }
                self.at = if self.fault == Fault::AsksAgain { At::IsNew } else { At::GoOn };
            }
            (At::GoOn, 'N') if self.fault == Fault::AsksAfterNo && self.book.len() == 1 => self.at = At::IsNew,
            (At::GoOn, 'N') => self.at = At::Menu,
            (At::GoOn, 'S') => self.at = At::Code,
            _ => {}
        }
    }

    /// Letters and colours of the present screen.
    pub fn page(&self) -> Cells {
        let page = |ms: u64| self.pages.iter().find(|p| p.0 == ms).unwrap().1.clone();
        let (mut cells, colours) = page(match self.at {
            At::Menu => return page(MENU),
            At::Code => OPENED,
            At::IsNew => IS_NEW,
            At::Fill(_) | At::Date => FILLING,
            At::IsRight => IS_RIGHT,
            At::GoOn => GO_ON,
            At::Known => SHOWN,
        });
        // The recording has its own values in the boxes. An empty box shows what the empty form shows.
        let empty = page(if matches!(self.at, At::Code | At::IsNew) { OPENED } else { FILLING }).0;
        for b in &self.map.boxes {
            let at = usize::from(b.at.0) * 80 + usize::from(b.at.1);
            cells[at..at + usize::from(b.at.2)].copy_from_slice(&empty[at..at + usize::from(b.at.2)]);
        }
        let mut put = |row: usize, col: usize, text: &str| {
            for (i, c) in text.chars().enumerate() {
                cells[row * 80 + col + i] = table().byte(c).unwrap();
            }
        };
        for (i, (b, value)) in self.map.boxes.iter().zip(&self.boxes).enumerate() {
            if value.is_empty() {
                continue;
            }
            let (row, col, len) = (usize::from(b.at.0), usize::from(b.at.1), usize::from(b.at.2));
            let text = match &b.mask {
                Some(mask) => {
                    let mut left = value.chars();
                    mask.chars().map(|m| if matches!(m, '9' | 'X' | 'A') { left.next().unwrap_or(' ') } else { m }).collect()
                }
                None if i == 0 && self.at != At::Code => format!("{value:>len$}"),
                None => format!("{value:<len$}"),
            };
            put(row, col, &text);
        }
        if self.at == At::IsNew && self.fault == Fault::AsksSomethingNew {
            put(23, 13, &format!("{:<66}", " Apagar tudo (S/N)?"));
        }
        if self.at == At::Known && self.fault == Fault::ErasesTheCommands {
            put(23, 12, &format!("{:<68}", "                                     <E>xclui"));
        }
        if self.at == At::Known && self.fault == Fault::OtherHeading {
            put(6, 25, "Exclusao      de    Clientes");
        }
        (cells, colours)
    }

    /// The same page as the camera reader gives it: no cursor, and an empty cell is a space.
    pub fn screen(&self) -> Screen {
        let (cells, colours) = self.page();
        let pairs: Vec<u8> = cells.into_iter().zip(colours).flat_map(|(b, a)| if b == 0 { [32, a] } else { [b, a] }).collect();
        Screen::from_vram(&pairs, Rows::R25, &table()).unwrap()
    }
}
