/// One permitted display attribute and its measured camera levels.
#[derive(Clone, Copy, Debug)]
pub struct Ink {
    pub(crate) attribute: u8,
    pub(crate) foreground: u8,
    pub(crate) background: u8,
}

impl Ink {
    pub const fn new(attribute: u8, foreground: u8, background: u8) -> Self {
        Self { attribute, foreground, background }
    }

    pub(crate) fn usable(self) -> bool {
        self.foreground.abs_diff(self.background) >= 32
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Hidden {
    Foreground,
    Background,
}

#[derive(Debug, Clone, Default)]
pub struct Cell {
    pub byte: Option<u8>,
    pub hidden: Option<Hidden>,
    pub attribute: Option<u8>,
    pub candidates: Vec<u8>,
    /// Grey RMS error and relative lead, in percent for the lead.
    pub error: f32,
    pub margin: u8,
    /// The weaker dot against a letter that differs in one or two dots. 1 is its own level, 0 is halfway to the other.
    pub separation: f32,
    /// The weakest average over the dots that tell it from any other letter.
    pub group: f32,
    /// The worst single dot, on the same scale.
    pub weakest_dot: f32,
}

pub(crate) fn glare(patch: &[u8; 128], inks: &[Ink], error: f32) -> bool {
    // A weak lead alone does not make a reflection. Look for clipping or
    // bright unexplained levels in a patch that fits no template.
    let mut clipped = 0;
    let mut unexplained = 0;
    for &v in patch {
        clipped += usize::from(v >= 252);
        if error > Cell::MAX_ERROR && v > 85 && inks.iter().all(|ink| v.abs_diff(ink.foreground) > 15 && v.abs_diff(ink.background) > 15) {
            unexplained += 1;
        }
    }
    clipped >= 8 || unexplained >= 8
}
