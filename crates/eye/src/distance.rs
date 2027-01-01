use crate::template::{Model, Template};
use crate::{Cell, Hidden, Ink};

// Calibration is reproduced by calibration_chart.
impl Cell {
    pub const MAX_ERROR: f32 = 9.;
    pub const MIN_LEAD: u8 = 19;
    pub const MIN_SEPARATION: f32 = 0.45;
    pub const MIN_GROUP: f32 = 0.45;
    pub const MIN_DOT: f32 = 0.;
}

/// Up to so many dots between two letters, each one alone must be clear.
const FEW: u32 = 2;
/// How far the telling dots may stay behind in a picture without any noise, and how much more for each part of noise.
const SLACK: f32 = 0.15;
const NOISE: f32 = 5.;

#[derive(Clone, Copy)]
struct Fit<'a> {
    letter: &'a Template,
    byte: u8,
    attr: u8,
    hidden: Option<Hidden>,
    ink: Ink,
    loss: f32,
}

impl<'a> Fit<'a> {
    fn new(letter: &'a Template, ink: Ink, loss: f32) -> Self {
        let byte = letter.byte;
        let (byte, attr, hidden) = match letter.bits {
            0 => (32, ink.attribute & 240, Some(Hidden::Foreground)),
            u128::MAX => (byte, ink.attribute & 15, Some(Hidden::Background)),
            _ => (byte, ink.attribute, None),
        };
        Self { letter, byte, attr, hidden, ink, loss }
    }

    fn same(self, other: Self) -> bool {
        (self.byte, self.attr, self.hidden) == (other.byte, other.attr, other.hidden)
    }

    /// How well each dot fits: 1 is its own level, 0 halfway to the level of the other kind, -1 that level.
    fn dots(self, patch: &[u8; 128]) -> [f32; 128] {
        let fg = f32::from(self.ink.foreground);
        let bg = f32::from(self.ink.background);
        std::array::from_fn(|i| {
            let (own, other) = self.letter.levels[i];
            let (own, other) = (bg + (fg - bg) * own, bg + (fg - bg) * other);
            (1. - 2. * (f32::from(patch[i]) - own) / (other - own)).min(1.)
        })
    }
}

/// The weakest proof against any other letter of the font, only from the dots that tell the two apart.
/// An average over the whole letter would hide three faint dots, and three are all there is between an E and a C.
/// The first number is for letters that differ in one or two dots, the second for all others. The last answer is false when
/// the telling dots are much worse than the rest of the same letter: then something lies over just them.
fn separation(dots: &[f32; 128], bits: u128, letters: &[Template]) -> (f32, f32, bool) {
    let square = |dot: f32| (1. - dot) * (1. - dot);
    let all: f32 = dots.iter().map(|&d| square(d)).sum();
    let (mut few, mut more, mut alike) = (1f32, 1f32, true);
    for other in letters {
        let mut differ = other.bits ^ bits;
        let count = differ.count_ones();
        let (mut sum, mut worst, mut own) = (0., 1f32, 0.);
        while differ != 0 {
            let dot = dots[127 - differ.trailing_zeros() as usize];
            sum += dot;
            own += square(dot);
            worst = worst.min(dot);
            differ &= differ - 1;
        }
        if count == 0 {
            continue;
        }
        // So few dots are too few for an average.
        let proof = if count <= FEW { worst } else { sum / count as f32 };
        let side = if count <= FEW { &mut few } else { &mut more };
        *side = side.min(proof);
        let noise = ((all - own).max(0.) / (128 - count).max(1) as f32).sqrt();
        alike &= proof >= 1. - SLACK - NOISE * noise;
    }
    (few, more, alike)
}

pub(crate) fn recognize(patch: &[u8; 128], inks: &[Ink], model: &Model, uncertainty: f32) -> Cell {
    let observed = model.patch(patch);
    let mut best = None::<Fit>;
    let mut next = f32::INFINITY;
    let mut alternatives = Vec::new();
    for letter in &model.letters {
        let loss = observed.losses(letter);
        for &ink in inks {
            let value = loss(ink);
            if value > next {
                continue;
            }
            let fit = Fit::new(letter, ink, value);
            let Some(old) = best else {
                best = Some(fit);
                continue;
            };
            if fit.same(old) {
                // A blank can have several hidden inks. Test a faint dot
                // against the weakest possible contrast, in any ink order.
                let contrast = |v: Ink| v.foreground.abs_diff(v.background);
                if value < old.loss || (value == old.loss && contrast(ink) < contrast(old.ink)) {
                    best = Some(fit);
                }
                continue;
            }
            let runner = if value < old.loss {
                best = Some(fit);
                old
            } else {
                fit
            };
            if runner.loss < next {
                next = runner.loss;
                alternatives.clear();
            }
            alternatives.push(runner.byte);
        }
    }
    let Some(best) = best else { return Cell::default() };
    let margin = if next.is_infinite() { 100 } else { (100. * (next - best.loss) / (next + best.loss).max(1.)) as u8 };
    let error = (best.loss / 128.).sqrt();
    let dots = best.dots(patch);
    let (separation, group, alike) = separation(&dots, best.letter.bits, &model.letters);
    // No dot at all may stand on the side of the other kind, also when no letter of this font differs there.
    // The screen can show a letter that the font does not have.
    let weakest_dot = dots.into_iter().fold(1f32, f32::min);
    // Even the closest competing level must stay on the far side of
    // the midpoint over the exposure uncertainty of a uniform cell.
    let stable = match best.hidden {
        Some(side) => {
            let mean = patch.iter().map(|&v| f32::from(v)).sum::<f32>() / 128.;
            let level = |ink: Ink| f32::from(if side == Hidden::Foreground { ink.background } else { ink.foreground });
            let visible = |ink: Ink| if side == Hidden::Foreground { ink.attribute & 240 } else { ink.attribute & 15 };
            inks.iter()
                .all(|&ink| visible(ink) == best.attr || (mean - level(ink)).abs() > (mean - level(best.ink)).abs() + 2. * uncertainty)
        }
        None => true,
    };
    let sure = stable
        && alike
        && error <= Cell::MAX_ERROR
        && margin >= Cell::MIN_LEAD
        && separation >= Cell::MIN_SEPARATION
        && group >= Cell::MIN_GROUP
        && weakest_dot >= Cell::MIN_DOT;
    let mut candidates = vec![best.byte];
    if !sure {
        candidates.extend(alternatives);
        candidates.sort_unstable();
        candidates.dedup();
    }
    Cell {
        byte: sure.then_some(best.byte),
        attribute: sure.then_some(best.attr),
        hidden: best.hidden.filter(|_| sure),
        error,
        margin,
        separation,
        group,
        weakest_dot,
        candidates,
    }
}
