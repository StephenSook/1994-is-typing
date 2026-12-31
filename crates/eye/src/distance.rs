use crate::{Cell, Font, Hidden, Ink};

// Calibration is reproduced by calibration_chart.
impl Cell {
    pub const MAX_ERROR: f32 = 9.;
    pub const MIN_LEAD: u8 = 19;
    pub const MIN_SEPARATION: f32 = 0.45;
}

#[derive(Clone, Copy)]
struct Fit {
    byte: u8,
    attr: u8,
    hidden: Option<Hidden>,
    ink: Ink,
    bits: u128,
    loss: f32,
}

impl Fit {
    fn new(byte: u8, bits: u128, ink: Ink, loss: f32) -> Self {
        let (byte, attr, hidden) = match bits {
            0 => (32, ink.attribute & 240, Some(Hidden::Foreground)),
            u128::MAX => (byte, ink.attribute & 15, Some(Hidden::Background)),
            _ => (byte, ink.attribute, None),
        };
        Self { byte, attr, hidden, ink, bits, loss }
    }

    fn same(self, other: Self) -> bool {
        (self.byte, self.attr, self.hidden) == (other.byte, other.attr, other.hidden)
    }

    fn separation(self, patch: &[u8; 128], font: &Font) -> f32 {
        let mut min = 1f32;
        let fg = f32::from(self.ink.foreground);
        let bg = f32::from(self.ink.background);
        for &(_, bits) in &font.glyphs {
            let mut diff = bits ^ self.bits;
            if diff.count_ones() > 2 {
                continue;
            }
            while diff != 0 {
                let index = diff.trailing_zeros();
                let value = f32::from(patch[127 - index as usize]);
                let expected = if self.bits >> index & 1 == 1 { fg } else { bg };
                min = min.min(1. - 2. * (value - expected).abs() / (fg - bg).abs());
                diff &= diff - 1;
            }
        }
        min
    }
}

pub(crate) fn recognize(patch: &[u8; 128], font: &Font, inks: &[Ink], model: &crate::template::Model, uncertainty: f32) -> Cell {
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
            let fit = Fit::new(letter.byte, letter.bits, ink, value);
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
    let separation = best.separation(patch, font);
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
    let sure = stable && error <= Cell::MAX_ERROR && margin >= Cell::MIN_LEAD && separation >= Cell::MIN_SEPARATION;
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
        candidates,
    }
}
