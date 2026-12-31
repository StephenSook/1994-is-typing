// Joining types from https://www.unicode.org/Public/17.0.0/ucd/ArabicShaping.txt.
// UnicodeData.txt lists each run in isolated, final, initial, medial order.
// The count gives the joining type: 1 U, 2 R, 4 D. Tatweel is C.
// Alef maksura's initial and medial forms are in a separate block.
use super::OrderError;
use unicode_bidi::{BidiClass, bidi_class};

#[rustfmt::skip]
const FORMS: &[(char, u32, u32)] = &[
    ('ء',0xfe80,1), ('آ',0xfe81,2), ('أ',0xfe83,2), ('ؤ',0xfe85,2), ('إ',0xfe87,2),
    ('ئ',0xfe89,4), ('ا',0xfe8d,2), ('ب',0xfe8f,4), ('ة',0xfe93,2), ('ت',0xfe95,4),
    ('ث',0xfe99,4), ('ج',0xfe9d,4), ('ح',0xfea1,4), ('خ',0xfea5,4), ('د',0xfea9,2),
    ('ذ',0xfeab,2), ('ر',0xfead,2), ('ز',0xfeaf,2), ('س',0xfeb1,4), ('ش',0xfeb5,4),
    ('ص',0xfeb9,4), ('ض',0xfebd,4), ('ط',0xfec1,4), ('ظ',0xfec5,4), ('ع',0xfec9,4),
    ('غ',0xfecd,4), ('ف',0xfed1,4), ('ق',0xfed5,4), ('ك',0xfed9,4), ('ل',0xfedd,4),
    ('م',0xfee1,4), ('ن',0xfee5,4), ('ه',0xfee9,4), ('و',0xfeed,2), ('ى',0xfeef,2),
    ('ي',0xfef1,4), ('پ',0xfb56,4), ('چ',0xfb7a,4), ('ژ',0xfb8a,2), ('ک',0xfb8e,4),
    ('گ',0xfb92,4), ('ی',0xfbfc,4),
];

const ALEFS: [char; 4] = ['آ', 'أ', 'إ', 'ا'];

pub(super) fn presentation(c: char) -> bool {
    matches!(c, '\u{fb50}'..='\u{fdff}' | '\u{fe70}'..='\u{fefc}')
}

pub(super) fn plain(stored: &str) -> Result<String, OrderError> {
    let mut out = String::new();
    for c in stored.chars() {
        let code = u32::from(c);
        match code {
            0xfef5..=0xfefc => {
                out.push('ل');
                out.push(ALEFS[((code - 0xfef5) / 2) as usize]);
            }
            0xfbe8 | 0xfbe9 => out.push('ى'),
            0xfe7c | 0xfe7d => out.push('\u{651}'),
            _ if presentation(c) => {
                let &(letter, _, _) =
                    FORMS.iter().find(|&&(_, start, n)| (start..start + n).contains(&code)).ok_or(OrderError::Letter(c))?;
                out.push(letter);
            }
            _ => out.push(c),
        }
    }
    Ok(out)
}

fn form(c: char) -> Option<(u32, u32)> {
    match c {
        'ـ' => Some((0x640, 4)),
        'ى' => Some((0xfeef, 4)),
        '\u{fef5}'..='\u{fefc}' => Some((c.into(), 2)),
        _ => FORMS.iter().find(|&&(letter, _, _)| letter == c).map(|&(_, start, n)| (start, n)),
    }
}

// Collapse adjacent lam-alef before joining so the pair accepts a connection
// on its right only. A mark between the two must not migrate onto the alef.
fn ligatures(text: &str) -> Result<Vec<char>, OrderError> {
    let mut cells = Vec::new();
    let mut letters = text.chars().peekable();
    while let Some(c) = letters.next() {
        if c == 'ل'
            && let Some(index) = ALEFS.iter().position(|a| Some(a) == letters.peek())
        {
            cells.push(char::from_u32(0xfef5 + 2 * index as u32).ok_or(OrderError::Letter(c))?);
            letters.next();
        } else {
            cells.push(c);
        }
    }
    Ok(cells)
}

pub(super) fn join(text: &str, dosbox: bool) -> Result<String, OrderError> {
    let cells = ligatures(text)?;
    let mut out = String::new();
    let mut connected = false;
    for (i, &c) in cells.iter().enumerate() {
        if bidi_class(c) == BidiClass::NSM {
            // cp864 uses raw shadda for the isolated mark, DOSBox uses FE7C.
            out.push(match c {
                '\u{651}' if connected => '\u{fe7d}',
                '\u{651}' if dosbox => '\u{fe7c}',
                _ => c,
            });
            continue;
        }
        let Some((start, n)) = form(c) else {
            if bidi_class(c) == BidiClass::AL && c.is_alphabetic() {
                return Err(OrderError::Letter(c));
            }
            out.push(c);
            connected = false;
            continue;
        };
        let next = n == 4
            && cells[i + 1..]
                .iter()
                .find(|&&x| bidi_class(x) != BidiClass::NSM)
                .and_then(|&x| form(x))
                .is_some_and(|(_, count)| count >= 2);
        let code = match c {
            'ـ' => start,
            'ى' if next => 0xfbe8 + u32::from(connected),
            _ => start + u32::from(connected) + 2 * u32::from(next),
        };
        out.push(char::from_u32(code).ok_or(OrderError::Letter(c))?);
        connected = next;
    }
    Ok(out)
}
