use super::*;

fn measure(kind: &str, rows: Rows, strength: f32, shot: Shot) -> Score {
    let mut score = Score::default();
    let mut refused = 0;
    for (name, seed) in [("cp860", 731), ("cp850", 955)] {
        let p = chart(name, rows, seed);
        let photo = shot.draw(&p, seed);
        match reader(&p).inspect(&photo) {
            Ok(o) => score.check(&p, &o),
            Err(Reason::Geometry) => {
                score.n += p.bytes.len();
                refused += 1;
            }
            Err(reason) => panic!("{kind} {reason:?}"),
        }
    }
    assert_eq!(score.n, 2 * rows.count() * 80);
    println!("| {kind} | {strength} | {} | {} | {} | {refused} |", score.exact, score.n - score.exact - score.wrong, score.wrong);
    score
}

#[test]
fn phone_sweep() {
    let mut wrong = 0;
    let mut empty = vec![];
    let mut run = |kind, rows, levels: &[f32], make: fn(f32) -> Shot| {
        let mut doubts = 0;
        for (i, &strength) in levels.iter().enumerate() {
            let score = measure(kind, rows, strength, make(strength));
            wrong += score.wrong;
            doubts += score.n - score.exact - score.wrong;
            if i == 0 && kind != "Cover" {
                assert_eq!(score.exact, score.n, "{kind} at {strength}");
            }
            if i == 0 && score.exact < score.n * 9 / 10 {
                empty.push(kind);
            }
        }
        assert!(doubts > 0, "{kind} never challenged the reader");
    };
    let plain = Rows::R25;
    run("Yaw", plain, &[5., -15., -25., 25.], |yaw| Shot { yaw, ..Shot::default() });
    run("Barrel", plain, &[0.025, 0.09, 0.16], |curve| Shot { curve, ..Shot::default() });
    run("Moire", plain, &[3., 10., 24.], |moire| Shot { moire, ..Shot::default() });
    run("Band", plain, &[6., 18., 38.], |band| Shot { band, ..Shot::default() });
    run("Shade", plain, &[8., 24., 46.], |shade| Shot { shade, ..Shot::default() });
    run("Lamp", plain, &[6., 55., 245.], |lamp| Shot { lamp, ..Shot::default() });
    run("Focus", plain, &[0.35, 0.65, 1.2], |sigma| Shot { sigma, ..Shot::default() });
    run("Motion", plain, &[0.25, 1., 4.], |travel| Shot { travel, ..Shot::default() });
    run("Noise", plain, &[4., 12., 24.], |noise| Shot { noise, ..Shot::default() });
    run("JPEG", plain, &[95., 75., 30.], |quality| Shot { quality, ..Shot::default() });
    run("Cover", plain, &[16., 48., 96.], |cover| Shot { cover, ..Shot::default() });
    run("Edge", plain, &[0., 12., 90.], |edge| Shot { edge, ..Shot::default() });
    for (name, rows) in [("Mix 25", plain), ("Mix 43", Rows::R43), ("Mix 50", Rows::R50)] {
        run(name, rows, &[0., 0.25, 0.5, 1.], |s| Shot {
            yaw: -23. * s,
            curve: 0.07 * s,
            band: 14. * s,
            shade: 12. * s,
            sigma: 0.55 * s,
            moire: 8. * s,
            lamp: 36. * s,
            noise: 6. * s,
            travel: 0.7 * s,
            quality: 100. - 24. * s,
            ..Shot::default()
        });
    }
    assert_eq!(wrong, 0);
    assert!(empty.is_empty(), "low coverage at mild strength: {empty:?}");
}
