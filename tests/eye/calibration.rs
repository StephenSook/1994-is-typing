use super::*;

#[test]
fn calibration_chart() {
    let mut leads = Vec::new();
    let mut dots = Vec::new();
    let mut errors = Vec::new();
    let mut weakest = Vec::new();
    let mut groups = Vec::new();
    let mut score = Score::default();
    for i in 0..24 {
        let mut p = page(shop(), Rows::R25, 820 + i);
        // Include the lower contrast inks and close backgrounds separately
        // from the chart where a full block is permitted.
        let r = if i < 12 {
            reader(&p)
        } else {
            for (j, (b, a)) in p.bytes.iter_mut().zip(&mut p.attrs).enumerate() {
                if *b == 219 || j % 3 == 0 {
                    *b = 32;
                }
                *a = [7, 8, 23, 31, 49, 55, 79][j % 7];
            }
            sccv(&p)
        };
        let photo = Camera {
            tilt: if i % 2 == 0 { -1.38 } else { 1.42 },
            curve: 0.039,
            blur: 0.31,
            noise: 6.,
            slope: if i % 3 == 1 { 8. } else { -8. },
            blocks: 3.,
            moire: 4.,
            scan: 4.,
            band: Some(0.4 * i as f32),
            seed: 3870 + i,
            ..Default::default()
        }
        .shoot(&p);
        let o = r.inspect(&photo).unwrap();
        score.check(&p, &o);
        for c in o.cells {
            leads.push(c.margin);
            dots.push(c.separation);
            errors.push(c.error);
            weakest.push(c.weakest_dot);
            groups.push(c.group);
        }
    }
    let count = errors.len();
    assert_eq!(count, 48000);
    leads.sort_unstable();
    dots.sort_by(f32::total_cmp);
    weakest.sort_by(f32::total_cmp);
    groups.sort_by(f32::total_cmp);
    println!("group 0.1% {} 1% {} 10% {}", groups[count / 1000], groups[count / 100], groups[count / 10]);
    println!("weakest dot 0.1% {} 1% {}", weakest[count / 1000], weakest[count / 100]);
    println!("lower 0.1% lead {} separation {}", leads[count / 1000], dots[count / 1000]);
    errors.sort_by(f32::total_cmp);
    println!("count {count}, 99% {} 99.9% {}", errors[count * 99 / 100], errors[count * 999 / 1000]);
    score.report("calibration");
    // Use the outer 0.1% tails, rounding outwards. Include masked samples.
    assert_eq!(errors[count * 999 / 1000].ceil(), eye::Cell::MAX_ERROR);
    assert_eq!(leads[count / 1000], eye::Cell::MIN_LEAD);
    // These were measured against the sharp letter. Against the blurred one the tails lie higher, so there is room.
    assert!(dots[count / 1000] >= eye::Cell::MIN_SEPARATION && groups[count / 1000] >= eye::Cell::MIN_GROUP);
    // A dot past the middle is refused even when it costs a good letter.
    assert_eq!(eye::Cell::MIN_DOT, 0.);
}

#[test]
fn exposure_stress() {
    for (level, blur) in [0.22, 0.4, 0.51].into_iter().enumerate() {
        let mut score = Score::default();
        let mut whole = 0;
        for (i, p) in recorded().into_iter().enumerate() {
            let k = [0.55, 1., 1.35][level];
            let sign = if i % 2 == 0 { -1. } else { 1. };
            let photo = Camera {
                tilt: sign * (0.5 + k * 1.08),
                curve: 0.05 * k,
                slope: -sign * 10. * k,
                noise: 9. * k,
                scan: 5. * k,
                blocks: 5. * k,
                moire: 6. * k,
                blur,
                seed: 30000 + 100 * level as u32 + i as u32,
                band: Some(i as f32 + 0.45),
                ..Default::default()
            }
            .shoot(&p);
            let o = sccv(&p).inspect(&photo).unwrap();
            let before = score.exact;
            score.check(&p, &o);
            whole += usize::from(score.exact == before + 2000);
        }
        println!("stress {level} whole frames {whole}");
        score.report("stress");
    }
}
