use crate::{Grid, edges::Edge};
use contract::{GrayImage, Rows};

impl Grid {
    // Map a photo point to one axis of the undistorted text grid.
    fn project(&self, e: Edge) -> (f64, [f64; 9]) {
        let x = (e.x - self.width / 2.) / self.width;
        let y = (e.y - self.height / 2.) / self.width;
        let r = x * x + y * y;
        let i = if e.vertical { 0 } else { 3 };
        let m = self.map;
        let scale = 1. + m[8] * r;
        let line = m[i] * x + m[i + 1] * y;
        let denom = 1. + m[6] * x + m[7] * y;
        let value = (line * scale + m[i + 2]) / denom;
        let mut gradient = [0., 0., 0., 0., 0., 0., -value * x, -value * y, line * r];
        gradient[i..i + 3].copy_from_slice(&[x * scale, y * scale, 1.]);
        (value, gradient.map(|v| v / denom))
    }

    pub(super) fn fit(&mut self, border: &[Edge], photo: &GrayImage, rows: Rows) -> Option<()> {
        let mut text = Vec::new();
        for pass in 0..6 {
            if pass == 4 {
                text = self.transitions(photo, rows);
            }
            let mut normal = [[0.; 10]; 9];
            for (i, &e) in border.iter().chain(&text).enumerate() {
                let (value, gradient) = self.project(e);
                let error = e.side - value;
                let pixels = error * self.width / self.map[if e.vertical { 0 } else { 4 }];
                let weight = if pass < 2 { 1. } else { 1. / (1. + pixels * pixels) };
                // Keep many strokes of one letter from dominating the border.
                let weight = if i < border.len() { weight } else { weight * 0.35 };
                for (line, a) in normal.iter_mut().zip(gradient) {
                    for (v, b) in line.iter_mut().zip(gradient) {
                        *v += weight * a * b;
                    }
                    line[9] += weight * a * error;
                }
            }
            for (a, delta) in self.map.iter_mut().zip(solve(normal)?) {
                *a += delta;
            }
        }
        let mut outliers = 0;
        for &e in border {
            let pixels = ((self.project(e).0 - e.side) * self.width / self.map[if e.vertical { 0 } else { 4 }]).abs();
            if pixels > 1.25 {
                outliers += 1;
            }
        }
        (outliers * 50 < border.len()).then_some(())
    }

    // A strong step inside the display must fall between two dots.
    // Assign only nearby boundaries after the four sides have settled.
    fn transitions(&self, photo: &GrayImage, rows: Rows) -> Vec<Edge> {
        let mut steps = Vec::new();
        let w = photo.width;
        for y in (2..photo.height - 2).step_by(3) {
            for x in (2..w - 2).step_by(3) {
                let i = y * w + x;
                for (vertical, stride, count) in [(true, 1, 640), (false, w, rows.count() * 16)] {
                    if photo.pixels[i].abs_diff(photo.pixels[i - stride]) < 48 {
                        continue;
                    }
                    let mut e = Edge {
                        x: x as f64 + if vertical { 0. } else { 0.5 },
                        y: y as f64 + if vertical { 0.5 } else { 0. },
                        vertical,
                        side: 0.,
                    };
                    let v = self.project(e).0;
                    let dots = count as f64 / 2.;
                    e.side = (v * dots).round() / dots;
                    if e.side.abs() < 1. && (v - e.side).abs() * dots < 0.36 {
                        steps.push(e);
                    }
                }
            }
        }
        steps
    }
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
