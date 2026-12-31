use crate::Cell;

pub(crate) fn mask(cells: &mut [Cell], reflections: Vec<usize>) {
    // Include adjacent cells, even if a letter in the halo matches.
    let mut mask = vec![false; cells.len()];
    // A cover spoils the rim while its centre can look like paper.
    // Separate the rim from ordinary frame noise. Every bad cell still
    // fails its own match, even when it does not cast doubt on neighbours.
    let mut errors: Vec<_> = cells.iter().map(|c| c.error).collect();
    let noise = *errors.select_nth_unstable_by(cells.len() / 2, f32::total_cmp).1;
    let rim = (0..cells.len()).filter(|&i| cells[i].error > Cell::MAX_ERROR && cells[i].error > 2. * noise);
    for i in reflections.into_iter().chain(rim) {
        for row in (i / 80).saturating_sub(1)..=(i / 80 + 1).min(cells.len() / 80 - 1) {
            for col in (i % 80).saturating_sub(1)..=(i % 80 + 1).min(79) {
                mask[row * 80 + col] = true;
            }
        }
    }
    // Even a reflection with a flat centre the colour of ink has a
    // fading rim. Keep only cells reachable from outside that rim.
    if mask.contains(&true) {
        for row in (0..cells.len()).step_by(80) {
            bridge(cells, &mut mask, row..row + 80, 1);
        }
        for col in 0..80 {
            bridge(cells, &mut mask, col..cells.len(), 80);
        }
        let mut outside = vec![false; cells.len()];
        let mut stack: Vec<_> = (0..cells.len()).filter(|&i| i < 80 || i >= cells.len() - 80 || matches!(i % 80, 0 | 79)).collect();
        while let Some(i) = stack.pop() {
            if mask[i] || outside[i] {
                continue;
            }
            outside[i] = true;
            if i >= 80 {
                stack.push(i - 80);
            }
            if i + 80 < cells.len() {
                stack.push(i + 80);
            }
            if i % 80 > 0 {
                stack.push(i - 1);
            }
            if i % 80 < 79 {
                stack.push(i + 1);
            }
        }
        for (cell, visible) in cells.iter_mut().zip(outside) {
            if !visible {
                cell.byte = None;
                cell.attribute = None;
                cell.hidden = None;
                cell.candidates.clear();
            }
        }
    }
}

// A rim can disappear over a real space. Do not trust a run of flat
// cells between two damaged areas on the same row or column. A single
// surviving accent between them can also look like a complete glyph.
fn bridge(cells: &[Cell], mask: &mut [bool], line: std::ops::Range<usize>, stride: usize) {
    let mut start = None;
    let end = line.end;
    for i in line.step_by(stride) {
        if mask[i] {
            if let Some(j) = start {
                for k in (j..i).step_by(stride) {
                    mask[k] = true;
                }
            }
            start = Some(i + stride);
        } else if start == Some(i) && i + stride < end && mask[i + stride] {
            mask[i] = true;
        } else if cells[i].hidden.is_none()
            || start.is_some_and(|j| (cells[i].attribute, cells[i].hidden) != (cells[j].attribute, cells[j].hidden))
        {
            start = None;
        }
    }
}
