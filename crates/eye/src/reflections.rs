use crate::Cell;

pub(crate) fn mask(cells: &mut [Cell], reflections: Vec<usize>) {
    // Reflections fade at the rim. Include adjacent cells, even if a
    // letter in the halo happens to match a template.
    let mut mask = vec![false; cells.len()];
    for i in reflections {
        for row in (i / 80).saturating_sub(1)..=(i / 80 + 1).min(cells.len() / 80 - 1) {
            for col in (i % 80).saturating_sub(1)..=(i % 80 + 1).min(79) {
                mask[row * 80 + col] = true;
            }
        }
    }
    // Even a reflection with a flat centre the colour of ink has a
    // fading rim. Keep only cells reachable from outside that rim.
    if mask.contains(&true) {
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
