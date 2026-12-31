//! Convert one field at a time. Keep the original screen grid and receipt bytes.
//! The string functions work on decoded cells. Only the byte functions check
//! table coverage. For typing use encode_proven_in_direction with all three maps.

mod bidi;
mod detect;
mod shapes;

use crate::{TextError, codec, decode, encode};
use contract::{LetterMap, LetterOrder, TextRule};
pub use detect::{Detection, Sample, detect_order};
use unicode_bidi::{BidiClass::*, bidi_class};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Direction {
    Ltr,
    Rtl,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OrderError {
    Codec(TextError),
    Letter(char),
    /// Distinct readings that reproduce the row. Empty if the search would
    /// exceed the work limit. In either case the order cannot be known.
    Unclear(Vec<String>),
    /// No reading reproduces the supplied cells.
    Impossible,
}

impl From<TextError> for OrderError {
    fn from(error: TextError) -> Self {
        Self::Codec(error)
    }
}

// One DOS field has no paragraph breaks, embeddings or invisible direction overrides.
fn validate(text: &str, shaped: bool) -> Result<(), OrderError> {
    for c in text.chars() {
        if c.is_control()
            || matches!(c, '\u{61c}' | '\u{200e}' | '\u{200f}' | '\u{2028}')
            || matches!(bidi_class(c), B | S | BN | LRE | LRO | RLE | RLO | PDF | LRI | RLI | FSI | PDI)
            || (!shaped && shapes::presentation(c))
        {
            return Err(OrderError::Letter(c));
        }
    }
    Ok(())
}

fn render(text: &str, order: LetterOrder, shaped: bool, dosbox: bool, base: Direction) -> Result<String, OrderError> {
    validate(text, false)?;
    let logical = if shaped { shapes::join(text, dosbox)? } else { text.to_owned() };
    match order {
        LetterOrder::Logical => Ok(logical),
        LetterOrder::Visual => bidi::display(&logical, base),
    }
}

fn read(stored: &str, order: LetterOrder, shaped: bool, dosbox: bool, base: Direction) -> Result<String, OrderError> {
    validate(stored, shaped)?;
    let verify = |logical: &str| {
        let plain = if shaped { shapes::plain(logical)? } else { logical.to_owned() };
        if render(&plain, order, shaped, dosbox, base)? != stored {
            return Err(OrderError::Impossible);
        }
        Ok(plain)
    };
    match order {
        LetterOrder::Logical => verify(stored),
        LetterOrder::Visual => {
            // Reject unknown forms by name before discarding invalid candidates.
            if shaped {
                shapes::plain(stored)?;
            }
            bidi::inverse(stored, base, |logical| verify(logical).ok())
        }
    }
}

/// Decode a field without guessing which way mixed runs were typed.
pub fn to_reading(stored: &str, map: &LetterMap, base: Direction) -> Result<String, OrderError> {
    read(stored, map.order, map.shaped, map.table == "cp864-dosbox", base)
}

/// Return decoded storage cells only if their sole reading is the exact input.
pub fn to_stored(text: &str, map: &LetterMap, base: Direction) -> Result<String, OrderError> {
    let stored = render(text, map.order, map.shaped, map.table == "cp864-dosbox", base)?;
    if to_reading(&stored, map, base)? != text {
        return Err(OrderError::Impossible);
    }
    Ok(stored)
}

pub fn from_stored_bytes(bytes: &[u8], map: &LetterMap, base: Direction) -> Result<String, OrderError> {
    to_reading(&decode(bytes, map)?, map, base)
}

pub fn to_stored_bytes(text: &str, map: &LetterMap, base: Direction) -> Result<Vec<u8>, OrderError> {
    let stored = to_stored(text, map, base)?;
    let bytes = encode(&stored, map)?;
    if decode(&bytes, map)? != stored {
        return Err(OrderError::Impossible);
    }
    Ok(bytes)
}

/// Check proof against plain letters before shaping can combine two keys.
/// Check the file and the screen independently. Only input bytes go to the driver.
pub fn encode_proven_in_direction(text: &str, rule: &TextRule, base: Direction) -> Result<Vec<u8>, OrderError> {
    codec::proven(text, rule, |_| Some(()))?;
    to_stored_bytes(text, &rule.screen, base)?;
    to_stored_bytes(text, &rule.storage, base)?;
    to_stored_bytes(text, &rule.input, base)
}
