use super::*;
#[test]
fn hidden_colours_are_marked_before_comparison() {
    let mut p = page(shop(), Rows::R25, 854);
    p.bytes.fill(b'A');
    p.attrs.fill(7);
    p.bytes[..4].copy_from_slice(&[0, 32, 255, 219]);
    let mut r = Reader::new(
        p.rows,
        Font::spleen(shop(), &[0, 32, 255, 219, b'A']).unwrap(),
        &[PAIRS[0], Ink::new(8, 110, 44), Ink::new(23, 177, 60)],
    )
    .unwrap();
    for (i, bg) in [7, 23, 7, 23, 7].into_iter().enumerate() {
        p.attrs[0] = if i % 2 == 0 { 7 } else { 8 };
        p.attrs[1] = if i == 0 { 23 } else { 7 };
        p.attrs[3] = bg;
        let result = r.read_with_visibility(&Camera { seed: i as u32, noise: 1., ..Default::default() }.shoot(&p));
        if i < 3 {
            assert_eq!(result.unwrap_err().reason, Reason::Waiting);
        } else {
            let release = result.unwrap();
            assert_eq!(release.screen, score::expected(&p));
            assert_eq!(release.hidden_foreground, [(0, 0), (0, 1), (0, 2)]);
            assert_eq!(release.hidden_background, [(0, 3)]);
        }
    }
}

#[test]
fn equal_grey_different_visible_colours_stop() {
    let mut p = page(shop(), Rows::R25, 71);
    p.bytes.fill(32);
    p.attrs.fill(7);
    let r = Reader::new(p.rows, Font::spleen(shop(), &[32, b'A']).unwrap(), &[PAIRS[0], Ink::new(23, 177, 44)]).unwrap();
    let o = r.inspect(&Camera::default().shoot(&p)).unwrap();
    assert!(o.cells.iter().all(|c| c.attribute.is_none()));
}

#[test]
fn distinguishing_dots_must_be_clean() {
    let mut p = page(shop(), Rows::R25, 281);
    p.attrs.fill(7);
    let mut pictures = face(&p);
    for (dots, grey) in [(1u8, 97), (3, 97), (7, 97), (1, 102), (3, 102), (7, 102)] {
        let mut b = pictures[65].unwrap();
        b[1] = dots;
        pictures[66] = Some(b);
        for (i, byte) in p.bytes.iter_mut().enumerate() {
            *byte = 65 + (i % 2) as u8;
        }
        let chart = Camera::default().draw(&p, &pictures);
        let learned = Font::learn(shop(), p.rows, &chart, &p.bytes, PAIRS[0]);
        if dots == 1 {
            assert_eq!(learned.err(), Some(Reason::Font), "one dot is too few");
            continue;
        }
        let r = Reader::new(p.rows, learned.unwrap(), &PAIRS[..1]).unwrap();
        let mut photo = Camera::default().draw(&p, &pictures);
        // Dim just the distinctive dots of B past the midpoint towards A.
        for y in 82..84 {
            let i = y * photo.width + 112;
            photo.pixels[i - 2 * dots.count_ones() as usize..i].fill(grey);
        }
        let o = r.inspect(&photo).unwrap();
        let mut score = Score::default();
        score.check(&p, &o);
        score.report("smudge");
        assert_eq!(o.cells[1].byte, None);
        assert_eq!(score.exact, 1999);
    }
}

#[test]
fn grey_match_keeps_the_runner_up() {
    let mut p = page(shop(), Rows::R25, 551);
    p.attrs.fill(49);
    p.bytes.fill(b'A');
    let font = Font::spleen(shop(), b"AB").unwrap();
    let r = Reader::new(p.rows, font, &PAIRS[2..]).unwrap();
    let mut photo = Camera::default().shoot(&p);
    let dots = face(&p)[65].unwrap();
    // One bad dot cannot turn A into B. It is doubt, and B must still count in the lead.
    for y in 80..82 {
        let at = y * photo.width + 80;
        photo.pixels[at..at + 2].fill(if dots[0] & 128 == 0 { 95 } else { 102 });
    }
    let o = r.inspect(&photo).unwrap();
    let c = &o.cells[0];
    assert_eq!(c.byte, None);
    assert!(c.candidates.contains(&b'A') && c.candidates.contains(&b'B'));
    assert!(c.margin > 0 && c.margin < 100, "{c:?}");
}

#[test]
fn hidden_ink_order_cannot_hide_a_faint_dot() {
    let mut p = page(shop(), Rows::R25, 912);
    p.bytes.fill(32);
    p.bytes[0] = b'.';
    p.attrs.fill(8);
    let mut pictures = face(&p);
    let mut dot = [0; 16];
    dot[4] = 192;
    pictures[46] = Some(dot);
    let weak = Ink::new(8, 110, 44);
    let chart = Camera::default().draw(&p, &pictures);
    let mut photo = chart.clone();
    for y in 88..90 {
        let i = y * photo.width + 80;
        photo.pixels[i..i + 4].fill(70);
    }
    for inks in [[PAIRS[0], weak], [weak, PAIRS[0]]] {
        let font = Font::learn(shop(), p.rows, &chart, &p.bytes, weak).unwrap();
        let r = Reader::new(p.rows, font, &inks).unwrap();
        let o = r.inspect(&photo).unwrap();
        let mut score = Score::default();
        score.check(&p, &o);
        score.report("faint dot");
        assert_eq!(o.cells[0].byte, None);
        assert_eq!(score.exact, 1999);
    }
}
