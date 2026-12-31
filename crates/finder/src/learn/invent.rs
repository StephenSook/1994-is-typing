//! Believable invented values. Names are marked Sample, years are 1900 to 1999, race times are short. Never a real person.

use super::words::words;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Text,
    /// Digits in a pattern, or a plain row of digits.
    Digits,
    /// A number with this many decimal places.
    Number,
    Date,
    Time,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Want {
    pub label: String,
    pub kind: Kind,
    /// How many letters fit, without the printed marks.
    pub slots: usize,
    #[serde(default)]
    pub places: usize,
    /// "dmy" or "mdy" or "ymd".
    #[serde(default)]
    pub order: String,
    #[serde(default)]
    pub year_digits: usize,
    /// The mark between the parts of a date.
    #[serde(default)]
    pub mark: String,
    #[serde(default)]
    pub choices: Vec<String>,
}

const TREES: &[&str] =
    &["Maple", "Olive", "Cedar", "Acacia", "Willow", "Juniper", "Laurel", "Myrtle", "Hazel", "Linden", "Alder", "Poplar", "Rowan"];
/// Two letters for a state or a province. Real ones, because programs check them.
const STATES: &[&str] = &["SP", "RJ", "MG", "BA", "PR", "SC", "RS", "GO", "PE", "CE"];

fn says(label: &str, stems: &[&str]) -> bool {
    words(label).any(|w| stems.iter().any(|s| w.starts_with(s)))
}

/// A number that looks picked at random and is always the same for the same seed and label.
fn dice(label: &str, seed: u32, salt: u32) -> u64 {
    let mut h = 0xcbf2_9ce4_8422_2325u64 ^ (u64::from(seed) << 32 | u64::from(salt));
    for b in label.bytes() {
        h = (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3);
    }
    h ^= h >> 29;
    h = h.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    h ^ (h >> 32)
}

fn digits(label: &str, seed: u32, n: usize) -> String {
    (0..n)
        .map(|i| {
            let d = dice(label, seed, i as u32) % if i == 0 { 9 } else { 10 };
            char::from(b'0' + d as u8 + u8::from(i == 0))
        })
        .collect()
}

/// Brazil's tax number: nine digits and two that are worked out from them. A public rule, used by many programs.
pub fn with_check_digits(nine: &str) -> String {
    let mut d: Vec<u32> = nine.bytes().map(|b| u32::from(b - b'0')).collect();
    for _ in 0..2 {
        let n = d.len() as u32 + 1;
        let sum: u32 = d.iter().enumerate().map(|(i, x)| x * (n - i as u32)).sum();
        d.push((sum * 10 % 11) % 10);
    }
    d.iter().map(|x| char::from(b'0' + *x as u8)).collect()
}

/// `way` 0 is the first idea. A higher one is another idea for a box that refused the ones before.
pub fn value(w: &Want, seed: u32, way: u32) -> Option<String> {
    if !w.choices.is_empty() {
        return (way == 0).then(|| w.choices[seed as usize % w.choices.len()].clone());
    }
    let n = w.slots;
    let l = w.label.as_str();
    let got = match (w.kind, way) {
        (Kind::Date, 0 | 1) => {
            let (d, m, y) = (13 + dice(l, seed, 1) % 15, 1 + dice(l, seed, 2) % 12, 1950 + (dice(l, seed, 3) % 45));
            let y = if w.year_digits == 4 { y.to_string() } else { format!("{:02}", y % 100) };
            let first_day = (w.order != "mdy") ^ (way == 1);
            let (d, m) = (format!("{d:02}"), format!("{m:02}"));
            let parts = match (w.order.as_str(), first_day) {
                ("ymd", _) => [y, m, d],
                (_, true) => [d, m, y],
                (_, false) => [m, d, y],
            };
            parts.join(&w.mark)
        }
        // Minutes, seconds, hundredths: half a minute and a bit. With four digits: an hour and minutes of a morning.
        (Kind::Time, 0) if n == 6 => format!("00{:02}{}", 30 + dice(l, seed, 1) % 29, digits(l, seed, 2)),
        (Kind::Time, 0) if n == 4 => format!("0{}{:02}", 8 + dice(l, seed, 1) % 2, 10 + dice(l, seed, 2) % 49),
        (Kind::Number, 0) => {
            let whole = n.saturating_sub(w.places + usize::from(w.places > 0)).clamp(1, 2);
            let mut s = digits(l, seed, whole);
            if w.places > 0 {
                s = format!("{s}.{}", digits(&format!("{l} cents"), seed, w.places));
            }
            s
        }
        (Kind::Digits, 0) if n == 4 && says(l, &["ano", "anno", "year", "jahr", "annee"]) => (1950 + dice(l, seed, 1) % 45).to_string(),
        (Kind::Digits, 0) if n >= 7 && says(l, &["tel", "fon", "phone", "fax", "cel"]) => {
            format!("{}555{:04}", digits(l, 1, n - 7), 100 + dice(l, seed, 1) % 99)
        }
        (Kind::Digits, 0) if n == 11 => with_check_digits(&digits(l, seed, 9)),
        (Kind::Digits, 0) => digits(l, seed, n.min(14)),
        (Kind::Digits | Kind::Number, 1) => digits(l, seed, n.div_ceil(2)),
        (Kind::Digits | Kind::Number, 2) => digits(l, seed, 1),
        (Kind::Text, 0) => text(l, seed, n),
        (Kind::Text, 1) => digits(l, seed, n.min(6)),
        (Kind::Text, 2) if n >= 11 => with_check_digits(&digits(l, seed, 9)),
        (Kind::Text, 3) if n > 2 => STATES[seed as usize % STATES.len()].into(),
        _ => return None,
    };
    (got.chars().count() <= n.max(if w.kind == Kind::Date { 10 } else { 0 })).then_some(got)
}

fn text(l: &str, seed: u32, n: usize) -> String {
    let tree = TREES[seed as usize % TREES.len()];
    let number = 10 + dice(l, seed, 7) % 89;
    let long = if n == 2 && says(l, &["u", "uf", "est", "state", "stato", "prov"]) {
        STATES[seed as usize % STATES.len()].into()
    } else if says(l, &["addr", "ender", "indir", "direc", "adres", "strasse", "rua", "via"]) {
        format!("{number} Sample Road {tree}")
    } else if says(l, &["city", "cidad", "citt", "ciud", "ville", "stadt", "place", "bairr", "distr", "local"]) {
        format!("{tree} Sampleton")
    } else if says(l, &["tel", "fon", "phone", "fax", "cel"]) && n >= 8 {
        format!("555-0{}", 100 + dice(l, seed, 1) % 99)
    } else if n < 8 {
        format!("{tree}{number}")
    } else {
        format!("Sample {tree} {number}")
    };
    // A cut must not end in a space: the file cannot keep one.
    long.chars().take(n).collect::<String>().trim_end().to_owned()
}

/// A value that the box or the checker must refuse, and what is wrong with it.
pub fn bad(w: &Want) -> Option<(String, &'static str)> {
    match w.kind {
        Kind::Date if w.order == "mdy" => Some((["02", "31", "85"].join(&w.mark), "the 31st of February")),
        Kind::Date if w.order == "dmy" && w.year_digits == 2 => Some((["31", "02", "85"].join(&w.mark), "the 31st of February")),
        Kind::Digits | Kind::Number | Kind::Time => {
            Some(("ABCDEFGHIJKLMNOP".chars().take(w.slots.max(1)).collect(), "letters in a box for digits"))
        }
        _ if !w.choices.is_empty() => {
            ('A'..='Z').find(|c| !w.choices.iter().any(|x| x.starts_with(*c))).map(|c| (c.to_string(), "an answer that is not in the list"))
        }
        _ => None,
    }
}
