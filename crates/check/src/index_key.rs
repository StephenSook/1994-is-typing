//! The rule that makes a key out of a row, in the words of the program: `str(catnr)+UPPER(name)`.
use crate::values;
use contract::{Column, Row, Table};

enum Form {
    /// The column alone. In a Clipper index a number then has zeros in front.
    Plain,
    /// A number in FoxPro: eight bytes, made so that the order of the bytes is the order of the numbers.
    Double,
    /// `STR()`, with the width of the result.
    Str(usize),
    Upper,
    /// `EAC()`, a function of Camera 3 itself.
    Eac,
}

struct Part<'a> {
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

    /// The key of a row. None when nobody has seen what the program makes of one of its bytes.
    pub fn of(&self, row: &Row) -> Option<Vec<u8>> {
        Some(self.parts.iter().map(|p| p.of(row)).collect::<Option<Vec<_>>>()?.concat())
    }
}

impl<'a> Part<'a> {
    fn parse(term: &str, foxpro: bool, table: &'a Table) -> Option<Self> {
        let term = term.trim().to_ascii_uppercase();
        let call = term.strip_suffix(')').and_then(|t| t.split_once('(')).map(|(name, inside)| (name.trim(), inside));
        let Some((function, inside)) = call else {
            let column = find(&term, table)?;
            let form = match (column.kind.as_str(), foxpro) {
                ("C", _) | ("N" | "F" | "D", false) => Form::Plain,
                ("N" | "F", true) if column.places == 0 => Form::Double,
                _ => return None,
            };
            return Some(Self { column, form });
        };
        let mut words = inside.split(',').map(str::trim);
        let column = find(words.next()?, table)?;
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
            ("UPPER", "C") if numbers.is_empty() => Form::Upper,
            ("EAC", "C") if numbers.is_empty() => Form::Eac,
            _ => return None,
        };
        Some(Self { column, form })
    }

    fn width(&self) -> usize {
        match self.form {
            Form::Str(width) => width,
            Form::Double => 8,
            _ => self.column.len as usize,
        }
    }

    fn of(&self, row: &Row) -> Option<Vec<u8>> {
        let hex = row.bytes.get(&self.column.name).map_or("", String::as_str);
        let stored = (0..hex.len() / 2).map(|i| u8::from_str_radix(hex.get(2 * i..2 * i + 2)?, 16).ok()).collect::<Option<Vec<u8>>>()?;
        let digits = stored.trim_ascii();
        let number = std::str::from_utf8(digits).ok().filter(|s| values::plain_number(s, self.column.places));
        let right = |width: usize, fill: u8| {
            let front = width.checked_sub(digits.len())?;
            Some(std::iter::repeat_n(fill, front).chain(digits.iter().copied()).collect())
        };
        match self.form {
            // A letter with an accent keeps it in some programs and loses it in others. No program of ours has shown us which.
            Form::Upper => stored.is_ascii().then(|| stored.to_ascii_uppercase()),
            Form::Eac => stored.iter().all(|b| SEEN_IN_EAC.contains(b)).then_some(stored),
            Form::Plain if matches!(self.column.kind.as_str(), "C" | "D") => Some(stored),
            Form::Str(width) => number.and_then(|_| right(width, b' ')),
            // Clipper writes a number below zero in a way of its own.
            Form::Plain => number.filter(|s| !s.starts_with('-')).and_then(|_| right(stored.len(), b'0')),
            // The value counts here and not how it is written, and a book from outside can hold ` +122`.
            Form::Double => std::str::from_utf8(digits).ok().and_then(whole).map(double),
        }
    }
}

/// The bytes that stand in a name and, unchanged, in its key in the real books of Camera 3. What `EAC()` makes of any other
/// letter, for example one with an accent, nobody has seen.
const SEEN_IN_EAC: &[u8] = b" ,ABCDEFGHIJKLMNOPQRSTUVWZ";

fn whole(s: &str) -> Option<f64> {
    let digits = s.strip_prefix(['-', '+']).unwrap_or(s);
    (!digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse().ok()).flatten()
}

/// The first bit is turned over, and below zero all the others too.
fn double(n: f64) -> Vec<u8> {
    let bits = (n + 0.0).to_bits();
    (if n < 0.0 { !bits } else { bits ^ 1 << 63 }).to_be_bytes().to_vec()
}

/// `BAN->NCONTA` or `NCONTA`: a column of this table, with or without a short name of the table.
fn find<'a>(name: &str, table: &'a Table) -> Option<&'a Column> {
    let name = name.split_once("->").map_or(name, |(_, name)| name);
    table.columns.iter().find(|c| c.name.eq_ignore_ascii_case(name.trim()))
}
