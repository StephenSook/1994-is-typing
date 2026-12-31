//! Fit a projective map with one radial coefficient.
use crate::{Reason, edges};
use contract::{GrayImage, Rows};

#[derive(Debug, Clone)]
pub struct Grid {
    pub(super) map: [f64; 9],
    pub(super) width: f64,
    pub(super) height: f64,
    pub(super) blur: f32,
    average: bool,
}

impl Grid {
    pub fn find(photo: &GrayImage, rows: Rows) -> Result<Self, Reason> {
        let edges::Border { samples, rectangle } = edges::trace(photo).ok_or(Reason::Geometry)?;
        let w = photo.width as f64;
        let h = photo.height as f64;
        let mut grid = Self {
            map: [2., 0., 0., 0., 2. * w / h, 0., 0., 0., 0.],
            width: w,
            height: h,
            blur: edges::spread(photo, &samples),
            average: false,
        };
        grid.fit(&samples, photo, rows).ok_or(Reason::Geometry)?;
        if !rectangle.is_some_and(|bounds| grid.pixel_aligned(bounds, rows)) && !grid.sound(rows) {
            return Err(Reason::Geometry);
        }
        Ok(grid)
    }

    // At exactly one pixel per dot a tiny fit error or rounding in
    // point() can put the pitch below one. Measure the spans in whole
    // pixels only when every sample on each side agrees on its boundary.
    fn pixel_aligned(&mut self, bounds: [usize; 4], rows: Rows) -> bool {
        let [left, right, top, bottom] = bounds.map(|v| v as f64);
        if self.blur >= 1. / 64. {
            return false;
        }
        let (w, h) = (right - left, bottom - top);
        if left < 1. || top < 1. || right >= self.width - 1. || bottom >= self.height - 1. || w < 640. || h < (rows.count() * 16) as f64 {
            return false;
        }
        // Light spilling into the surround must not buy an extra pixel.
        // The fit from the strokes and edge gradients must agree too.
        for u in [0., 0.5, 1.] {
            for v in [0., 0.5, 1.] {
                let (x, y) = self.point(u, v);
                if x.round() != (left + w * f64::from(u)).round() as f32 || y.round() != (top + h * f64::from(v)).round() as f32 {
                    return false;
                }
            }
        }
        // Only pool sensor samples when each dot fills a whole 2 by 2 square.
        self.average = w == 1280. && h == (rows.count() * 32) as f64;
        let x = (self.width - left - right) / w;
        let y = (self.height - top - bottom) / h;
        self.map = [2. * self.width / w, 0., x, 0., 2. * self.width / h, y, 0., 0., 0.];
        true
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
                *dot = sample(image, x + (x1 - x) * s, y + (y1 - y) * s, (x1 - x) / 8., height, self.blur, self.average);
            }
        }
        patch
    }
}

fn sample(image: &GrayImage, x: f32, y: f32, width: f32, height: f32, blur: f32, average: bool) -> u8 {
    let x = (x - 0.5).clamp(0., (image.width - 2) as f32);
    let y = (y - 0.5).clamp(0., (image.height - 2) as f32);
    let at = y as usize * image.width + x as usize;
    if average {
        // One bright noise spike can mimic clipping. Keep sharp changes
        // intact if the spread could span two calibrated ink levels.
        let square = [image.pixels[at], image.pixels[at + 1], image.pixels[at + image.width], image.pixels[at + image.width + 1]];
        let lo = square.into_iter().min().unwrap_or_default();
        let hi = square.into_iter().max().unwrap_or_default();
        if hi - lo < 32 {
            return ((square.into_iter().map(u16::from).sum::<u16>() + 2) / 4) as u8;
        }
    }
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
