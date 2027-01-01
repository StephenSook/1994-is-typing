//! The rule that makes a key out of a row, in the words of the program: `str(catnr)+UPPER(name)`.
use crate::values;
use contract::{Column, Row, Table};

/// One byte of a key.
#[derive(Clone, Copy, Debug)]
pub enum Byte {
    Is(u8),
    /// The program turns this letter into a capital or takes its accent off, in a way that the rule does not say.
    From(u8),
}

enum Form {
    /// The column alone. In a Clipper index a number then has zeros in front.
    Plain,
    /// A number in FoxPro: eight bytes, made so that the order of the bytes is the order of the numbers.
    Double,
    /// `STR()`, with the width of the result.
    Str(usize),
    Upper,
    /// A function of the program itself, like `EAC()`. We know only what the keys show that it made before.
    Own,
}

struct Part<'a> {
    alias: Option<String>,
    column: &'a Column,
    form: Form,
}

pub struct Key<'a> {
    parts: Vec<Part<'a>>,
}

impl<'a> Key<'a> {
    /// None for a rule with anything in it that we do not know.
    pub fn parse(expression: &str, len: usize, foxpro: bool, table: &'a Table) -> Option<Self> {
        let parts = expression.split('+').map(|term| Part::parse(term, foxpro, table)).collect::<Option<Vec<_>>>()?;
        // Only texts can be joined. A number or a date can stand alone.
        let joins = parts.len() == 1 || parts.iter().all(|p| p.column.kind == "C" || matches!(p.form, Form::Str(_)));
        (joins && parts.iter().map(Part::width).sum::<usize>() == len).then_some(Self { parts })
    }

    pub fn names(&self, column: &str) -> bool {
        self.parts.iter().any(|p| p.column.name == column)
    }

    /// This part is made by a function that we know only by what it did.
    pub fn is_own(&self, part: usize) -> bool {
        self.parts.get(part).is_some_and(|p| matches!(p.form, Form::Own))
    }

    /// The short names of tables that the rule uses.
    pub fn aliases(&self) -> impl Iterator<Item = &String> {
        self.parts.iter().filter_map(|p| p.alias.as_ref())
    }

    /// The pieces of this key, one for each part of the rule.
    pub fn pieces<'k>(&self, mut key: &'k [u8]) -> Vec<&'k [u8]> {
        let mut pieces = Vec::new();
        for part in &self.parts {
            let (piece, rest) = key.split_at(part.width().min(key.len()));
            pieces.push(piece);
            key = rest;
        }
        pieces
    }

    /// For each part: the bytes in the row, and what the key has to hold. None when only an older key can tell.
    pub fn of(&self, row: &Row) -> Vec<(Vec<u8>, Option<Vec<Byte>>)> {
        self.parts.iter().map(|p| p.of(row)).collect()
    }
}

impl<'a> Part<'a> {
    fn parse(term: &str, foxpro: bool, table: &'a Table) -> Option<Self> {
        let term = term.trim().to_ascii_uppercase();
        let call = term.strip_suffix(')').and_then(|t| t.split_once('(')).map(|(name, inside)| (name.trim(), inside));
        let Some((function, inside)) = call else {
            let (alias, column) = find(&term, table)?;
            let form = match (column.kind.as_str(), foxpro) {
                ("C", _) | ("N" | "F" | "D", false) => Form::Plain,
                ("N" | "F", true) if column.places == 0 => Form::Double,
                _ => return None,
            };
            return Some(Self { alias, column, form });
        };
        let mut words = inside.split(',').map(str::trim);
        let (alias, column) = find(words.next()?, table)?;
        let numbers = words.map(|w| w.parse::<usize>().ok()).collect::<Option<Vec<_>>>()?;
        let form = match (function, column.kind.as_str()) {
            ("STR", "N" | "F") => {
                let (width, places) = match numbers[..] {
                    [] => (column.len as usize, usize::from(column.places)),
                    [width] => (width, 0),
                    [width, places] => (width, places),
                    _ => return None,
                };
                if places != usize::from(column.places) || width > 256 {
                    return None;
                }
                Form::Str(width)
            }
            (name, "C") if numbers.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') => {
                if name == "UPPER" {
                    Form::Upper
                } else {
                    Form::Own
                }
            }
            _ => return None,
        };
        Some(Self { alias, column, form })
    }

    fn width(&self) -> usize {
        match self.form {
            Form::Str(width) => width,
            Form::Double => 8,
            _ => self.column.len as usize,
        }
    }

    fn of(&self, row: &Row) -> (Vec<u8>, Option<Vec<Byte>>) {
        let hex = row.bytes.get(&self.column.name).map_or("", String::as_str);
        let stored: Vec<u8> = (0..hex.len() / 2).filter_map(|i| u8::from_str_radix(hex.get(2 * i..2 * i + 2)?, 16).ok()).collect();
        let all = |f: &dyn Fn(u8) -> Byte| Some(stored.iter().map(|b| f(*b)).collect());
        let sure = |b: Vec<u8>| Some(b.into_iter().map(Byte::Is).collect());
        let digits = stored.trim_ascii();
        let number = std::str::from_utf8(digits).ok().filter(|s| values::plain_number(s, self.column.places));
        let right = |width: usize, fill: u8| {
            let front = width.checked_sub(digits.len())?;
            sure(std::iter::repeat_n(fill, front).chain(digits.iter().copied()).collect())
        };
        let made = match self.form {
            Form::Upper => all(&|b| if b.is_ascii() { Byte::Is(b.to_ascii_uppercase()) } else { Byte::From(b) }),
            Form::Own => all(&Byte::From),
            Form::Plain if matches!(self.column.kind.as_str(), "C" | "D") => all(&Byte::Is),
            Form::Str(width) => number.and_then(|_| right(width, b' ')),
            // Clipper writes a number below zero in a way of its own.
            Form::Plain => number.filter(|s| !s.starts_with('-')).and_then(|_| right(stored.len(), b'0')),
            // The value counts here and not how it is written, and a book from outside can hold ` +122`.
            Form::Double => std::str::from_utf8(digits).ok().and_then(whole).and_then(|n| sure(double(n))),
        };
        (stored, made)
    }
}

fn whole(s: &str) -> Option<f64> {
    let digits = s.strip_prefix(['-', '+']).unwrap_or(s);
    (!digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse().ok()).flatten()
}

/// The first bit is turned over, and below zero all the others too.
fn double(n: f64) -> Vec<u8> {
    let bits = (n + 0.0).to_bits();
    (if n < 0.0 { !bits } else { bits ^ 1 << 63 }).to_be_bytes().to_vec()
}

/// `BAN->NCONTA` or `NCONTA`: the short name of a table, if there is one, and a column of ours.
fn find<'a>(name: &str, table: &'a Table) -> Option<(Option<String>, &'a Column)> {
    let (alias, name) = name.split_once("->").map_or((None, name), |(alias, name)| (Some(alias.trim().to_owned()), name));
    let column = table.columns.iter().find(|c| c.name.eq_ignore_ascii_case(name.trim()))?;
    Some((alias, column))
}
