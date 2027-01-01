//! The blur kernel is symmetric. The dot product of a photo with a blurred
//! letter equals that of a blurred photo with the original binary letter.
//! This lets all letters share one convolution per patch.
use crate::{Font, Ink};
const UNIT: i32 = 1024;

fn blurred(pixels: &[u8; 128], spread: i32) -> [i32; 128] {
    std::array::from_fn(|i| {
        let get = |n: usize| i32::from(pixels[n]);
        let x = i % 8;
        let y = i / 8;
        let dot = get(i);
        // At the boundary extend the edge dot. We cannot assume the ink
        // of a neighbouring cell.
        let neighbours = get(if x == 0 { i } else { i - 1 })
            + get(if x == 7 { i } else { i + 1 })
            + get(if y == 0 { i } else { i - 8 })
            + get(if y == 15 { i } else { i + 8 });
        dot * UNIT + spread * (neighbours - 4 * dot)
    })
}

pub(super) struct Template {
    pub byte: u8,
    pub bits: u128,
    /// For each dot its level in this letter, from paper 0 to ink 1, and the level it would have as the other kind.
    pub levels: [(f32, f32); 128],
    groups: [u8; 32],
    count: f64,
    energy: f64,
}

pub(super) struct Model {
    spread: i32,
    pub letters: Vec<Template>,
}

impl Model {
    pub fn new(font: &Font, blur: f32) -> Self {
        let spread = (blur * UNIT as f32).round() as i32;
        let letters = font
            .glyphs
            .iter()
            .map(|&(byte, bits)| {
                let dots = std::array::from_fn(|i| ((bits >> (127 - i)) & 1) as u8);
                let energy = blurred(&dots, spread).iter().map(|&v| (f64::from(v) / f64::from(UNIT)).powi(2)).sum();
                let groups = std::array::from_fn(|i| ((bits >> (124 - 4 * i)) & 15) as u8);
                let seen = blurred(&dots, spread);
                let levels = std::array::from_fn(|i| {
                    let own = seen[i] as f32 / UNIT as f32;
                    let turned = (1. - 4. * blur) * if dots[i] == 1 { -1. } else { 1. };
                    (own, own + turned)
                });
                Template { byte, bits, levels, groups, count: f64::from(bits.count_ones()), energy }
            })
            .collect();
        Self { letters, spread }
    }

    pub fn patch(&self, pixels: &[u8; 128]) -> Patch {
        let values = blurred(pixels, self.spread);
        // Four dots have only sixteen possible masks.
        let sums = std::array::from_fn(|i| {
            let mut table = [0; 16];
            for mask in 1usize..16 {
                table[mask] = table[mask & (mask - 1)] + values[4 * i + 3 - mask.trailing_zeros() as usize];
            }
            table
        });
        let total = pixels.iter().map(|&v| f64::from(v)).sum();
        let energy = pixels.iter().map(|&v| f64::from(v).powi(2)).sum();
        Patch { sums, total, energy }
    }
}

pub(super) struct Patch {
    sums: [[i32; 16]; 32],
    total: f64,
    energy: f64,
}

impl Patch {
    pub fn losses(&self, letter: &Template) -> impl Fn(Ink) -> f32 {
        let dot = self.sums.iter().zip(letter.groups).map(|(line, mask)| line[mask as usize]).sum::<i32>();
        let product = f64::from(dot) / f64::from(UNIT);
        // Expand sum((observed - background - contrast * template)^2).
        move |ink| {
            let bg = f64::from(ink.background);
            let contrast = f64::from(ink.foreground) - bg;
            let flat = self.energy + bg * (128. * bg - 2. * self.total);
            (flat + contrast * (contrast * letter.energy + 2. * (bg * letter.count - product))) as f32
        }
    }
}
