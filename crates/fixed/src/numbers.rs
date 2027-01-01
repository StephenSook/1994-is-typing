type Number = Result<String, &'static str>;
const LOSS: &str = "the number needs more decimal places";
const SIZE: &str = "the number has the wrong size";

pub(super) fn read(kind: &str, raw: &[u8], places: Option<u8>) -> Number {
    let scale = usize::from(places.unwrap_or(0));
    match kind {
        "digits" => digits(raw, scale),
        "u8" => Ok(u8::from_le_bytes(raw.try_into().map_err(|_| SIZE)?).to_string()),
        "i16-le" => integer(i16::from_le_bytes(raw.try_into().map_err(|_| SIZE)?) as i64, scale),
        "i32-le" => integer(i32::from_le_bytes(raw.try_into().map_err(|_| SIZE)?) as i64, scale),
        "currency-i64-le" => {
            let n = i64::from_le_bytes(raw.try_into().map_err(|_| SIZE)?);
            decimal(n < 0, n.unsigned_abs().to_string(), 4, places.unwrap_or(4) as usize)
        }
        "bcd" => bcd(raw, scale),
        "f32-le" => ieee(f32::from_le_bytes(raw.try_into().map_err(|_| SIZE)?) as f64, places),
        "f64-le" => ieee(f64::from_le_bytes(raw.try_into().map_err(|_| SIZE)?), places),
        "mbf32" | "mbf64" => mbf(raw, places),
        _ => Err("unknown number type"),
    }
}

fn digits(raw: &[u8], places: usize) -> Number {
    const INVALID: &str = "expected spaces followed by unsigned decimal digits";
    let text = std::str::from_utf8(raw).map_err(|_| INVALID)?.trim_start_matches(' ');
    // Only spaces: nobody wrote a number here. That is not the number 0.
    if text.is_empty() && !raw.is_empty() {
        return Ok(String::new());
    }
    if text.is_empty() || !text.bytes().all(|b| b.is_ascii_digit()) || (text.len() > 1 && text.starts_with('0')) {
        return Err(INVALID);
    }
    decimal(false, text.to_owned(), places, places)
}

fn integer(n: i64, places: usize) -> Number {
    decimal(n < 0, n.unsigned_abs().to_string(), 0, places)
}

// The register counts cents and thousandths, unlike ordinary i32-le columns.
pub(super) fn scaled_i32(raw: &[u8], places: usize) -> Number {
    let n = i32::from_le_bytes(raw.try_into().map_err(|_| SIZE)?);
    decimal(n < 0, n.unsigned_abs().to_string(), places, places)
}

fn decimal(negative: bool, mut digits: String, scale: usize, places: usize) -> Number {
    if digits.len() <= scale {
        digits = format!("{digits:0>width$}", width = scale + 1);
    }
    let point = digits.len() - scale;
    if places < scale {
        if digits[point + places..].bytes().any(|d| d != b'0') {
            return Err(LOSS);
        }
        digits.truncate(point + places);
    } else {
        digits.extend(std::iter::repeat_n('0', places - scale));
    }
    if places > 0 {
        digits.insert(point, '.');
    }
    if negative && digits.bytes().any(|b| matches!(b, b'1'..=b'9')) {
        digits.insert(0, '-');
    }
    Ok(digits)
}

// Packed decimal, high digit first. The final nibble can carry a sign.
fn bcd(raw: &[u8], places: usize) -> Number {
    let mut digits = String::new();
    let mut negative = false;
    for (i, &byte) in raw.iter().enumerate() {
        for (last, d) in [(false, byte >> 4), (i + 1 == raw.len(), byte & 15)] {
            match d {
                0..=9 => digits.push(char::from(b'0' + d)),
                0xc | 0xd | 0xf if last => negative = d == 0xd,
                _ => return Err("invalid packed decimal digit"),
            }
        }
    }
    decimal(negative, digits.trim_start_matches('0').to_owned(), places, places)
}

fn ieee(value: f64, places: Option<u8>) -> Number {
    if !value.is_finite() {
        return Err("the number is not finite");
    }
    if value == 0.0 {
        return integer(0, places.unwrap_or(0) as usize);
    }
    // A reduced denominator of 2^k needs exactly k decimal places.
    let bits = value.to_bits();
    let exponent = ((bits >> 52) & 2047) as i32;
    let fraction = bits & ((1 << 52) - 1);
    let significand = if exponent == 0 { fraction } else { fraction | (1 << 52) };
    let needed = (1075 - exponent.max(1) - significand.trailing_zeros() as i32).max(0) as usize;
    let places = places.map_or(needed, usize::from);
    if places < needed {
        return Err(LOSS);
    }
    Ok(format!("{value:.places$}"))
}

fn mbf(raw: &[u8], places: Option<u8>) -> Number {
    let (&exponent, body) = raw.split_last().ok_or(SIZE)?;
    if exponent == 0 {
        return integer(0, places.unwrap_or(0) as usize);
    }
    let sign_bit = body.len() * 8 - 1;
    let bits = body.iter().rev().fold(0u64, |v, &b| v * 256 + u64::from(b));
    let sign = 1u64 << sign_bit;
    let significand = (bits & (sign - 1)) | sign;
    let zeros = significand.trailing_zeros();
    let power = i32::from(exponent) - 129 - sign_bit as i32 + zeros as i32;
    let scale = (-power).max(0) as usize;
    let places = places.map_or(scale, usize::from);
    if places < scale {
        return Err(LOSS);
    }

    // MBF can hold 56 significant bits. A double would drop the last three.
    // For a negative power, multiply by 5 and move the decimal point left.
    let mut digits: Vec<u8> = (significand >> zeros).to_string().bytes().rev().map(|b| b - b'0').collect();
    let factor = if power < 0 { 5 } else { 2 };
    for _ in 0..power.unsigned_abs() {
        let mut carry = 0;
        for digit in &mut digits {
            let n = *digit * factor + carry;
            *digit = n % 10;
            carry = n / 10;
        }
        if carry > 0 {
            digits.push(carry);
        }
    }
    decimal(bits & sign != 0, digits.iter().rev().map(|d| char::from(b'0' + d)).collect(), scale, places)
}
