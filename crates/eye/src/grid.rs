//! Fit a projective map with one radial coefficient.
use crate::{Reason, edges};
use contract::{GrayImage, Rows};

#[derive(Debug, Clone)]
pub struct Grid {
    pub(super) map: [f64; 9],
    pub(super) width: f64,
    pub(super) height: f64,
    pub(super) blur: f32,
}

impl Grid {
    pub fn find(photo: &GrayImage, rows: Rows) -> Result<Self, Reason> {
        let samples = edges::trace(photo).ok_or(Reason::Geometry)?;
        let w = photo.width as f64;
        let h = photo.height as f64;
        let mut grid =
            Self { map: [2., 0., 0., 0., 2. * w / h, 0., 0., 0., 0.], width: w, height: h, blur: edges::spread(photo, &samples) };
        grid.fit(&samples, photo, rows).ok_or(Reason::Geometry)?;
        if !grid.sound(rows) {
            return Err(Reason::Geometry);
        }
        Ok(grid)
    }

    /// Screen fractions to photo coordinates. The first pixel centre is (0.5, 0.5).
    pub fn point(&self, u: f32, v: f32) -> (f32, f32) {
        let [a, b, c, d, e, f, g, h, k] = self.map;
        let (u, v) = (2. * u as f64 - 1., 2. * v as f64 - 1.);
        let mut scale = 1.;
        let mut x = 0.;
        let mut y = 0.;
        for _ in 0..7 {
            let (a, b, d, e) = (a * scale - u * g, b * scale - u * h, d * scale - v * g, e * scale - v * h);
            let det = a * e - d * b;
            x = ((u - c) * e - (v - f) * b) / det;
            y = ((v - f) * a - (u - c) * d) / det;
            scale = 1. + k * (x * x + y * y);
        }
        (((x + 0.5) * self.width) as f32, (y * self.width + self.height / 2.) as f32)
    }

    pub(super) fn inside(&self, x: usize, y: usize) -> bool {
        let [a, b, c, d, e, f, g, h, k] = self.map;
        let x = x as f64 / self.width - 0.5;
        let y = (y as f64 - self.height / 2.) / self.width;
        let r = 1. + k * (x * x + y * y);
        let limit = 0.98 * (1. + g * x + h * y);
        ((a * x + b * y) * r + c).abs() < limit && ((d * x + e * y) * r + f).abs() < limit
    }

    fn sound(&self, rows: Rows) -> bool {
        for i in 0..=4 {
            for j in 0..=4 {
                let (u, v) = (i as f32 / 4., j as f32 / 4.);
                let (x, y) = self.point(u, v);
                let (right, dy) = self.point(u + 0.001, v);
                let (dx, down) = self.point(u, v + 0.001);
                if !(x >= 1.
                    && y >= 1.
                    && x < self.width as f32 - 1.
                    && y < self.height as f32 - 1.
                    && right - x >= 0.64
                    && down - y >= rows.count() as f32 * 0.016
                    && (dy - y).abs() < (right - x) * 0.5
                    && (dx - x).abs() < (down - y) * 0.5)
                {
                    return false;
                }
            }
        }
        true
    }

    pub(crate) fn moved(&self, other: &Self) -> bool {
        self.width != other.width
            || self.height != other.height
            || [0., 0.5, 1.].into_iter().any(|x| {
                [0., 0.5, 1.].into_iter().any(|y| {
                    let (a, b) = self.point(x, y);
                    let (c, d) = other.point(x, y);
                    (a - c).hypot(b - d) > 0.75
                })
            })
    }

    pub(crate) fn patch(&self, image: &GrayImage, rows: Rows, i: usize) -> [u8; 128] {
        let u = (i % 80) as f32;
        let v = (i / 80) as f32;
        let mut patch = [0; 128];
        let height = (self.point(u / 80., (v + 1.) / rows.count() as f32).1 - self.point(u / 80., v / rows.count() as f32).1) / 16.;
        for (j, line) in patch.as_chunks_mut::<8>().0.iter_mut().enumerate() {
            let t = (v + (j as f32 + 0.5) / 16.) / rows.count() as f32;
            let (x, y) = self.point(u / 80., t);
            let (x1, y1) = self.point((u + 1.) / 80., t);
            for (k, dot) in line.iter_mut().enumerate() {
                let s = (k as f32 + 0.5) / 8.;
                *dot = sample(image, x + (x1 - x) * s, y + (y1 - y) * s, (x1 - x) / 8., height, self.blur);
            }
        }
        patch
    }
}

fn sample(image: &GrayImage, x: f32, y: f32, width: f32, height: f32, blur: f32) -> u8 {
    let x = (x - 0.5).clamp(0., (image.width - 2) as f32);
    let y = (y - 0.5).clamp(0., (image.height - 2) as f32);
    let at = y as usize * image.width + x as usize;
    // On a sharp exposure the nearest pixel lies inside the dot. Mixing
    // a neighbouring stroke into it causes errors even without noise.
    if blur < 1. / 64. {
        return image.pixels[at + usize::from(x.fract() >= 0.5) + image.width * usize::from(y.fract() >= 0.5)];
    }
    // Share the weight when both centres fall well inside the dot.
    // This reduces alternating scan lines without mixing adjacent dots.
    let weight = |v: f32, pitch: f32| (0.5 + (v.fract() - 0.5) * (3. - pitch).max(0.)).clamp(0., 1.);
    let (wx, wy) = (weight(x, width), weight(y, height));
    let line = |i| image.pixels[i] as f32 * (1. - wx) + image.pixels[i + 1] as f32 * wx;
    (line(at) * (1. - wy) + line(at + image.width) * wy).round() as u8
}
