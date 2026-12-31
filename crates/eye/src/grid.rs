//! Fit a projective map with one radial division coefficient.
use crate::{Reason, edges};
use contract::{GrayImage, Rows};

#[derive(Debug, Clone)]
pub struct Grid {
    map: [f64; 9],
    width: f64,
    height: f64,
}

impl Grid {
    pub fn find(photo: &GrayImage, rows: Rows) -> Result<Self, Reason> {
        let samples = edges::trace(photo).ok_or(Reason::Geometry)?;
        let w = photo.width as f64;
        let h = photo.height as f64;
        let mut normal = [[0.; 10]; 9];
        for e in &samples {
            let x = (e.x - w / 2.) / w;
            let y = (e.y - h / 2.) / w;
            let s = e.side;
            // On a vertical edge U = +/-1. On a horizontal edge V = +/-1.
            // Both share D = 1 + gx + hy + k(x*x + y*y).
            let mut row = [0., 0., 0., 0., 0., 0., -s * x, -s * y, -s * (x * x + y * y), s];
            let start = if e.vertical { 0 } else { 3 };
            row[start..start + 3].copy_from_slice(&[x, y, 1.]);
            for (line, &a) in normal.iter_mut().zip(&row) {
                for (v, b) in line.iter_mut().zip(row) {
                    *v += a * b;
                }
            }
        }
        let map = solve(normal).ok_or(Reason::Geometry)?;
        let grid = Self { map, width: w, height: h };
        if !grid.sound(rows) {
            return Err(Reason::Geometry);
        }
        for e in samples {
            let x = (e.x - w / 2.) / w;
            let y = (e.y - h / 2.) / w;
            let [a, b, c, d, f, j, g, l, k] = map;
            let denom = 1. + g * x + l * y + k * (x * x + y * y);
            let (num, slope) = if e.vertical { (a * x + b * y + c, a) } else { (d * x + f * y + j, f) };
            if (num - e.side * denom).abs() * w > 1.25 * slope.abs() {
                return Err(Reason::Geometry);
            }
        }
        Ok(grid)
    }

    /// Screen fractions to photo coordinates. The first pixel centre is (0.5, 0.5).
    pub fn point(&self, u: f32, v: f32) -> (f32, f32) {
        let [a, b, c, d, e, f, g, h, k] = self.map;
        let (u, v) = (2. * u as f64 - 1., 2. * v as f64 - 1.);
        let (a, b, d, e) = (a - u * g, b - u * h, d - v * g, e - v * h);
        let det = a * e - d * b;
        let x0 = ((u - c) * e - (v - f) * b) / det;
        let y0 = ((v - f) * a - (u - c) * d) / det;
        let rx = k * (u * e - v * b) / det;
        let ry = k * (v * a - u * d) / det;
        let mut x = x0;
        let mut y = y0;
        for _ in 0..5 {
            let radius = x * x + y * y;
            x = x0 + rx * radius;
            y = y0 + ry * radius;
        }
        (((x + 0.5) * self.width) as f32, (y * self.width + self.height / 2.) as f32)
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
        for (j, line) in patch.as_chunks_mut::<8>().0.iter_mut().enumerate() {
            let t = (v + (j as f32 + 0.5) / 16.) / rows.count() as f32;
            let (x, y) = self.point(u / 80., t);
            let (x1, y1) = self.point((u + 1.) / 80., t);
            for (k, dot) in line.iter_mut().enumerate() {
                let s = (k as f32 + 0.5) / 8.;
                *dot = sample(image, x + (x1 - x) * s, y + (y1 - y) * s);
            }
        }
        patch
    }
}

fn sample(image: &GrayImage, x: f32, y: f32) -> u8 {
    let x = (x - 0.5).clamp(0., (image.width - 2) as f32);
    let y = (y - 0.5).clamp(0., (image.height - 2) as f32);
    let at = y as usize * image.width + x as usize;
    let line = |i| image.pixels[i] as f32 * (1. - x.fract()) + image.pixels[i + 1] as f32 * x.fract();
    (line(at) * (1. - y.fract()) + line(at + image.width) * y.fract()).round() as u8
}

fn solve(mut a: [[f64; 10]; 9]) -> Option<[f64; 9]> {
    for i in 0..9 {
        let p = (i..9).max_by(|&j, &k| a[j][i].abs().total_cmp(&a[k][i].abs()))?;
        a.swap(i, p);
        let scale = a[i][i];
        if scale.abs() < 1e-9 {
            return None;
        }
        for x in &mut a[i] {
            *x /= scale;
        }
        let pivot = a[i];
        for (j, line) in a.iter_mut().enumerate() {
            if i != j {
                let factor = line[i];
                for (x, y) in line.iter_mut().zip(pivot) {
                    *x -= y * factor;
                }
            }
        }
    }
    Some(a.map(|line| line[9]))
}
