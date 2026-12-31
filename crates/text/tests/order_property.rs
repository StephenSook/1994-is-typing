mod common;
use contract::LetterOrder::{Logical, Visual};
use text::order::{
    Direction::{Ltr, Rtl},
    OrderError, to_reading, to_stored,
};

#[test]
fn mixed_values_are_exact_or_refused() {
    let mut state = 0x1994_05e9_0644_06cc_u64;
    let mut next = || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        state as usize
    };
    let parts =
        ["א", "שָ", "ב", "ع", "بّ", "لا", "م", "پ", "گ", "ی", "ک", "A", "B", "X", "1", "۲", "٣", "9", " ", "-", "/", "(", ")", "a\u{301}"];
    let mut m = common::map("cp864");
    let mut passed = [[0; 2]; 2];
    let mut refused = 0;
    for i in 0..20_000 {
        let s: String = (0..2 + next() % 8).map(|_| parts[next() % parts.len()]).collect();
        let dir = if i % 2 == 0 { Rtl } else { Ltr };
        for (index, order) in [Logical, Visual].into_iter().enumerate() {
            m.order = order;
            for shaped in [false, true] {
                m.shaped = shaped;
                match to_stored(&s, &m, dir) {
                    Ok(v) => {
                        assert_eq!(to_reading(&v, &m, dir), Ok(s.clone()), "case {i}, {dir:?} {order:?} {shaped} {v:?}");
                        passed[index][usize::from(shaped)] += 1;
                    }
                    Err(OrderError::Unclear(readings)) if order == Visual => {
                        assert!(readings.contains(&s), "{i}: {s:?} {readings:?}");
                        refused += 1;
                    }
                    other => panic!("case {i}: {s:?} {order:?} {dir:?} {shaped}: {other:?}"),
                }
            }
        }
    }
    assert_eq!(passed[0], [20_000, 20_000]);
    assert!(passed[1].iter().all(|&n| n > 10_000) && refused > 0, "{passed:?}, {refused}");
    eprintln!("exact by order and shape {passed:?}, unclear {refused}");
}

// Build a reverse index independently, by rendering *all* four-character
// inputs from a closed alphabet. No mirroring or shaping in this alphabet.
#[test]
fn all_short_readings_are_found() {
    use std::collections::BTreeMap;
    use unicode_bidi::{Level, ParagraphBidiInfo};

    let mut m = common::map("cp862");
    m.order = Visual;
    let alphabet = ['א', 'ب', 'A', '1', '2', '٣', ' ', '-', '/'];
    for (direction, level) in [(Ltr, Level::ltr()), (Rtl, Level::rtl())] {
        let mut index = BTreeMap::<String, Vec<String>>::new();
        for mut n in 0..alphabet.len().pow(4) {
            let plain: String = (0..4)
                .map(|_| {
                    let c = alphabet[n % alphabet.len()];
                    n /= alphabet.len();
                    c
                })
                .collect();
            let cells = ParagraphBidiInfo::new(&plain, Some(level)).reorder_line(0..plain.len()).into_owned();
            index.entry(cells).or_default().push(plain);
        }
        for (cells, mut expected) in index {
            let mut found = match to_reading(&cells, &m, direction) {
                Ok(s) => vec![s],
                Err(OrderError::Unclear(options)) if options.len() > 1 => options,
                other => panic!("{cells:?} {direction:?}: {other:?}"),
            };
            expected.sort();
            found.sort();
            assert_eq!(found, expected, "{cells:?} {direction:?}");
        }
    }
}

#[test]
fn long_digit_runs_in_a_ltr_field() {
    let mut m = common::map("cp862");
    m.order = Visual;
    for number in ["123456789012345", "123-456-7890", "12/31/1994"] {
        let plain = format!("אב A{number}X גד");
        let cells = format!("בא A{number}X דג");
        assert_eq!(to_stored(&plain, &m, Ltr), Ok(cells));
    }
}
