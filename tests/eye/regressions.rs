use super::*;

#[test]
fn brightness_drift_does_not_change_the_attribute() {
    let p = recorded().remove(18);
    let mut score = Score::default();
    for slope in [-15., 15.] {
        let img = Camera { slope, noise: 3., ..Default::default() }.shoot(&p);
        score.check(&p, &sccv(&p).inspect(&img).unwrap());
    }
    score.report("exposure");
}

#[test]
fn learn_from_a_known_program_page() {
    let pages = recorded();
    let p = &pages[18];
    let inks = sccv_inks();
    let img = Camera { noise: 2., seed: 142, ..Default::default() }.shoot(p);
    let known = screen::Screen::from_parts(&p.bytes, &p.attrs, p.rows, (0, 0), &p.table).unwrap();
    assert!(Font::learn_screen(shop(), &img, &known, &PAIRS).is_err());
    assert!(Font::learn_screen(Table::by_name("cp850").unwrap(), &img, &known, &inks).is_err());
    let font = Font::learn_screen(shop(), &img, &known, &inks).unwrap();
    let r = Reader::new(p.rows, font, &inks).unwrap();
    let target = &pages[1];
    let o = r.inspect(&Camera::default().shoot(target)).unwrap();
    let mut score = Score::default();
    score.check(target, &o);
    score.report("from program");
    assert_eq!(score.letters, 2000);
}

#[test]
fn reflection_the_same_grey_as_ink() {
    let mut p = page(shop(), Rows::R25, 134);
    p.attrs.fill(7);
    let img = Camera { glare: Some(177), ..Default::default() }.shoot(&p);
    let o = reader(&p).inspect(&img).unwrap();
    let mut score = Score::default();
    score.check(&p, &o);
    score.report("reflection");
    assert!(score.exact > 1800);
    for row in 11..=13 {
        for col in 38..=42 {
            assert!(o.cells[row * 80 + col].byte.is_none());
        }
    }
}

#[test]
fn blur_with_close_backgrounds() {
    let p = recorded().remove(14);
    let mut score = Score::default();
    for blur in [0.18, 0.32] {
        let img = Camera { blur, tilt: 0.3, band: Some(0.7), ..Default::default() }.shoot(&p);
        score.check(&p, &sccv(&p).inspect(&img).unwrap());
    }
    score.report("blur");
    assert!(score.letters > 2000);
}

#[test]
fn motion_after_an_uncertain_frame() {
    let p = recorded().remove(3);
    let mut r = sccv(&p);
    let mut score = Score::default();
    for (shift, reason) in [(0, Reason::Uncertain), (-6, Reason::Moved)] {
        let img = Camera { shift, glare: Some(222), ..Default::default() }.shoot(&p);
        score.check(&p, &r.inspect(&img).unwrap());
        assert_eq!(r.read(&img).unwrap_err().reason, reason);
    }
    score.report("moving sccv");
}

#[test]
fn blue_block_and_blue_space_are_indistinguishable() {
    let mut p = page(shop(), Rows::R25, 281);
    p.bytes[0] = 219;
    p.attrs[0] = 49;
    p.bytes[1] = 32;
    p.attrs[1] = 23;
    let r = Reader::new(p.rows, Font::spleen(shop(), &alphabet(shop())).unwrap(), &sccv_inks()).unwrap();
    let o = r.inspect(&Camera::default().shoot(&p)).unwrap();
    let mut score = Score::default();
    score.check(&p, &o);
    score.report("block alias");
    for c in &o.cells[..2] {
        assert_eq!(c.byte, None);
        assert!(c.candidates.contains(&32) && c.candidates.contains(&219));
    }
}

#[test]
fn strong_curve_tracks_the_dot_grid() {
    let p = recorded().remove(6);
    for tilt in [-1.63, 1.72] {
        let camera = Camera {
            tilt,
            curve: 0.052,
            noise: 8.,
            blur: 0.38,
            slope: 9.,
            blocks: 4.,
            moire: 5.,
            scan: 5.,
            band: Some(1.),
            ..Default::default()
        };
        let grid = eye::Grid::find(&camera.shoot(&p), p.rows).unwrap();
        let mut worst = 0f32;
        for i in 0..=40 {
            for j in 0..=25 {
                let (x, y) = grid.point(i as f32 / 40., j as f32 / 25.);
                let (u, v) = (x - 720., y - 480.);
                let z = (1. + camera.curve * (u * u + v * v) / 409600.) / (1. + tilt * (0.000065 * u - 0.000038 * v));
                worst = worst.max(((u + 0.046 * tilt * v) * z - 32. * (i as f32 - 20.)).abs());
                worst = worst.max(((v - 0.033 * tilt * u) * z - 32. * (j as f32 - 12.5)).abs());
            }
        }
        println!("worst grid error {worst}");
        assert!(worst < 0.5);
    }
}

#[test]
fn impossible_outline_stops() {
    let p = recorded().remove(0);
    let mut image = Camera::default().shoot(&p);
    for row in image.pixels.chunks_exact_mut(image.width).skip(200).take(240) {
        row[..200].fill(7);
    }
    assert_eq!(sccv(&p).inspect(&image).unwrap_err(), Reason::Geometry);
}

#[path = "visibility.rs"]
mod visibility;
