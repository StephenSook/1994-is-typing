use crate::{Reason, reason};
use contract::{BoxRule, Calendar, Column, DateOrder, DateRule, FormMap, LetterOrder, Letters, ReadBack, Row};

fn date(rule: &DateRule, s: &str) -> Option<String> {
    if s.len() != 8 || !s.bytes().all(|b| b.is_ascii_digit()) || rule.calendar != Calendar::Gregory {
        return None;
    }
    let year = s[..4].parse::<u32>().ok()?;
    let month = s[4..6].parse::<u32>().ok()?;
    let day = s[6..].parse::<u32>().ok()?;
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let last = match month {
        2 => 28 + u32::from(leap),
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => return None,
    };
    if year == 0 || day == 0 || day > last {
        return None;
    }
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

/// The draft already has screen fill and printed mask literals removed.
pub fn fits(b: &BoxRule, s: &str) -> bool {
    if s.is_empty() {
        return !b.required;
    }
    if (b.required && s.trim().is_empty())
        || (b.letters == Letters::Capitals && s.to_uppercase() != s)
        || b.choices.as_ref().is_some_and(|choices| !choices.iter().any(|c| c == s))
        || s.chars().count() > usize::from(b.max_bytes.min(u16::from(b.at.2)))
    {
        return false;
    }
    let Some(mask) = &b.mask else { return b.read_back != ReadBack::Masked };
    if mask.chars().count() > usize::from(b.at.2) {
        return false;
    }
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
    if b.number.is_some() && !plain_number(raw, c.places) {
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

pub fn is_stock(map: &FormMap, c: &Column) -> bool {
    map.file == "KEYSHOP.TBL" && c.name == "STOCK"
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
        if significant.is_empty() { vec![b'0'] } else { significant.as_bytes().to_vec() }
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
        if matches!(c.kind.as_str(), "N" | "F" | "digits") || is_stock(map, c) {
            whole.rotate_right(fill);
        }
    }
    Some((data, whole))
}

fn storage_matches(b: &BoxRule, c: &Column) -> bool {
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
    use super::without_marks;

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
}
