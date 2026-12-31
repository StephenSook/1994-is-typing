use crate::Font;

/// One permitted display attribute and its measured camera levels.
#[derive(Clone, Copy, Debug)]
pub struct Ink {
    pub(crate) attribute: u8,
    foreground: u8,
    background: u8,
}

impl Ink {
    pub const fn new(attribute: u8, foreground: u8, background: u8) -> Self {
        Self { attribute, foreground, background }
    }

    pub(crate) fn usable(self) -> bool {
        self.foreground.abs_diff(self.background) >= 32
    }

    // A shift in exposure can turn one background into another. Compare
    // contrast as well as levels. Spaces have no foreground evidence at all.
    fn distinct(self, bits: u128, patch: &[u8; 128], inks: &[Self]) -> bool {
        let mut sums = [0i32; 2];
        let mut counts = [0i32; 2];
        let mut worst = 0;
        for (i, &v) in patch.iter().enumerate() {
            let group = ((bits >> (127 - i)) & 1) as usize;
            worst = worst.max(v.abs_diff([self.background, self.foreground][group]));
            sums[group] += i32::from(v);
            counts[group] += 1;
        }
        let bg = sums[0] / counts[0].max(1);
        let fg = sums[1] / counts[1].max(1);
        let contrast = |ink: Self| i32::from(ink.foreground) - i32::from(ink.background);
        inks.iter().all(|&other| {
            if self.attribute == other.attribute {
                return true;
            }
            // Blur can reduce contrast enough to imitate a nearby ink.
            // Require clean individual dots when the levels are close.
            let similar_bg = counts[0] == 0 || self.background.abs_diff(other.background) <= 24;
            let similar_fg = counts[1] == 0 || self.foreground.abs_diff(other.foreground) <= 24;
            if similar_bg && similar_fg && worst > 5 {
                return false;
            }
            if counts[0] == 0 {
                return (fg - i32::from(other.foreground)).abs() > 20;
            }
            if counts[1] == 0 {
                return (bg - i32::from(other.background)).abs() > 20;
            }
            let lead = (fg - bg - contrast(other)).abs() - (fg - bg - contrast(self)).abs();
            lead >= 10 || ((fg - i32::from(other.foreground)).abs() > 20 && (bg - i32::from(other.background)).abs() > 20)
        })
    }

    pub(crate) fn bits(self, patch: &[u8; 128]) -> Option<u128> {
        let mut bits = 0;
        let mut residual = 0u32;
        let contrast = self.foreground.abs_diff(self.background);
        for &value in patch {
            let a = value.abs_diff(self.foreground);
            let b = value.abs_diff(self.background);
            let error = a.min(b);
            if error > 12 + contrast / 8 || a.abs_diff(b) < contrast / 3 {
                return None;
            }
            residual += u32::from(error);
            bits = (bits << 1) | u128::from(a < b);
        }
        (residual <= 128 * 10).then_some(bits)
    }
}

#[derive(Debug, Clone, Default)]
pub struct Cell {
    pub byte: Option<u8>,
    pub attribute: Option<u8>,
    pub candidates: Vec<u8>,
    /// Number of matching dots out of 128, then lead over the next byte.
    pub score: u8,
    pub margin: u8,
}

pub(crate) fn recognize(patch: &[u8; 128], font: &Font, inks: &[Ink]) -> Cell {
    // Compare both polarities through the calibrated inks. A second plausible
    // ink can hide a different letter, even on a completely uniform patch.
    let mut distances = [129u8; 256];
    let mut attrs = Vec::new();
    for &ink in inks {
        if let Some(bits) = ink.bits(patch) {
            for &(byte, picture) in &font.glyphs {
                let d = (bits ^ picture).count_ones() as u8;
                let best = &mut distances[byte as usize];
                *best = (*best).min(d);
                if d == 0 {
                    attrs.push((ink, bits));
                }
            }
        }
    }
    let mut best = 129;
    let mut second = 129;
    for &(b, _) in &font.glyphs {
        let d = distances[b as usize];
        if d < best {
            second = best;
            best = d;
        } else if d < second {
            second = d;
        }
    }
    if best > 128 {
        return Cell::default();
    }
    // A one-dot lead counts only when every measured level is close
    // to its target. A smudged distinguishing dot must not break a tie.
    let margin = second - best;
    let strong = attrs.iter().all(|(ink, _)| patch.iter().all(|&v| v.abs_diff(ink.foreground).min(v.abs_diff(ink.background)) <= 10));
    let sure = best == 0 && (margin >= 2 || (strong && margin == 1));
    let candidates: Vec<_> =
        font.glyphs.iter().filter_map(|&(b, _)| (distances[b as usize] <= best + u8::from(!sure)).then_some(b)).collect();
    let attribute = match attrs.as_slice() {
        [(ink, bits)] if sure && ink.distinct(*bits, patch, inks) => Some(ink.attribute),
        _ => None,
    };
    Cell { byte: if sure { candidates.first().copied() } else { None }, attribute, candidates, score: 128 - best, margin }
}

pub(crate) fn glare(patch: &[u8; 128], inks: &[Ink], unknown: bool) -> bool {
    let mut bright = 0;
    for &v in patch {
        if v >= 252
            || ((v > 180 || (unknown && v > 85))
                && inks.iter().all(|ink| v.abs_diff(ink.foreground) > 15 && v.abs_diff(ink.background) > 15))
        {
            bright += 1;
        }
    }
    bright >= 8
}
