use super::*;

// Replacement after the first blind test failed. Freeze these cases
// before changing the reader. Six fresh exposures per source screen.
#[test]
fn held_out() {
    holdout::evaluate(|level, i, frame| {
        let sign = if i % 2 == 0 { -1. } else { 1. };
        Camera {
            seed: (218993 + level * 4096 + i * 17 + frame) as u32,
            tilt: sign * ([0.33, 1.18, 1.75][level] + (i % 4) as f32 * 0.045),
            curve: [0.009, 0.032, 0.062][level] + (i % 5) as f32 * 0.0012,
            blur: [0.075, 0.25, 0.47][level],
            noise: [2.7, 5.2, 11.2][level],
            slope: -sign * [3.2, 6.2, 12.2][level],
            blocks: [1.1, 2.6, 6.1][level],
            moire: [1.6, 3.6, 7.1][level],
            scan: [1.1, 3.2, 7.2][level],
            band: (level > 0).then_some(i as f32 * 1.47 + frame as f32 * 0.91),
            ..Default::default()
        }
    });
}
