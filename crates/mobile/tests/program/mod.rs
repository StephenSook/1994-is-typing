//! A stand-in for S.C.C.V. on a real old computer. Its three screens were recorded from the real program, and it goes from
//! one to the next as its own source says (programs/sccv/source/CVMTCLI.PRG). It is no proof for the real program.
#![allow(clippy::unwrap_used, dead_code)]
use contract::{FormMap, Key, NamedKey, OldPcJob, Rows, Vals};
use oldscreen::driver::Walk;
use screen::Screen;
use std::path::PathBuf;
use text::Table;

pub fn file(path: &str) -> String {
    std::fs::read_to_string(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..").join(path)).unwrap()
}

pub fn map() -> FormMap {
    contract::read(&file("programs/sccv/map.json")).unwrap()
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

/// Whole recorded pages, letters and colours, by the milliseconds of the recording.
pub(super) fn recorded(at: u64) -> (Vec<u8>, Vec<u8>) {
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
}

pub struct Program {
    map: FormMap,
    menu: (Vec<u8>, Vec<u8>),
    first: (Vec<u8>, Vec<u8>),
    form: (Vec<u8>, Vec<u8>),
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
            menu: recorded(0),
            first: recorded(1_000),
            form: recorded(2_200),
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
                self.at = At::GoOn;
            }
            (At::GoOn, 'N') => self.at = At::Menu,
            (At::GoOn, 'S') => self.at = At::Code,
            _ => {}
        }
    }

    /// Letters and colours of the present screen.
    pub fn page(&self) -> (Vec<u8>, Vec<u8>) {
        let (mut cells, colours) = match self.at {
            At::Menu => return self.menu.clone(),
            At::Code | At::IsNew => self.first.clone(),
            _ => self.form.clone(),
        };
        let mut put = |row: usize, col: usize, text: &str| {
            for (i, c) in text.chars().enumerate() {
                cells[row * 80 + col + i] = table().byte(c).unwrap();
            }
        };
        for (i, (b, value)) in self.map.boxes.iter().zip(&self.boxes).enumerate() {
            if value.is_empty() && i > 0 {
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
        // The program clears its line before each question.
        let says = match self.at {
            At::IsNew if self.fault == Fault::AsksSomethingNew => " Apagar tudo (S/N)?",
            At::IsNew => " Codigo novo! Deseja cadastrar (S/N)?",
            At::IsRight => " Os dados estao corretos  (S/N)?",
            At::GoOn => " Deseja continuar (S/N)?",
            At::Known => "Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui",
            _ => return (cells, colours),
        };
        put(23, 13, &format!("{says:<66}"));
        (cells, colours)
    }

    /// The same page as the camera reader gives it: no cursor, and an empty cell is a space.
    pub fn screen(&self) -> Screen {
        let (cells, colours) = self.page();
        let pairs: Vec<u8> = cells.into_iter().zip(colours).flat_map(|(b, a)| if b == 0 { [32, a] } else { [b, a] }).collect();
        Screen::from_vram(&pairs, Rows::R25, &table()).unwrap()
    }
}
