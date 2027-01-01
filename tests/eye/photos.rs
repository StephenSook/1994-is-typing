#![allow(clippy::unwrap_used)]
mod camera;
mod pages;

use camera::{Camera, face};
use contract::{GrayImage, Rows};
use eye::{Font, Ink, Observation, Reader, Reason};
use pages::{Page, alphabet, apart, page, recorded};
use std::time::Instant;
use text::Table;

const PAIRS: [Ink; 3] = [Ink::new(7, 177, 44), Ink::new(0x4f, 244, 84), Ink::new(0x31, 60, 137)];

fn shop() -> Table {
    Table::by_name("cp860").unwrap()
}
fn reader(p: &Page) -> Reader {
    Reader::new(p.rows, Font::spleen(p.table, &alphabet(p.table)).unwrap(), &PAIRS).unwrap()
}

fn sccv(p: &Page) -> Reader {
    let inks = sccv_inks();
    // A full block in blue would have exactly the same pixels as a blue space.
    let letters: Vec<_> = alphabet(p.table).into_iter().filter(|&b| p.table.picture(b) != Some('█')).collect();
    Reader::new(p.rows, Font::spleen(p.table, &letters).unwrap(), &inks).unwrap()
}

fn sccv_inks() -> Vec<Ink> {
    let mut inks = PAIRS.to_vec();
    inks.extend([Ink::new(8, 110, 44), Ink::new(23, 177, 60), Ink::new(31, 244, 60), Ink::new(55, 177, 137)]);
    inks
}

mod score;
use score::Score;

#[test]
fn straight_photo_all_2000_cells() {
    let mut score = Score::default();
    let mut elapsed = std::time::Duration::ZERO;
    for seed in 1..=20 {
        let p = page(shop(), Rows::R25, seed);
        let r = reader(&p);
        let photo = Camera { seed, noise: 2., slope: 2., ..Default::default() }.shoot(&p);
        let start = Instant::now();
        let o = r.inspect(&photo).unwrap();
        elapsed += start.elapsed();
        score.check(&p, &o);
    }
    score.report("clear");
    assert_eq!(score.exact, 20 * 2000);
    println!("clear mean per frame {:?}", elapsed / 20);
}

#[test]
fn recorded_sccv() {
    let mut score = Score::default();
    let mut elapsed = std::time::Duration::ZERO;
    for p in recorded() {
        let mut r = sccv(&p);
        let photo = Camera::default().shoot(&p);
        let start = Instant::now();
        let o = r.inspect(&photo).unwrap();
        elapsed += start.elapsed();
        score.check(&p, &o);
        assert_eq!(r.read(&photo).unwrap_err().reason, Reason::Waiting);
        for seed in 1..=2 {
            let next = Camera { seed, noise: 1., ..Default::default() }.shoot(&p);
            let result = r.read(&next);
            if seed == 1 {
                assert_eq!(result.unwrap_err().reason, Reason::Waiting);
            } else {
                assert_eq!(result.unwrap(), score::expected(&p));
            }
        }
    }
    score.report("sccv");
    assert_eq!(score.letters, 21 * 2000);
    assert_eq!(score.exact, 21 * 2000);
    println!("sccv mean per frame {:?}", elapsed / 21);
}

#[test]
fn tilted_photo() {
    let p = recorded().remove(17);
    let mut score = Score::default();
    for curve in [0., 0.024] {
        let img =
            Camera { tilt: 1., curve, noise: 2., blur: 0.12, slope: 2., blocks: 1., moire: 2., scan: 2., ..Default::default() }.shoot(&p);
        let o = sccv(&p).inspect(&img).unwrap();
        for (x, y) in [(0., 0.), (0.5, 0.5), (1., 1.), (0.17, 0.83), (0.95, 0.24)] {
            let (u, v) = o.grid.point(x, y);
            let (u, v) = (u - 720., v - 480.);
            let z = (1. + curve * (u * u + v * v) / 409600.) / (1. + 0.000065 * u - 0.000038 * v);
            assert!(((u + 0.046 * v) * z - 1280. * (x - 0.5)).abs() < 0.8);
            assert!(((v - 0.033 * u) * z - 800. * (y - 0.5)).abs() < 0.8);
        }
        score.check(&p, &o);
    }
    score.report("tilted");
    assert!(score.letters > 3200);
}

#[test]
fn eye_uses_the_shop_table() {
    let mut score = Score::default();
    let mut tied = 0;
    assert_eq!(Table::names().count(), 24);
    for (i, name) in Table::names().enumerate() {
        let p = page(Table::by_name(name).unwrap(), Rows::R25, i as u32 + 1234);
        let o = reader(&p).inspect(&Camera { noise: 3., seed: i as u32, ..Default::default() }.shoot(&p)).unwrap();
        score.check(&p, &o);
        // Derive the only valid answer for every dot pattern from the source font.
        let images = face(&p);
        let mut groups = std::collections::HashMap::<_, Vec<u8>>::new();
        for byte in alphabet(p.table) {
            groups.entry(images[byte as usize].unwrap()).or_default().push(byte);
        }
        for (k, c) in o.cells.iter().enumerate() {
            let expected = &groups[&images[p.bytes[k] as usize].unwrap()];
            assert_eq!(&c.candidates, expected, "{name} {k}");
            if expected.len() == 1 {
                assert_eq!((c.byte, c.attribute), (Some(p.bytes[k]), Some(score::visible(p.table, p.bytes[k], p.attrs[k]).1)));
            } else {
                tied += 1;
                assert_eq!((c.byte, c.attribute, c.margin), (None, None, 0));
            }
        }
        assert!(o.cells.iter().filter(|c| c.byte.is_some_and(|b| b >= 128)).count() > 50, "{name}");
    }
    score.report("tables");
    assert!(tied > 0);
    assert_eq!(score.exact + tied, 48000);
}

#[test]
fn portuguese_letters() {
    for (table, tilde) in [("cp860", 0x84), ("cp850", 0xc6)] {
        let mut p = page(Table::by_name(table).unwrap(), Rows::R25, 58);
        for (i, c) in "ãçáó".chars().enumerate() {
            p.bytes[i] = p.table.byte(c).unwrap();
        }
        let mut r = reader(&p);
        let mut score = Score::default();
        for seed in 0..3 {
            let img = Camera { seed, noise: 2., ..Default::default() }.shoot(&p);
            score.check(&p, &r.inspect(&img).unwrap());
            let result = r.read(&img);
            if seed < 2 {
                assert_eq!(result.unwrap_err().reason, Reason::Waiting);
            } else {
                let screen = result.unwrap();
                assert_eq!(screen.byte_at(0, 0), Some(tilde));
                assert!(screen.row_text(0).unwrap().starts_with("ãçáó"));
                assert_eq!(screen, score::expected(&p));
            }
        }
        score.report(table);
    }
}

#[test]
fn rows_43_and_50() {
    for rows in [Rows::R43, Rows::R50] {
        let p = page(shop(), rows, 432);
        let mut score = Score::default();
        score.check(&p, &reader(&p).inspect(&Camera::default().shoot(&p)).unwrap());
        assert_eq!(score.exact, 80 * rows.count());
        for seed in 433..=451 {
            let p = page(shop(), rows, seed);
            let photo = Camera { noise: 2., slope: 2., seed, ..Default::default() }.shoot(&p);
            score.check(&p, &reader(&p).inspect(&photo).unwrap());
        }
        score.report(&format!("{} rows", rows.count()));
        assert_eq!(score.exact, 20 * 80 * rows.count());
    }
}

#[test]
fn cropped_screen_is_refused() {
    let p = page(shop(), Rows::R25, 98);
    let mut r = reader(&p);
    let mut score = Score::default();
    for shift in [-96, 110] {
        let photo = Camera { shift, ..Default::default() }.shoot(&p);
        assert_eq!(r.read(&photo).unwrap_err().reason, Reason::Geometry);
        score.n += 2000;
    }
    score.report("cropped");
    for width in [0, usize::MAX, 1440] {
        assert!(r.inspect(&GrayImage { width, height: 960, pixels: vec![] }).is_err());
    }
}

#[test]
fn moved_between_frames_is_refused() {
    let p = page(shop(), Rows::R25, 16);
    let mut r = reader(&p);
    let mut score = Score::default();
    for shift in [0, 0, 5, 5, 5, 5] {
        let photo = Camera { shift, ..Default::default() }.shoot(&p);
        score.check(&p, &r.inspect(&photo).unwrap());
        let answer = r.read(&photo);
        match score.n {
            6000 => assert_eq!(answer.unwrap_err().reason, Reason::Moved),
            12000 => assert!(answer.is_ok()),
            _ => assert_eq!(answer.unwrap_err().reason, Reason::Waiting),
        }
    }
    score.report("movement");
}

#[test]
fn flicker_needs_equal_frames() {
    let mut p = page(shop(), Rows::R25, 75);
    p.attrs.fill(7);
    p.bytes[0] = b'A';
    let mut r = Reader::new(p.rows, Font::spleen(shop(), &alphabet(shop())).unwrap(), &PAIRS[..1]).unwrap();
    let mut score = Score::default();
    for (i, b) in b"AABBB".iter().enumerate() {
        p.bytes[0] = *b;
        let photo = Camera { band: Some(i as f32), noise: 1., seed: i as u32, ..Default::default() }.shoot(&p);
        score.check(&p, &r.inspect(&photo).unwrap());
        let result = r.read(&photo);
        if i < 4 {
            assert!(result.is_err());
        } else {
            assert_eq!(result.unwrap().byte_at(0, 0), Some(b'B'));
        }
    }
    let cursor = Camera { cursor: Some(0), ..Default::default() }.shoot(&p);
    score.check(&p, &r.inspect(&cursor).unwrap());
    assert!(r.read(&cursor).unwrap_err().cells.contains(&(0, 0)));
    let after = Camera::default().shoot(&p);
    score.check(&p, &r.inspect(&after).unwrap());
    assert!(r.read(&after).is_err());
    score.report("bands and cursor");
}

#[test]
fn glare_is_doubt_not_a_guess() {
    let p = page(shop(), Rows::R25, 158);
    let mut score = Score::default();
    let plain = Camera::default().shoot(&p);
    for value in [255, 222, 177] {
        let img = Camera { glare: Some(value), ..Default::default() }.shoot(&p);
        let mut r = reader(&p);
        let o = r.inspect(&img).unwrap();
        score.check(&p, &o);
        let err = r.read(&img).unwrap_err();
        assert!(o.cells.iter().filter(|c| c.attribute.is_some()).count() > 1800);
        // On this straight view the maker knows every pixel the spot changed.
        for (i, (a, b)) in plain.pixels.iter().zip(&img.pixels).enumerate() {
            if a != b {
                let row = (i / img.width - 80) / 32;
                let col = (i % img.width - 80) / 16;
                assert_eq!(o.cells[row * 80 + col].byte, None, "{value} {row} {col}");
            }
        }
        for row in 11..=13 {
            for col in 38..=42 {
                assert!(err.cells.contains(&(row, col)));
                assert!(o.cells[row as usize * 80 + col as usize].byte.is_none());
            }
        }
    }
    score.report("glare");
    assert!(score.exact > 3600);
}

#[test]
fn look_alikes_are_doubt() {
    // A chart with two letters of the same dots is refused, see pairs.rs. In a drawn font they stay, and are never sure.
    let pairs = [(b'0', b'O'), (b'1', b'l'), (b'1', b'I'), (b'5', b'S'), (b'8', b'B'), (39, 96)];
    let mut p = page(shop(), Rows::R25, 764);
    let mut font = face(&p);
    for &(a, b) in &pairs {
        font[b as usize] = font[a as usize];
    }
    font[b'X' as usize] = Some([0x5a; 16]);
    // Calibration uses known labels and a different layout from the test.
    let learn = |letters: &[u8]| {
        let mut chart = page(shop(), Rows::R25, 91);
        chart.attrs.fill(7);
        for (i, b) in chart.bytes.iter_mut().enumerate() {
            *b = letters[i % letters.len()];
        }
        let known = Camera { noise: 2., ..Default::default() }.draw(&chart, &font);
        Font::learn(shop(), chart.rows, &known, &chart.bytes, PAIRS[0])
    };
    // No picture can tell these letters apart, so the chart that holds both is refused.
    let all = apart(shop());
    assert_eq!(learn(&all).err(), Some(Reason::Font));
    let one_each: Vec<u8> = all.iter().copied().filter(|b| pairs.iter().all(|p| p.1 != *b)).collect();
    let mut r = Reader::new(p.rows, learn(&one_each).unwrap(), &PAIRS).unwrap();
    for b in &mut p.bytes {
        if !one_each.contains(b) {
            *b = b'0';
        }
    }
    p.bytes[6] = b'X';
    let photo = Camera::default().draw(&p, &font);
    let o = r.inspect(&photo).unwrap();
    let mut score = Score::default();
    score.check(&p, &o);
    score.report("learned");
    assert_eq!(o.cells[6].byte, Some(b'X'));
    assert!(score.exact > 1700);
    // A letter that the chart does not have is doubt, not its neighbour.
    for (i, b) in b"OlISB".iter().copied().enumerate() {
        p.bytes[i] = b;
    }
    let real = face(&p);
    let o = r.inspect(&Camera::default().draw(&p, &real)).unwrap();
    for (i, cell) in o.cells[..5].iter().enumerate() {
        assert_eq!(cell.byte, None, "{i}");
    }
    assert!(r.read(&photo).is_err());
}

#[test]
fn former_holdout_tuning() {
    let mut counts = [0; 5];
    let mut score = Score::default();
    for (i, p) in recorded().into_iter().enumerate() {
        let photo = Camera {
            seed: 9041 + i as u32,
            tilt: if i % 2 == 0 { -1.45 } else { 1.65 },
            curve: 0.044,
            blur: 0.37,
            noise: 8.,
            slope: 9.,
            blocks: 4.,
            moire: 5.,
            scan: 5.,
            band: Some(i as f32),
            ..Default::default()
        }
        .shoot(&p);
        match sccv(&p).inspect(&photo) {
            Ok(o) => {
                for c in &o.cells {
                    if c.byte.is_none() {
                        counts[0] += 1;
                        counts[1] += usize::from(c.candidates.is_empty());
                        counts[2] += usize::from(c.margin < eye::Cell::MIN_LEAD);
                        counts[3] += usize::from(c.error > eye::Cell::MAX_ERROR);
                        counts[4] += usize::from(c.separation < eye::Cell::MIN_SEPARATION);
                    }
                }
                let previous = score.wrong;
                score.check(&p, &o);
                if score.wrong > previous {
                    println!("{} wrong={}", p.name, score.wrong - previous);
                }
            }
            Err(reason) => {
                println!("{} refused {reason:?}", p.name);
                score.n += 2000;
            }
        }
    }
    println!("doubt, masked, lead, RMS, separation {counts:?}");
    score.report("tuning");
    assert!(score.exact > 41000);
}

mod regressions;

mod blind;
mod calibration;
mod displays;
mod holdout;
mod pairs;
