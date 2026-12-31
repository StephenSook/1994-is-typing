//! Estimate a horizontal exposure slope and slowly moving horizontal bands.
//! Fit the whole frame. A per-cell offset could change one ink into another.
use crate::{Grid, Ink};
use contract::GrayImage;

pub(super) struct Light {
    slope: f32,
    bands: Vec<f32>,
    uncertainty: Vec<f32>,
}

// Each flat tile votes for offsets that would put it on a measured level.
#[derive(Default, Clone)]
struct Strip {
    samples: Vec<(f32, f32)>,
}

fn tiles(photo: &GrayImage, grid: &Grid, inks: &[Ink]) -> Vec<Strip> {
    let mut levels: Vec<_> = inks.iter().flat_map(|a| [a.foreground, a.background]).collect();
    levels.sort_unstable();
    levels.dedup();
    let w = photo.width;
    let mut strips = vec![Strip::default(); photo.height.div_ceil(8)];
    for (j, strip) in strips.iter_mut().enumerate() {
        let y = 8 * j;
        if y + 8 > photo.height {
            break;
        }
        for x in (0..=w - 8).step_by(8) {
            if !grid.inside(x + 4, y + 4) {
                continue;
            }
            let (mut sum, mut lo, mut hi) = (0u32, 255, 0);
            for k in y..y + 8 {
                for &v in &photo.pixels[k * w + x..k * w + x + 8] {
                    sum += u32::from(v);
                    lo = lo.min(v);
                    hi = hi.max(v);
                }
            }
            if hi - lo > 40 {
                continue;
            }
            for &level in &levels {
                let offset = sum as f32 / 64. - f32::from(level);
                if offset.abs() < 36. {
                    strip.samples.push(((x + 4) as f32 * 2. / w as f32 - 1., offset));
                }
            }
        }
    }
    strips
}

fn votes(strip: &[(f32, f32)], slope: f32) -> [i32; 21] {
    let mut counts = [0; 27];
    for &(x, offset) in strip {
        let k = (offset - slope * x).round() as i32 + 13;
        if let Some(c) = counts.get_mut(k as usize) {
            *c += 1;
        }
    }
    std::array::from_fn(|i| {
        counts[i] + 2 * counts[i + 1] + 3 * counts[i + 2] + 4 * counts[i + 3] + 3 * counts[i + 4] + 2 * counts[i + 5] + counts[i + 6]
    })
}

impl Light {
    pub fn estimate(photo: &GrayImage, grid: &Grid, inks: &[Ink]) -> Self {
        let strips = tiles(photo, grid, inks);
        let score = |s: i32| {
            strips.iter().step_by(2).map(|strip| votes(&strip.samples, s as f32).into_iter().max().unwrap_or_default()).sum::<i32>()
        };
        let slope = (-20i32..=20).step_by(2).max_by_key(|&s| (score(s), -s.abs())).unwrap_or_default();
        let slope = (slope - 1..=slope + 1).max_by_key(|&s| (score(s), -s.abs())).unwrap_or_default() as f32;
        // A band crosses many strips. Find the smooth path with the most support.
        let mut path = vec![[0usize; 21]; strips.len()];
        let mut prev = [0i32; 21];
        for (strip, links) in strips.iter().zip(&mut path) {
            let support = votes(&strip.samples, slope);
            prev = std::array::from_fn(|i| {
                let mut best = i32::MIN;
                for (j, &prior) in prev.iter().enumerate() {
                    let cost = prior - 3 * (i as i32 - j as i32).pow(2);
                    if cost > best {
                        best = cost;
                        links[i] = j;
                    }
                }
                best + support[i] - (i as i32 - 10).abs() / 3
            });
        }
        let mut i = (0..21).max_by_key(|&k| prev[k]).unwrap_or(10);
        let mut bands = vec![0.; path.len()];
        for j in (0..path.len()).rev() {
            bands[j] = i as f32 - 10.;
            i = path[j][i];
        }
        let mut uncertainty = bands.clone();
        let reliable = periodic(&mut bands, &strips);
        for (local, &phase) in uncertainty.iter_mut().zip(&bands) {
            // If the two exposure fits disagree, do not resolve a close
            // colour pair by trusting just one of them.
            *local = if reliable { (*local - phase).abs() } else { 10. };
        }
        Self { slope, bands, uncertainty }
    }

    pub fn correct(&self, grid: &Grid, rows: usize, i: usize, patch: &mut [u8; 128]) -> f32 {
        let u = ((i % 80) as f32 + 0.5) / 80.;
        let v = (i / 80) as f32 / rows as f32;
        let (x, y) = grid.point(u, v);
        let (_, end) = grid.point(u, v + 1. / rows as f32);
        let shift = self.slope * (2. * x / grid.width as f32 - 1.);
        let mut uncertainty = 0.;
        for (row, line) in patch.as_chunks_mut::<8>().0.iter_mut().enumerate() {
            let at = ((y + (end - y) * (row as f32 + 0.5) / 16.) / 8. - 0.5).clamp(0., (self.bands.len() - 2) as f32);
            let band = self.bands[at as usize] * (1. - at.fract()) + self.bands[at as usize + 1] * at.fract();
            uncertainty += self.uncertainty[at.round() as usize];
            let correction = (shift + band).round() as i16;
            for dot in line {
                *dot = (i16::from(*dot) - correction).clamp(0, 255) as u8;
            }
        }
        uncertainty / 16.
    }
}

// A uniform strip near a corner can fit two levels. When there is a clear
// rolling band, use its phase across the whole picture to resolve the ends.
fn periodic(bands: &mut [f32], strips: &[Strip]) -> bool {
    let power: f32 = bands.iter().map(|v| v * v).sum();
    if power < bands.len() as f32 {
        return true;
    }
    let mut best = 0.;
    let mut wave = (0., 0., 0.);
    let step = std::f32::consts::TAU / (16. * bands.len() as f32);
    for bin in 32..=2 * bands.len() {
        let frequency = bin as f32 * step;
        let (ds, dc) = frequency.sin_cos();
        let (mut s, mut c) = (0., 1.);
        let (mut ss, mut cc, mut sc, mut sy, mut cy) = (0., 0., 0., 0., 0.);
        for (&y, strip) in bands.iter().zip(strips) {
            if !strip.samples.is_empty() {
                ss += s * s;
                cc += c * c;
                sc += s * c;
                sy += s * y;
                cy += c * y;
            }
            (s, c) = (s * dc + c * ds, c * dc - s * ds);
        }
        let det = ss * cc - sc * sc;
        if det <= 1. {
            continue;
        }
        let a = (sy * cc - cy * sc) / det;
        let b = (cy * ss - sy * sc) / det;
        let explained = a * sy + b * cy;
        if explained > best {
            best = explained;
            wave = (frequency, a, b);
        }
    }
    if best > power * 0.6 {
        let (frequency, a, b) = wave;
        for (i, v) in bands.iter_mut().enumerate() {
            let (s, c) = (frequency * i as f32).sin_cos();
            *v = (s * a + c * b).clamp(-10., 10.);
        }
    }
    best > power * 0.6
}
