use super::*;

// The first blind run found colour errors. Keep all inputs and gates.
#[test]
fn first_blind_regression() {
    evaluate(|level, i, frame| {
        let sign = if i % 2 == 0 { 1. } else { -1. };
        Camera {
            seed: (71131 + level * 1000 + i * 6 + frame) as u32,
            tilt: sign * [0.3, 1.15, 1.7][level] + (i % 3) as f32 * 0.07,
            curve: [0.008, 0.031, 0.061][level] + (i % 4) as f32 * 0.001,
            blur: [0.06, 0.24, 0.46][level],
            noise: [2.5, 5., 11.][level],
            slope: sign * [3., 6., 12.][level],
            blocks: [1., 2.5, 6.][level],
            moire: [1.5, 3.5, 7.][level],
            scan: [1., 3., 7.][level],
            band: (level > 0).then_some(i as f32 * 0.73 + frame as f32 * 1.23),
            ..Default::default()
        }
    });
}

pub(super) fn evaluate(camera: fn(usize, usize, usize) -> Camera) {
    let mut results = Vec::new();
    for (level, name) in ["easy", "middle", "hard"].into_iter().enumerate() {
        let mut score = Score::default();
        let mut released = 0;
        let mut refused = 0;
        let mut elapsed = std::time::Duration::ZERO;
        let mut peak = elapsed;
        for (i, p) in recorded().into_iter().enumerate() {
            let mut reader = sccv(&p);
            let expected = score::expected(&p);
            let mut whole = false;
            for frame in 0..6 {
                let image = camera(level, i, frame).shoot(&p);
                match reader.inspect(&image) {
                    Ok(o) => score.check(&p, &o),
                    Err(Reason::Geometry) => {
                        score.n += 2000;
                        refused += 1;
                    }
                    Err(reason) => panic!("{reason:?}"),
                }
                let start = Instant::now();
                let result = reader.read(&image);
                let time = start.elapsed();
                peak = peak.max(time);
                elapsed += time;
                if let Ok(screen) = result {
                    assert!(frame >= 2);
                    assert_eq!(screen, expected);
                    whole = true;
                }
            }
            released += usize::from(whole);
        }
        println!("{name} whole={released}/21 geometry refusals={refused} mean={:?} max={peak:?}", elapsed / 126);
        results.push((name, score, released));
    }
    for (name, score, _) in &results {
        assert_eq!(score.n, 21 * 6 * 2000);
        score.report(name);
    }
    let (_, easy, released) = &results[0];
    assert_eq!(easy.exact, easy.n);
    assert_eq!(*released, 21);
    let (_, middle, released) = &results[1];
    assert!(middle.exact * 100 > middle.n * 98);
    assert!(*released > 21 / 2);
}
