//! Each observation is on one edge, not necessarily at a corner.
use contract::GrayImage;

#[derive(Clone, Copy)]
pub(super) struct Edge {
    pub x: f64,
    pub y: f64,
    pub vertical: bool,
    pub side: f64,
}

pub(super) struct Border {
    pub samples: Vec<Edge>,
    pub rectangle: Option<[usize; 4]>,
}

/// Lit dots apart from the largest lit area. A speck of a few dots is noise.
const SPECK: usize = 16;

/// True when something else in the photo is lit too, like a second display. Then nobody can say which one is ours.
fn another_light(image: &GrayImage, threshold: u8) -> bool {
    // Runs of lit dots, joined with the touching runs of the row above.
    let mut parent: Vec<usize> = Vec::new();
    let mut size: Vec<usize> = Vec::new();
    fn root(parent: &mut [usize], mut i: usize) -> usize {
        while parent[i] != i {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        i
    }
    let mut above: Vec<(usize, usize, usize)> = Vec::new();
    for row in image.pixels.chunks_exact(image.width) {
        let mut runs = Vec::new();
        let (mut x, mut first) = (0, 0);
        while let Some(start) = row[x..].iter().position(|&v| v > threshold).map(|n| x + n) {
            x = row[start..].iter().position(|&v| v <= threshold).map_or(row.len(), |n| start + n);
            let id = parent.len();
            parent.push(id);
            size.push(x - start);
            while above.get(first).is_some_and(|a| a.1 < start) {
                first += 1;
            }
            // Dots that touch at a corner belong together.
            for &(_, _, other) in above[first..].iter().take_while(|a| a.0 <= x) {
                let (a, b) = (root(&mut parent, other), root(&mut parent, id));
                if a != b {
                    parent[a] = b;
                    size[b] += size[a];
                }
            }
            runs.push((start, x, id));
        }
        above = runs;
    }
    let areas = (0..parent.len()).filter(|&i| parent[i] == i && size[i] >= SPECK).count();
    areas > 1
}

pub(super) fn trace(image: &GrayImage) -> Option<Border> {
    let (w, h) = (image.width, image.height);
    if w < 640 || h < 400 || w.max(h) > 16384 || image.pixels.len() != w * h {
        return None;
    }
    let mut left = vec![w; h];
    let mut right = vec![0; h];
    let mut top = vec![h; w];
    let mut bottom = vec![0; w];
    // A closed dark surround must separate the display from the edge of the photo.
    let mut surround = Vec::new();
    for row in image.pixels.chunks_exact(w) {
        surround.extend([row[0], row[w - 1]]);
    }
    surround.extend_from_slice(&image.pixels[..w]);
    surround.extend_from_slice(&image.pixels[(h - 1) * w..]);
    let mid = surround.len() / 2;
    let dark = *surround.select_nth_unstable(mid).1;
    // Use a lower threshold when the surround has little noise.
    for v in &mut surround {
        *v = v.abs_diff(dark);
    }
    let noise = *surround.select_nth_unstable(mid).1;
    let threshold = dark.saturating_add(noise.saturating_mul(5).max(8));
    if another_light(image, threshold) {
        return None;
    }
    let mut corners = [(0, 0); 4];
    let mut best = [i32::MIN; 4];
    for (y, row) in image.pixels.chunks_exact(w).enumerate() {
        for (x, &v) in row.iter().enumerate() {
            if v <= threshold {
                continue;
            }
            if x < 2 || y < 2 || x + 2 >= w || y + 2 >= h {
                return None;
            }
            left[y] = left[y].min(x);
            right[y] = x + 1;
            top[x] = top[x].min(y);
            bottom[x] = y + 1;
        }
        if right[y] == 0 {
            continue;
        }
        let l = left[y] as i32;
        let r = right[y] as i32;
        let j = y as i32;
        for (i, s) in [-l - j, r - j, r + j, -l + j].into_iter().enumerate() {
            if s > best[i] {
                best[i] = s;
                corners[i] = (if i == 0 || i == 3 { left[y] } else { right[y] }, y);
            }
        }
    }
    let [tl, tr, br, bl] = corners;
    // Preserve the exact outline before fitting gradients. A stroke one
    // pixel inside the screen can be stronger than the border itself.
    let rectangle = (tl.0 < tr.0
        && tl.1 < bl.1
        && left[tl.1..=bl.1].iter().all(|&v| v == tl.0)
        && right[tl.1..=bl.1].iter().all(|&v| v == tr.0)
        && top[tl.0..tr.0].iter().all(|&v| v == tl.1)
        && bottom[tl.0..tr.0].iter().all(|&v| v == bl.1 + 1))
    .then_some([tl.0, tr.0, tl.1, bl.1 + 1]);
    let mut edges = Vec::new();
    // Drop the ends where an adjacent side can be mistaken for this one.
    for (vertical, side, lo, hi, values) in
        [(true, -1., tl.1, bl.1, left), (true, 1., tr.1, br.1, right), (false, -1., tl.0, tr.0, top), (false, 1., bl.0, br.0, bottom)]
    {
        if hi < lo + 300 {
            return None;
        }
        let pad = (hi - lo) / 32;
        for i in lo + pad..hi - pad {
            let a = i as f64 + 0.5;
            let boundary = *values.get(i)?;
            let extent = if vertical { w } else { h };
            if boundary < 3 || boundary + 3 >= extent {
                return None;
            }
            let at = |j: usize| f64::from(image.pixels[if vertical { i * w + j } else { j * w + i }]);
            let rise = |j: usize| side * (at(j - 1) - at(j));
            // Blur can lift the last dark pixel above threshold. Interpolate
            // the peak of the local derivative, including its two shoulders.
            let j = (boundary - 1..=boundary + 1).max_by(|&j, &k| rise(j).total_cmp(&rise(k)))?;
            let (l, c, r) = (rise(j - 1), rise(j), rise(j + 1));
            let b = j as f64 + (0.5 * (r - l) / (2. * c - l - r).max(1.)).clamp(-0.5, 0.5);
            let (x, y) = if vertical { (b, a) } else { (a, b) };
            edges.push(Edge { x, y, vertical, side });
        }
    }
    Some(Border { samples: edges, rectangle })
}

// Light spilling onto the surround measures the one-pixel blur kernel.
// At two camera pixels per dot about half the samples touch each neighbour.
pub(super) fn spread(photo: &GrayImage, edges: &[Edge]) -> f32 {
    let mut ratios = Vec::new();
    for e in edges {
        let (at, limit) = if e.vertical { (e.x.round() as usize, photo.width) } else { (e.y.round() as usize, photo.height) };
        if at < 2 || at + 2 >= limit {
            continue;
        }
        let value = |j| f32::from(photo.pixels[if e.vertical { e.y as usize * photo.width + j } else { j * photo.width + e.x as usize }]);
        let [dark, halo, lit, inner] = if e.side < 0. {
            [value(at - 2), value(at - 1), value(at), value(at + 1)]
        } else {
            [value(at + 1), value(at), value(at - 1), value(at - 2)]
        };
        if inner - dark > 24. && (lit - inner).abs() < 0.4 * (inner - dark) {
            ratios.push((halo - dark) / (inner - dark));
        }
    }
    let mid = ratios.len() / 2;
    if ratios.is_empty() {
        return 0.;
    }
    (*ratios.select_nth_unstable_by(mid, f32::total_cmp).1 * 0.5).clamp(0., 0.1)
}
