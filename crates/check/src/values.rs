use crate::{Reason, reason};
use contract::{BoxRule, Calendar, Column, DateOrder, DateRule, FormMap, LetterOrder, Letters, ReadBack, Row, SideKind, TextRule};

/// Year, month and day of a day that exists.
fn day(s: &str) -> Option<(u32, u32, u32)> {
    let part = |from: usize, to: usize| s.get(from..to)?.parse().ok();
    book::is_day(s).then_some(())?;
    Some((part(0, 4)?, part(4, 6)?, part(6, 8)?))
}

fn date(rule: &DateRule, s: &str) -> Option<String> {
    let (year, month, day) = day(s).filter(|_| rule.calendar == Calendar::Gregory)?;
    let y = match rule.year_digits {
        4 => &s[..4],
        2 => {
            let century = rule.century.as_ref()?;
            if century.evidence_id.is_empty() || !(0..100).contains(&(i64::from(year) - i64::from(century.from))) {
                return None;
            }
            &s[2..4]
        }
        _ => return None,
    };
    Some(match rule.order {
        DateOrder::Dmy => format!("{day:02}/{month:02}/{y}"),
        DateOrder::Mdy => format!("{month:02}/{day:02}/{y}"),
        DateOrder::Ymd => format!("{y}/{month:02}/{day:02}"),
    })
}

/// DBF dates store YYYYMMDD. Numeric readers return an exact decimal with a dot.
pub fn display(b: &BoxRule, s: &str) -> Result<String, Reason> {
    if s.is_empty() {
        return Ok(String::new());
    }
    if let Some(d) = &b.date {
        return date(d, s).ok_or_else(|| reason("rule", &b.key, "unknown date, calendar or century"));
    }
    if let Some(n) = &b.number {
        let digits = s.strip_prefix('-').unwrap_or(s);
        let (whole, part) = digits.split_once('.').unwrap_or((digits, ""));
        if whole.is_empty()
            || digits.contains('.') != (n.places > 0)
            || part.len() != usize::from(n.places)
            || !whole.bytes().chain(part.bytes()).all(|d| d.is_ascii_digit())
        {
            return Err(reason("rule", &b.key, "wrong number or decimal places"));
        }
        return Ok(s.replace('.', &n.decimal));
    }
    if let Some(mask) = &b.mask {
        return Ok(without_marks(mask, s));
    }
    Ok(s.to_owned())
}

/// Some programs keep the printed marks of a mask in the file: "(0019)555-0199". The approved value has none.
/// Take them out only when every mark stands in its own place, so a shifted value still differs.
fn without_marks(mask: &str, s: &str) -> String {
    let kept: Vec<char> = s.chars().chain(std::iter::repeat(' ')).take(mask.chars().count()).collect();
    let slot = |m: char| matches!(m, '9' | 'A' | 'X');
    if s.chars().count() > kept.len() || !mask.chars().zip(&kept).all(|(m, c)| slot(m) || m == *c) {
        return s.to_owned();
    }
    mask.chars().zip(kept).filter(|(m, _)| slot(*m)).map(|(_, c)| c).collect::<String>().trim_end().to_owned()
}

/// A program that types in capitals leaves a letter without a capital of its own as it is.
fn is_capital(c: char) -> bool {
    c.to_uppercase().eq([c]) || c.to_uppercase().count() > 1
}

/// A table of letters has a name and the hash of what stands in it. A map that means another version of it means other letters.
pub fn letters_known(rule: &TextRule) -> bool {
    [&rule.storage, &rule.screen, &rule.input].iter().all(|m| text::Table::by_name(&m.table).is_some_and(|t| t.sha_hex() == m.table_sha))
}

/// The draft already has screen fill and printed mask literals removed.
pub fn fits(b: &BoxRule, s: &str) -> bool {
    if s.is_empty() {
        return !b.required;
    }
    if (b.required && s.trim().is_empty())
        || (b.letters == Letters::Capitals && s.chars().any(|c| !is_capital(c)))
        || b.choices.as_ref().is_some_and(|choices| !choices.iter().any(|c| c == s))
        || s.chars().count() > usize::from(b.max_bytes.min(u16::from(b.at.2)))
    {
        return false;
    }
    let Some(mask) = &b.mask else { return b.read_back != ReadBack::Masked };
    mask.chars().count() <= usize::from(b.at.2) && shown_in_mask(b, s)
}

/// Every place of the mask holds a letter that may stand there. An empty box fits too, and so does every value without a mask.
fn in_mask(b: &BoxRule, s: &str) -> bool {
    let Some(mask) = b.mask.as_ref().filter(|_| !s.is_empty()) else { return true };
    let mut letters = s.chars();
    for m in mask.chars() {
        let ok = match m {
            '9' => letters.next().is_some_and(|c| c.is_ascii_digit()),
            'A' => letters.next().is_some_and(char::is_alphabetic),
            'X' => letters.next().is_some(),
            _ => true,
        };
        if !ok {
            return false;
        }
    }
    letters.next().is_none()
}

/// The one rule for a value in a box with a mask. A column of numbers keeps no zeros in front, so the postcode 01310-100 is
/// 1310100 there, and a phone sends it so. Such a number can be shorter than its mask. Every other value fills all of it.
pub fn shown_in_mask(b: &BoxRule, s: &str) -> bool {
    let places = b.mask.as_ref().map_or(usize::MAX, |mask| mask.chars().filter(|m| matches!(m, '9' | 'X')).count());
    in_mask(b, s) || b.number.is_some() && s.len() <= places && s.bytes().all(|c| c.is_ascii_digit())
}

pub fn read(b: &BoxRule, c: &Column, map: &FormMap, row: &Row, want: &str) -> Result<(String, String), Reason> {
    let text = &map.text;
    let bad = || reason("rule", &b.key, "the approved value or storage type breaks the box rule");
    let wrong = || reason("found", &b.key, "the file does not hold the approved value");
    if !fits(b, want)
        || !storage_matches(b, c)
        || [&text.input, &text.screen, &text.storage].iter().any(|m| m.shaped || m.order != LetterOrder::Logical)
        || text::encode_proven(want, text).is_err()
    {
        return Err(bad());
    }
    let raw = row.values.get(&c.name).ok_or_else(wrong)?;
    let hex = row.bytes.get(&c.name).ok_or_else(wrong)?;
    let found = display(b, raw)?;
    if found != want {
        return Err(wrong());
    }
    // A number that the program would write in another way was not written by it.
    // An empty box that may be empty leaves the column empty, and the bytes below say so.
    if b.number.is_some() && !(want.is_empty() && raw.is_empty()) && !plain_number(raw, c.places) {
        return Err(wrong());
    }
    // Compare actual bytes including all fill before removing it for a receipt.
    // Never discard arbitrary bytes after a NUL or accept a shifted number.
    let bytes = match stored(c, map, raw) {
        Some((_, whole)) if text::raw_hex(&whole) != *hex => return Err(wrong()),
        Some((data, _)) => text::raw_hex(&data),
        None if holds_letters(c) => return Err(wrong()),
        None => hex.clone(),
    };
    Ok((found, bytes))
}

/// No zero, plus sign or empty place in front, no minus zero, and every decimal place there.
pub fn plain_number(s: &str, places: u8) -> bool {
    let digits = s.strip_prefix('-').unwrap_or(s);
    let (whole, part) = digits.split_once('.').unwrap_or((digits, ""));
    !whole.is_empty()
        && whole.bytes().chain(part.bytes()).all(|b| b.is_ascii_digit())
        && (whole == "0" || !whole.starts_with('0'))
        && part.len() == usize::from(places)
        && digits.contains('.') == (places > 0)
        && (digits.len() == s.len() || digits.bytes().any(|b| matches!(b, b'1'..=b'9')))
}

/// A column of a new row that no box fills. It is empty, or it holds what the program puts there by itself:
/// a counter starts at zero, a mark starts at no, and a date is a day that exists.
/// The bytes decide, because a value that cannot be read must not pass for an empty one.
pub fn starts_clean(own: Option<SideKind>, c: &Column, row: &Row) -> bool {
    if c.kind == "M" {
        return row.values.get(&c.name).is_some_and(String::is_empty);
    }
    let Some(hex) = row.bytes.get(&c.name) else { return false };
    let all = |byte: &str| hex.as_bytes().chunks(2).all(|b| b == byte.as_bytes());
    // The map lists a number or a mark because the program fills it in. Then an empty one was not left by the program.
    let filled_in = own == Some(SideKind::Counter) && matches!(c.kind.as_str(), "N" | "F" | "L");
    // In a binary number a space is the number 32.
    if all("00") || (all("20") && holds_letters(c) && !filled_in) {
        return true;
    }
    let value = row.values.get(&c.name).map_or("", String::as_str);
    match own {
        Some(SideKind::Date) => c.kind == "D" && day(value).is_some(),
        Some(_) => {
            let zero = value.bytes().all(|b| matches!(b, b'0' | b'.')) && plain_number(value, c.places);
            (c.kind == "L" && value == "F") || (zero && hex.ends_with("30") && matches!(c.kind.as_str(), "N" | "F" | "digits"))
        }
        None => false,
    }
}

/// What the program may put into its own column of a row that somebody edits: a day that exists, or a number or mark.
pub fn may_become(own: SideKind, c: &Column, row: &Row) -> bool {
    let Some(value) = row.values.get(&c.name) else { return false };
    match own {
        SideKind::Date => c.kind == "D" && day(value).is_some(),
        SideKind::Counter => match c.kind.as_str() {
            // The program writes a number to the right.
            "N" | "F" => {
                plain_number(value, c.places)
                    && row.bytes.get(&c.name) == Some(&text::raw_hex(format!("{value:>0$}", c.len as usize).as_bytes()))
            }
            "L" => matches!(value.as_str(), "T" | "F"),
            _ => true,
        },
        _ => false,
    }
}

pub fn is_stock(file: &str, c: &Column) -> bool {
    file == "KEYSHOP.TBL" && c.name == "STOCK"
}

fn holds_letters(c: &Column) -> bool {
    matches!(c.kind.as_str(), "C" | "text" | "text-nul" | "text-len" | "D" | "N" | "F" | "L" | "M" | "digits")
}

/// The bytes of a value without the fill, and the whole column as the program writes it.
/// None for a binary number, and for a value that does not fit the column.
pub fn stored(c: &Column, map: &FormMap, raw: &str) -> Option<(Vec<u8>, Vec<u8>)> {
    if !holds_letters(c) {
        return None;
    }
    let data = if c.kind == "digits" {
        let digits = raw.replace('.', "");
        let significant = digits.trim_start_matches('0');
        // An empty box leaves the column empty. The number nothing is a 0.
        if digits.is_empty() {
            vec![]
        } else if significant.is_empty() {
            vec![b'0']
        } else {
            significant.as_bytes().to_vec()
        }
    } else {
        text::encode(raw, &map.text.storage).ok()?
    };
    let mut whole = data.clone();
    if c.kind == "text-len" {
        whole.insert(0, u8::try_from(data.len()).ok()?);
    }
    if c.kind != "M" {
        let width = c.len as usize;
        let fill = width.checked_sub(whole.len())?;
        whole.resize(width, if matches!(c.kind.as_str(), "text-nul" | "text-len") { 0 } else { b' ' });
        if matches!(c.kind.as_str(), "N" | "F" | "digits") || is_stock(&map.file, c) {
            whole.rotate_right(fill);
        }
    }
    Some((data, whole))
}

pub fn storage_matches(b: &BoxRule, c: &Column) -> bool {
    if b.date.is_some() {
        return b.number.is_none() && c.kind == "D";
    }
    if let Some(n) = &b.number {
        let name = match c.kind.as_str() {
            "N" => "dbf-N",
            "F" => "dbf-F",
            "digits" | "u8" | "i16-le" | "i32-le" | "currency-i64-le" | "bcd" | "f32-le" | "f64-le" | "mbf32" | "mbf64" => &c.kind,
            _ => return false,
        };
        return n.stored == name && n.places == c.places;
    }
    matches!(c.kind.as_str(), "C" | "text" | "text-nul" | "text-len" | "M" | "L")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn marks_kept_in_the_file_are_not_part_of_the_value() {
        // S.C.C.V. stores a phone number with its marks, and its postcode without them.
        assert_eq!(without_marks("(9999)999-9999", "(0019)555-0199"), "00195550199");
        assert_eq!(without_marks("99999-999", "13010000"), "13010000");
        assert_eq!(without_marks("999.999.999-9", "111.222.399-0"), "1112223990");
    }

    #[test]
    fn a_value_with_a_mark_out_of_place_stays_different() {
        assert_eq!(without_marks("(9999)999-9999", "(019)5550199"), "(019)5550199");
        assert_eq!(without_marks("(9999)999-9999", "(0019)555-01999"), "(0019)555-01999");
        assert_eq!(without_marks("(9999)999-9999", "(0018)555-0199"), "00185550199");
    }

    fn column(kind: &str, len: u32, places: u8) -> Column {
        Column { name: "N".into(), kind: kind.into(), len, places }
    }

    fn row(value: &str, bytes: &str) -> Row {
        let one = |s: String| [("N".to_owned(), s)].into();
        Row { number: 1, key: "1".into(), deleted: false, values: one(value.into()), bytes: one(text::raw_hex(bytes.as_bytes())) }
    }

    /// Invented: no form of ours has a box that may be empty over such a column.
    #[test]
    fn an_empty_number_is_blank_and_not_0() {
        let map: FormMap = serde_json::from_str(include_str!("../../../programs/dhpos/map.json")).expect("map");
        let whole = |raw| stored(&column("digits", 7, 2), &map, raw).expect("fits").1;
        assert_eq!([whole(""), whole("0.00"), whole("1.50")], [b"       ", b"      0", b"    150"]);
    }

    #[test]
    fn a_counter_is_written_to_the_right() {
        for (bytes, good) in [("  7", true), ("7  ", false), (" 7 ", false), ("007", false), ("   ", false)] {
            let value = bytes.trim();
            assert_eq!(may_become(SideKind::Counter, &column("N", 3, 0), &row(value, bytes)), good, "{bytes:?}");
        }
        assert!(may_become(SideKind::Counter, &column("L", 1, 0), &row("T", "T")));
    }

    /// No map has such a box today. The learner can make one.
    #[test]
    fn a_number_box_that_may_be_empty_may_stay_empty() {
        let example: serde_json::Value =
            serde_json::from_str(include_str!("../../../packages/contract/recorded/shapes/form-map.json")).expect("example");
        let map: FormMap = serde_json::from_value(example["value"].clone()).expect("map");
        let mut b = map.boxes.iter().find(|b| b.number.is_some()).expect("a number box").clone();
        let (len, places) = (u32::from(b.max_bytes), b.number.as_ref().expect("number").places);
        let (c, empty) = (column("N", len, places), " ".repeat(len as usize));
        assert_eq!(read(&b, &c, &map, &row("", &empty), "").expect("empty"), (String::new(), String::new()));
        let zero = format!("{:>1$}", "0.00", len as usize);
        assert!(read(&b, &c, &map, &row("0.00", &zero), "").is_err(), "a zero is not nothing");
        assert!(read(&b, &c, &map, &row("", &"*".repeat(len as usize)), "").is_err(), "stars are not nothing");
        b.required = true;
        assert!(read(&b, &c, &map, &row("", &empty), "").is_err(), "it must be filled in");
    }

    #[test]
    fn a_letter_without_a_capital_may_stand_between_capitals() {
        assert!("WEIß MÜLLER 7".chars().all(is_capital));
        assert!(!["Weiß", "müller", "ı"].iter().any(|s| s.chars().all(is_capital)));
    }
}
