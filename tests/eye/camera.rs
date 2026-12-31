use super::pages::{Page, glyph, random};
use contract::GrayImage;

// Exposure with a lifted black point, leaving room for specular highlights.
const GREY: [u8; 16] = [44, 60, 122, 137, 84, 100, 123, 177, 110, 125, 188, 203, 150, 166, 228, 244];

#[derive(Default, Clone, Copy)]
pub struct Camera {
    pub tilt: f32,
    pub curve: f32,
    pub shift: i32,
    pub blur: f32,
    pub noise: f32,
    pub slope: f32,
    pub blocks: f32,
    pub moire: f32,
    pub scan: f32,
    pub band: Option<f32>,
    pub glare: Option<u8>,
    pub cursor: Option<usize>,
    pub seed: u32,
}

// Sheet indexed in screen coordinates. Tests can also draw a shop-specific font.
pub fn face(page: &Page) -> [Option<[u8; 16]>; 256] {
    std::array::from_fn(|b| page.table.picture(b as u8).and_then(glyph))
}

impl Camera {
    pub fn shoot(self, page: &Page) -> GrayImage {
        self.draw(page, &face(page))
    }

    pub fn draw(self, page: &Page, font: &[Option<[u8; 16]>; 256]) -> GrayImage {
        let h = page.rows.count() * 16;
        let mut raster = vec![0; 640 * h];
        for (i, (&b, &a)) in page.bytes.iter().zip(&page.attrs).enumerate() {
            for (y, bits) in font[b as usize].unwrap().into_iter().enumerate() {
                let start = (i / 80 * 16 + y) * 640 + i % 80 * 8;
                for x in 0..8 {
                    let dot = bits & (128 >> x) != 0 || (self.cursor == Some(i) && y >= 14);
                    raster[start + x] = GREY[if dot { a & 15 } else { a >> 4 } as usize];
                }
            }
        }
        let (width, height) = (1440, 2 * h + 160);
        let mut pixels = vec![0; width * height];
        let mut next = random(self.seed + 721);
        for y in 0..height {
            let v = y as f32 + 0.5 - height as f32 * 0.5;
            let scan = if y % 2 == 0 { self.scan } else { -self.scan };
            let band = self.band.map_or(0., |phase| (0.042 * v + phase).sin() * 8.);
            for x in 0..width {
                let u = x as f32 + 0.5 - 720. - self.shift as f32;
                let r = (u * u + v * v) / (640. * 640.);
                let z = (1. + self.curve * r) / (1. + self.tilt * (0.000065 * u - 0.000038 * v));
                let sx = (u + 0.046 * self.tilt * v) * z * 0.5 + 320.;
                let sy = (v - 0.033 * self.tilt * u) * z * 0.5 + h as f32 * 0.5;
                let at = y * width + x;
                if sx < 0. || sy < 0. || sx >= 640. || sy >= h as f32 {
                    pixels[at] = 7;
                    continue;
                }
                let mut light = raster[sy as usize * 640 + sx as usize] as f32;
                light += self.slope * u / 640. + scan + band;
                light += self.noise * (next() as f32 / 2147483648. - 1.);
                if self.moire != 0. {
                    light += self.moire * (u * 0.61 + v * 0.42).sin();
                }
                light += self.blocks * ((x / 8 * 13 + y / 8 * 17) % 5) as f32 * 0.5 - self.blocks;
                if let Some(value) = self.glare {
                    let d = ((u - 8.).powi(2) + (v - 16.).powi(2)).sqrt();
                    light = light.max(value as f32 - (d - 42.).max(0.) * 6.);
                }
                pixels[at] = light.round().clamp(0., 255.) as u8;
            }
        }
        if self.blur > 0. {
            let src = pixels.clone();
            for i in width..pixels.len() - width {
                let sum = src[i - 1] as f32 + src[i + 1] as f32 + src[i - width] as f32 + src[i + width] as f32;
                pixels[i] = (src[i] as f32 * (1. - self.blur) + sum * self.blur * 0.25).round() as u8;
            }
        }
        GrayImage { width, height, pixels }
    }
}
