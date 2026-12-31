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
        let img = Camera { shift, ..Default::default() }.shoot(&p);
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
