#![allow(clippy::unwrap_used)]
#[path = "phone/camera.rs"]
mod camera;
#[path = "../../../tests/eye/pages.rs"]
#[allow(dead_code)]
mod pages;
#[path = "../../../tests/eye/score.rs"]
mod score;

use camera::Shot;
use contract::Rows;
use eye::{Font, Ink, Observation, Reader, Reason};
use pages::Page;
use score::Score;
use text::Table;

fn chart(name: &str, rows: Rows, seed: u32) -> Page {
    let mut p = pages::page(Table::by_name(name).unwrap(), rows, seed);
    let lines = [" 0 1 8 a á ã o ó õ c ç e é ê i í u ú . , ", " O l B ã a á õ o ó ç c ê e é í i ú u , . "];
    let lines = lines.map(|s| s.chars().map(|c| p.table.byte(c).unwrap()).collect::<Vec<_>>());
    for (i, b) in p.bytes.iter_mut().enumerate() {
        let line = &lines[(i / 80) % 2];
        *b = line[(i % 80 + seed as usize) % line.len()];
    }
    p
}

fn reader(p: &Page) -> Reader {
    let inks = [Ink::new(7, 177, 44), Ink::new(0x4f, 244, 84), Ink::new(0x31, 60, 137)];
    Reader::new(p.rows, Font::spleen(p.table, &pages::alphabet(p.table)).unwrap(), &inks).unwrap()
}

#[test]
fn a_dark_cover_cannot_erase_letters() {
    let p = chart("cp860", Rows::R25, 1994);
    let mut r = reader(&p);
    let mut score = Score::default();
    for seed in 1994..1997 {
        let shot = Shot { cover: 80., noise: 2., ..Shot::default() };
        let photo = shot.draw(&p, seed);
        let o = r.inspect(&photo).unwrap();
        score.check(&p, &o);
        assert!(r.read(&photo).is_err());
    }
    score.report("dark cover");
    assert!(score.exact > score.n * 9 / 10 && score.exact < score.n);
}

#[test]
fn clear_frames_must_read_in_full() {
    for rows in [Rows::R25, Rows::R43, Rows::R50] {
        let mut score = Score::default();
        for (name, seed) in [("cp860", 731), ("cp850", 955)] {
            let p = chart(name, rows, seed);
            let mut r = reader(&p);
            for frame in 0..10 {
                let photo = Shot { noise: 2., ..Shot::default() }.draw(&p, seed + frame);
                score.check(&p, &r.inspect(&photo).unwrap());
                let result = r.read(&photo);
                if frame < 2 {
                    assert_eq!(result.unwrap_err().reason, Reason::Waiting);
                } else {
                    assert_eq!(result.unwrap(), score::expected(&p));
                }
            }
        }
        score.report(&format!("clear {}", rows.count()));
        assert_eq!(score.exact, 20 * rows.count() * 80);
    }
}

#[path = "phone/sweep.rs"]
mod sweep;

#[test]
fn fifty_rows_need_at_least_eight_hundred_pixels() {
    let p = chart("cp860", Rows::R50, 731);
    let mut photo = Shot::default().draw(&p, 731);
    let r = reader(&p);
    let bottom = (160 + 800 - 1) * photo.width;
    photo.pixels[bottom..bottom + photo.width].fill(7);
    assert_eq!(r.inspect(&photo).unwrap_err(), Reason::Geometry);
    // A dim halo can cross the border threshold but cannot restore a lost line.
    photo.pixels[bottom + 160..bottom + 1440].fill(16);
    assert_eq!(r.inspect(&photo).err(), Some(Reason::Geometry));
}

#[test]
fn a_cover_can_match_any_background() {
    for level in [44, 84, 137] {
        let mut score = Score::default();
        for seed in 2001..=2008 {
            let p = chart("cp850", Rows::R25, seed);
            let shot = Shot { cover: 80., cover_level: Some(level), noise: 2., ..Shot::default() };
            let photo = shot.draw(&p, seed);
            score.check(&p, &reader(&p).inspect(&photo).unwrap());
        }
        score.report(&format!("cover {level}"));
        assert!(score.exact > score.n * 9 / 10 && score.exact < score.n);
    }
}

#[test]
fn bands_move_across_dense_text() {
    for rows in [Rows::R43, Rows::R50] {
        let p = chart("cp860", rows, 4129);
        let mut score = Score::default();
        let mut r = reader(&p);
        let shot = Shot { band: 4., shade: 2., noise: 2., moire: 1., ..Shot::default() };
        let mut released = 0;
        for seed in [4129, 9741, 17315, 22341] {
            let photo = shot.draw(&p, seed);
            score.check(&p, &r.inspect(&photo).unwrap());
            if let Ok(page) = r.read(&photo) {
                assert_eq!(page, score::expected(&p));
                released += 1;
            }
        }
        score.report(&format!("moving bands {}", rows.count()));
        assert_eq!(score.exact, score.n);
        assert_eq!(released, 2);
    }
}

#[test]
fn a_noisy_cover_still_hides_the_text() {
    let mut score = Score::default();
    for seed in 3111..=3122 {
        let p = chart("cp860", Rows::R25, seed);
        let shot = Shot { cover: 75., cover_level: Some(44), noise: 10., ..Shot::default() };
        let photo = shot.draw(&p, seed);
        score.check(&p, &reader(&p).inspect(&photo).unwrap());
    }
    score.report("noisy cover");
    assert!(score.exact > score.n * 9 / 10 && score.exact < score.n);
}
