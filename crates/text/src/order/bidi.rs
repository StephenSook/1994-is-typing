use super::{Direction, OrderError};
use unicode_bidi::{BidiClass::*, Level, ParagraphBidiInfo, bidi_class};

// UAX #9 L4. Bracket pairs and the mirrored symbols in the DOS tables,
// checked against ICU 79 u_charMirror. Mirror only at an odd level.
fn mirror(c: char) -> char {
    const PAIRS: &str = concat!(
        "()<>[]{}«»≤≥‹›༺༻༼༽᚛᚜⁅⁆⁽⁾₍₎⌈⌉⌊⌋〈〉❨❩❪❫❬❭❮❯❰❱❲❳❴❵⟅⟆",
        "⟦⟧⟨⟩⟪⟫⟬⟭⟮⟯⦃⦄⦅⦆⦇⦈⦉⦊⦋⦌⦍⦐⦎⦏⦑⦒⦓⦔⦕⦖⦗⦘⧘⧙⧚⧛⧼⧽",
        "⸢⸣⸤⸥⸦⸧⸨⸩⹕⹖⹗⹘⹙⹚⹛⹜〈〉《》「」『』【】〔〕〖〗〘〙〚〛﹙﹚﹛﹜﹝﹞﹤﹥（）＜＞［］｛｝｟｠｢｣"
    );
    if bidi_class(c) != ON {
        return c;
    }
    let mut pairs = PAIRS.chars();
    while let (Some(left), Some(right)) = (pairs.next(), pairs.next()) {
        if c == left {
            return right;
        }
        if c == right {
            return left;
        }
    }
    c
}

impl Direction {
    fn level(self) -> Level {
        match self {
            Self::Ltr => Level::ltr(),
            Self::Rtl => Level::rtl(),
        }
    }
}

struct Cell<'a> {
    base: char,
    marks: &'a str,
}

// L3: a combining mark moves with its base. A spacing form has its own cell.
fn cells(text: &str) -> Result<Vec<Cell<'_>>, OrderError> {
    let mut result = Vec::new();
    let mut chars = text.char_indices().peekable();
    while let Some((i, base)) = chars.next() {
        if bidi_class(base) == NSM {
            return Err(OrderError::Letter(base));
        }
        while chars.peek().is_some_and(|&(_, c)| bidi_class(c) == NSM) {
            chars.next();
        }
        let end = chars.peek().map_or(text.len(), |&(end, _)| end);
        result.push(Cell { base, marks: &text[i + base.len_utf8()..end] });
    }
    Ok(result)
}

fn permute(row: &[Cell<'_>], levels: &[Level]) -> String {
    let mut out = String::new();
    for i in ParagraphBidiInfo::reorder_visual(levels) {
        let cell = &row[i];
        out.push(if levels[i].is_rtl() { mirror(cell.base) } else { cell.base });
        out.push_str(cell.marks);
    }
    out
}

pub(super) fn display(logical: &str, base: Direction) -> Result<String, OrderError> {
    let row = cells(logical)?;
    let info = ParagraphBidiInfo::new(logical, Some(base.level()));
    let levels = info.reordered_levels_per_char(0..logical.len());
    let bases: Vec<_> = logical.chars().zip(levels).filter_map(|(c, level)| (bidi_class(c) != NSM).then_some(level)).collect();
    Ok(permute(&row, &bases))
}

// Without explicit direction controls, rules I1 and I2 allow only levels
// 0, 1 and 2. L2 is its own inverse given the levels in *screen* order:
// the lower-level runs contain whole higher-level runs. Try every legal
// assignment and keep only readings that render back to the exact cells.
pub(super) fn inverse(stored: &str, base: Direction, mut verify: impl FnMut(&str) -> Option<String>) -> Result<String, OrderError> {
    let row = cells(stored)?;
    let ltr = Level::ltr();
    let rtl = Level::rtl();
    let number = Level::new(2).map_err(|_| OrderError::Impossible)?;
    let mut levels = Vec::with_capacity(row.len());
    let mut choices = Vec::new();
    let mut combinations = 1;
    let same = row.iter().all(|cell| match base {
        Direction::Ltr => !matches!(bidi_class(cell.base), R | AL | AN),
        Direction::Rtl => !matches!(bidi_class(cell.base), L | EN | AN),
    });
    while levels.len() < row.len() {
        let i = levels.len();
        let class = bidi_class(row[i].base);
        let options: &[Level] = match (base, class) {
            _ if same => &[base.level()],
            (_, R | AL) => &[rtl],
            (_, AN) | (Direction::Rtl, L | EN) => &[number],
            (Direction::Rtl, _) => &[rtl, number],
            (Direction::Ltr, L) => &[ltr],
            (Direction::Ltr, EN) => &[ltr, number],
            (Direction::Ltr, ES | CS | ET) => &[ltr, rtl, number],
            (Direction::Ltr, _) => &[ltr, rtl],
        };
        levels.push(options[0]);
        if options.len() > 1 {
            // Adjacent European digits in an LTR row can split from level
            // 0 to 2, but never 2 to 0. By W7 the latter would require an
            // intervening L, which stays at level 0 in both orders.
            if class == EN {
                while levels.len() < row.len() && bidi_class(row[levels.len()].base) == EN {
                    levels.push(ltr);
                }
            }
            let span = i..levels.len();
            let count = if span.len() == 1 { options.len() } else { span.len() + 1 };
            // A long row of punctuation can have exponentially many trials.
            // Refuse the row before doing a partial search.
            combinations *= count;
            if combinations > 16_384 || combinations > 262_144 / stored.len() {
                return Err(OrderError::Unclear(vec![]));
            }
            choices.push((span, options.to_vec(), count));
        }
    }
    let mut readings = Vec::new();
    for mut trial in 0..combinations {
        for (span, options, count) in &choices {
            let choice = trial % count;
            trial /= count;
            if span.len() == 1 {
                levels[span.start] = options[choice];
            } else {
                let (left, right) = levels[span.clone()].split_at_mut(choice);
                left.fill(ltr);
                right.fill(number);
            }
        }
        let candidate = permute(&row, &levels);
        if let Some(reading) = verify(&candidate)
            && !readings.contains(&reading)
        {
            readings.push(reading);
        }
    }
    match readings.len() {
        0 => Err(OrderError::Impossible),
        1 => Ok(readings.remove(0)),
        _ => Err(OrderError::Unclear(readings)),
    }
}
