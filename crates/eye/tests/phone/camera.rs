#[path = "optics.rs"]
mod optics;
use super::{Page, pages};
use contract::GrayImage;
use std::f32::consts::TAU;

#[derive(Default, Clone, Copy, Debug)]
pub struct Shot {
    pub yaw: f32,
    pub curve: f32,
    pub moire: f32,
    pub band: f32,
    pub shade: f32,
    pub lamp: f32,
    pub cover: f32,
    pub edge: f32,
    pub cover_level: Option<u8>,
    pub noise: f32,
    pub sigma: f32,
    pub travel: f32,
    pub quality: f32,
}

fn raster(page: &Page) -> Vec<u8> {
    let mut out = vec![0; page.bytes.len() * 128];
    for (i, (&byte, &attr)) in page.bytes.iter().zip(&page.attrs).enumerate() {
        let dots = pages::glyph(page.table.picture(byte).unwrap()).unwrap();
        let (ink, paper) = match attr {
            7 => (177, 44),
            0x4f => (244, 84),
            0x31 => (60, 137),
            _ => panic!("unknown ink"),
        };
        for (y, bits) in dots.into_iter().enumerate() {
            let at = (i / 80 * 16 + y) * 640 + i % 80 * 8;
            for x in 0..8 {
                out[at + x] = if bits & (128 >> x) == 0 { paper } else { ink };
            }
        }
    }
    out
}

impl Shot {
    pub fn draw(self, page: &Page, seed: u32) -> GrayImage {
        let dots = raster(page);
        let lines = (page.rows.count() * 16) as f32;
        let (width, height) = (1600, 1120);
        let mut pixels = vec![7; width * height];
        let angle = self.yaw.to_radians();
        let mut next = pages::random(seed);
        let phase = TAU * next() as f32 / u32::MAX as f32;
        let cx = (next() % 401) as f32 - 200.;
        let cy = (next() % 241) as f32 - 120.;
        for (y, row) in pixels.chunks_exact_mut(width).enumerate() {
            let v = y as f32 + 0.5 - 560.;
            let band = self.band * (0.5 + 0.5 * (v * TAU / 157. + phase).sin()).powi(3);
            for (x, pixel) in row.iter_mut().enumerate() {
                let u = x as f32 + 0.5 - 800.;
                // Intersect the camera ray with a screen turned about its vertical axis.
                // At zero yaw a 1600 px focal length gives a 1280 by 800 lit area.
                let radial = 1. + self.curve * (u * u + v * v) / (640. * 640.);
                let depth = radial / (1. - u * radial * angle.tan() / 1600.);
                let sx = 320. + 0.5 * u * depth / angle.cos();
                let sy = lines * (0.5 + v * depth / 800.);
                if !(0.0..640.).contains(&sx) || !(0.0..lines).contains(&sy) {
                    continue;
                }
                let mut light = f32::from(dots[sy as usize * 640 + sx as usize]);
                if self.moire > 0. {
                    // The monitor grille is slightly rotated against the sensor.
                    light += self.moire * (TAU * (2.03 * sx + 0.021 * sy) + phase).sin();
                }
                light -= band + self.shade * ((u + 240.).powi(2) + (v - 100.).powi(2)) / 1024000.;
                if self.lamp > 0. {
                    let r = ((u - cx) / 78.).powi(2) + ((v - cy) / 43.).powi(2);
                    light += self.lamp * (-r).exp();
                }
                // A rounded dark edge intrudes from below the lit rectangle.
                if self.edge > 0. && (u - cx).hypot(v - (490. - self.edge)) < 90. {
                    continue;
                }
                if self.cover > 0. {
                    let r = (u - cx).hypot((v - cy) * 0.75);
                    let opacity = ((self.cover - r) / 14.).clamp(0., 1.);
                    light += opacity * (f32::from(self.cover_level.unwrap_or(38)) - light);
                }
                *pixel = light.round().clamp(0., 255.) as u8;
            }
        }
        optics::blur(&mut pixels, width, self.sigma, self.travel);
        if self.noise > 0. {
            for pixel in &mut pixels {
                let noise = self.noise * (next() as f32 / 2147483648. - 1.);
                *pixel = (f32::from(*pixel) + noise).round().clamp(0., 255.) as u8;
            }
        }
        if self.quality > 0. {
            optics::jpeg(&mut pixels, width, self.quality);
        }
        GrayImage { width, height, pixels }
    }
}
