use super::{Rows, Screen};
use sha2::{Digest, Sha256};

impl Screen {
    /// Supply both the mapped box positions and the map's masked cells
    /// (clocks, etc.). Guessing them again from the live page could hide
    /// a changed prompt. Each mask is (row, column, length) on one row.
    ///
    /// SHA-256 over row-major Unicode values, four bytes each, little endian.
    /// Zero marks a masked cell. The table draws byte zero as a space.
    pub fn print(&self, masked: &[(u8, u8, u8)]) -> [u8; 32] {
        let mut values: Vec<_> = self.cells.iter().map(|c| u32::from(c.picture)).collect();
        for &(row, col, len) in masked {
            let start = usize::from(col);
            if usize::from(row) >= self.rows.count() || start >= Rows::COLS {
                continue;
            }
            let base = usize::from(row) * Rows::COLS;
            let end = (start + usize::from(len)).min(Rows::COLS);
            values[base + start..base + end].fill(0);
        }
        let mut hash = Sha256::new();
        for value in values {
            hash.update(value.to_le_bytes());
        }
        hash.finalize().into()
    }

    /// Compare every visible character, including spaces, without a mask.
    pub fn same_words(&self, other: &Self) -> bool {
        self.cells.iter().map(|c| c.picture).eq(other.cells.iter().map(|c| c.picture))
    }

    /// Row-major coordinates of changed bytes, pictures or attributes,
    /// including added or removed rows. Cursor movement is separate.
    pub fn changed_cells(&self, other: &Self) -> Vec<(u8, u8)> {
        (0..self.cells.len().max(other.cells.len()))
            .filter(|&i| self.cells.get(i) != other.cells.get(i))
            .map(|i| ((i / Rows::COLS) as u8, (i % Rows::COLS) as u8))
            .collect()
    }
}

/// Compare at least two successive samples, including the cursor. A menu
/// can change selection by changing only a colour.
pub fn still(samples: &[Screen]) -> bool {
    samples.len() >= 2 && samples.windows(2).all(|pair| pair[0] == pair[1])
}
