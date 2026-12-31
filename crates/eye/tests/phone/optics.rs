// The dark border is wider than either kernel.
pub fn blur(pixels: &mut [u8], width: usize, sigma: f32, travel: f32) {
    let mut pass = |stride: usize, weights: &[f32]| {
        let source = pixels.to_vec();
        let norm = weights[0] + 2. * weights[1..].iter().sum::<f32>();
        let pad = stride * (weights.len() - 1);
        for i in pad..source.len() - pad {
            let mut sum = weights[0] * f32::from(source[i]);
            for (j, w) in weights.iter().enumerate().skip(1) {
                sum += w * (f32::from(source[i - j * stride]) + f32::from(source[i + j * stride]));
            }
            pixels[i] = (sum / norm).round() as u8;
        }
    };
    if sigma > 0. {
        let weights: Vec<_> = (0..=(3. * sigma).ceil() as usize).map(|i| (-0.5 * (i as f32 / sigma).powi(2)).exp()).collect();
        pass(1, &weights);
        pass(width, &weights);
    }
    if travel > 0. {
        // A horizontal sweep centred on the shutter midpoint, including fractional pixels.
        let mut weights = vec![0.; (travel / 2.).ceil() as usize + 1];
        for i in 0..32 {
            let x = (i as f32 + 0.5) * travel / 64.;
            weights[x as usize] += 1. - x.fract();
            weights[x as usize + 1] += x.fract();
        }
        weights[0] *= 2.;
        pass(1, &weights);
    }
}

type Block = [[f32; 8]; 8];

// Apply one cosine transform and transpose for the other axis.
fn pass(block: &Block, basis: &Block) -> Block {
    std::array::from_fn(|u| std::array::from_fn(|y| (0..8).map(|x| basis[u][x] * block[y][x]).sum()))
}

// Only the lossy steps of grey JPEG matter here. No file encoder is needed.
pub fn jpeg(pixels: &mut [u8], width: usize, quality: f32) {
    let scale = if quality < 50. { 50. / quality } else { 2. - quality / 50. };
    let steps = [
        [16, 11, 10, 16, 24, 40, 51, 61],
        [12, 12, 14, 19, 26, 58, 60, 55],
        [14, 13, 16, 24, 40, 57, 69, 56],
        [14, 17, 22, 29, 51, 87, 80, 62],
        [18, 22, 37, 58, 68, 109, 103, 77],
        [24, 35, 55, 64, 81, 104, 113, 92],
        [49, 64, 78, 87, 103, 121, 120, 101],
        [72, 92, 95, 98, 112, 100, 103, 99],
    ]
    .map(|row| row.map(|v| (v as f32 * scale).round().clamp(1., 255.)));
    let basis: Block = std::array::from_fn(|u| {
        std::array::from_fn(|x| {
            let angle = std::f32::consts::PI * ((2 * x + 1) * u) as f32 / 16.;
            if u == 0 { 1. / 8f32.sqrt() } else { 0.5 * angle.cos() }
        })
    });
    let inverse = std::array::from_fn(|y| std::array::from_fn(|x| basis[x][y]));
    for rows in pixels.chunks_exact_mut(8 * width) {
        for start in (0..width).step_by(8) {
            let input = std::array::from_fn(|y| std::array::from_fn(|x| f32::from(rows[y * width + start + x]) - 128.));
            let mut freq = pass(&pass(&input, &basis), &basis);
            for (v, q) in freq.iter_mut().flatten().zip(steps.iter().flatten()) {
                *v = (*v / q).round() * q;
            }
            for (y, row) in pass(&pass(&freq, &inverse), &inverse).iter().enumerate() {
                for (x, v) in row.iter().enumerate() {
                    rows[y * width + start + x] = (v + 128.).round().clamp(0., 255.) as u8;
                }
            }
        }
    }
}
