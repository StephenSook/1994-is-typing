//! No letter may pass for another one while its picture is anything in between.
use super::*;
use crate::pages::random;

const PER_PAGE: usize = 2000;
const INK: Ink = PAIRS[0];

fn bits(rows: [u8; 16]) -> u128 {
    u128::from_be_bytes(rows)
}

/// One straight picture, two camera dots for each dot of the screen. `shade` gives the grey of one dot.
fn straight(shade: impl Fn(usize, usize) -> u8) -> contract::GrayImage {
    let (width, height) = (1440, 960);
    let mut pixels = vec![7; width * height];
    for cell in 0..PER_PAGE {
        for dot in 0..128 {
            let (x, y) = (80 + 2 * (cell % 80 * 8 + dot % 8), 80 + 2 * (cell / 80 * 16 + dot / 8));
            for line in [y, y + 1] {
                pixels[line * width + x..line * width + x + 2].fill(shade(cell, dot));
            }
        }
    }
    contract::GrayImage { width, height, pixels }
}

fn level(part: f32) -> u8 {
    (44. + part * (177. - 44.)).round() as u8
}

/// The letters of the shop's table and what they look like. Letters with the same dots count once.
fn shapes() -> (Reader, Vec<(u8, u128)>) {
    let p = page(shop(), Rows::R25, 1);
    let images = face(&p);
    let all: Vec<_> = alphabet(shop()).into_iter().map(|b| (b, bits(images[b as usize].unwrap()))).collect();
    let letters: Vec<u8> = all.iter().map(|l| l.0).collect();
    (Reader::new(p.rows, Font::spleen(shop(), &letters).unwrap(), &[INK]).unwrap(), all)
}

#[test]
fn every_pair_dot_by_dot() {
    let (r, all) = shapes();
    let mut next = random(1994);
    let mut steps = Vec::new();
    let mut pairs = 0;
    for (i, &(_, from)) in all.iter().enumerate() {
        for &(_, to) in &all[..i] {
            pairs += 1;
            let mut dots: Vec<u32> = (0..128).filter(|d| (from ^ to) >> d & 1 == 1).collect();
            let mut shape = from;
            while dots.len() > 1 {
                shape ^= 1 << dots.swap_remove(next() as usize % dots.len());
                steps.push(shape);
            }
        }
    }
    let (mut sure, mut unsure) = (0, 0);
    for page in steps.chunks(PER_PAGE) {
        let photo = straight(|cell, dot| level((page.get(cell).copied().unwrap_or(0) >> (127 - dot) & 1) as f32));
        let o = r.inspect(&photo).unwrap();
        for (cell, &shape) in o.cells.iter().zip(page) {
            match cell.byte {
                // On the way from one letter to another the picture can be exactly a third one.
                Some(b) => {
                    assert!(all.contains(&(b, shape)), "{b} was read from another shape");
                    sure += 1;
                }
                None => unsure += 1,
            }
        }
    }
    println!("{pairs} pairs, {} steps, {sure} a third letter, {unsure} not sure", steps.len());
    assert!(pairs > 20_000 && unsure > 500_000);
}

/// Only the dots that tell two letters apart get weak. That is one dot for two line drawings, and three for E and C.
#[test]
fn faint_dots_between_two_letters_are_doubt() {
    let (r, all) = shapes();
    let near: Vec<_> = all
        .iter()
        .enumerate()
        .flat_map(|(i, &a)| all[..i].iter().map(move |&b| (a, b)))
        .filter(|(a, b)| (1..=8).contains(&(a.1 ^ b.1).count_ones()))
        .collect();
    assert!(near.len() > 200 && near.len() < PER_PAGE, "{}", near.len());
    for part in [0.3, 0.4, 0.5, 0.6, 0.7] {
        let photo = straight(|cell, dot| {
            let Some(&((_, a), (_, b))) = near.get(cell) else { return 44 };
            let [a, b] = [a, b].map(|v| (v >> (127 - dot) & 1) as f32);
            level(a + (b - a) * part)
        });
        let o = r.inspect(&photo).unwrap();
        for (cell, (a, b)) in o.cells.iter().zip(&near) {
            assert_eq!(cell.byte, None, "{} and {} at {part}", a.0, b.0);
        }
    }
}

/// The program holds MAEIEIRA. With three weak dots the first E looks like a C, in every picture.
#[test]
fn a_name_with_three_faint_dots_is_not_another_name() {
    let mut p = page(shop(), Rows::R25, 1);
    p.attrs.fill(7);
    p.bytes.fill(32);
    p.bytes[..8].copy_from_slice(b"MAEIEIRA");
    let images = face(&p);
    let [e, c] = b"EC".map(|b| bits(images[b as usize].unwrap()));
    let tell = e ^ c;
    assert_eq!(tell.count_ones(), 3);
    let (mut r, _) = shapes();
    for seen in [0., 0.1, 0.2, 0.3, 0.4, 0.5] {
        for _ in 0..7 {
            let photo = straight(|cell, dot| {
                let on = |b: u128| b >> (127 - dot) & 1 == 1;
                let ink = on(bits(images[p.bytes[cell] as usize].unwrap()));
                level(if cell == 2 && on(tell) && ink { seen } else { f32::from(u8::from(ink)) })
            });
            let read = r.read(&photo);
            // Without any trace of the three dots it is a C, and no camera can say more.
            let why = read.err();
            assert!(seen == 0. || why.as_ref().is_some_and(|d| d.reason == Reason::Waiting || d.cells.contains(&(0, 2))), "{seen} {why:?}");
        }
        r.restart_count();
    }
}

/// The same in ordinary pictures, with more and more noise. Two pictures that differ only in that letter are mixed.
#[test]
fn faint_dots_in_an_ordinary_picture() {
    let mut p = page(shop(), Rows::R25, 1);
    p.attrs.fill(7);
    let (r, _) = shapes();
    let all = [0., 1., 3., 6.]
        .into_iter()
        .flat_map(|noise| [(b'E', b'C'), (b'B', b'8'), (b'S', b'5'), (b'O', b'0'), (b'I', b'1')].map(|pair| (noise, pair)));
    for (noise, (held, other)) in all {
        let draw = |p: &Page| Camera { noise, ..Camera::default() }.draw(p, &face(p));
        p.bytes.fill(held);
        let own = draw(&p);
        p.bytes.fill(other);
        let wrong = draw(&p);
        let mut line = String::new();
        for left in [0., 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5] {
            let mut photo = own.clone();
            for (a, &b) in photo.pixels.iter_mut().zip(&wrong.pixels) {
                *a = (f32::from(b) + (f32::from(*a) - f32::from(b)) * left).round() as u8;
            }
            let taken = r.inspect(&photo).unwrap().cells.iter().filter(|c| c.byte == Some(other)).count();
            line += &format!(" {left}:{taken}");
            assert!(if left == 0. { taken == p.bytes.len() } else { left < 0.2 || taken == 0 }, "{held} {other} {left} {taken}");
        }
        println!("noise {noise}, {} read as {}, part of the light that is left:{line}", held as char, other as char);
    }
}

#[test]
fn a_chart_with_letters_too_alike_is_refused() {
    let p = page(shop(), Rows::R25, 764);
    let mut chart = page(shop(), Rows::R25, 91);
    chart.attrs.fill(7);
    let letters = apart(shop());
    for (i, b) in chart.bytes.iter_mut().enumerate() {
        *b = letters[i % letters.len()];
    }
    type Letters = [Option<[u8; 16]>; 256];
    let learn = |change: &dyn Fn(&mut Letters)| {
        let mut font = face(&p);
        change(&mut font);
        let photo = Camera { noise: 1., ..Default::default() }.draw(&chart, &font);
        Font::learn(shop(), chart.rows, &photo, &chart.bytes, INK).err()
    };
    assert_eq!(learn(&|_| {}), None);
    for (a, b) in [(b'0', b'O'), (b'1', b'l'), (b'5', b'S'), (b'8', b'B')] {
        assert_eq!(learn(&|font| font[b as usize] = font[a as usize]), Some(Reason::Font));
        // One dot more is still nearly the same.
        assert_eq!(
            learn(&|font| {
                font[b as usize] = font[a as usize];
                font[b as usize].as_mut().unwrap()[0] ^= 1;
            }),
            Some(Reason::Font)
        );
    }
    // All ink, all paper, and nearly so. Only the table can say that a letter looks like that.
    for lines in [[255; 16], [0; 16]] {
        assert_eq!(learn(&|font| font[b'A' as usize] = Some(lines)), Some(Reason::Font));
        let mut nearly = lines;
        nearly[7] ^= 8;
        assert_eq!(learn(&|font| font[b'A' as usize] = Some(nearly)), Some(Reason::Font));
    }
}
