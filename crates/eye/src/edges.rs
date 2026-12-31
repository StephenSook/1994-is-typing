//! Each observation is on one edge, not necessarily at a corner.
use contract::GrayImage;

#[derive(Clone, Copy)]
pub(super) struct Edge {
    pub x: f64,
    pub y: f64,
    pub vertical: bool,
    pub side: f64,
}

pub(super) fn trace(image: &GrayImage) -> Option<Vec<Edge>> {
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
    let threshold = surround.select_nth_unstable(mid).1.saturating_add(16);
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
            let b = *values.get(i)? as f64;
            let (x, y) = if vertical { (b, a) } else { (a, b) };
            edges.push(Edge { x, y, vertical, side });
        }
    }
    Some(edges)
}
