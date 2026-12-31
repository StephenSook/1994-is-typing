use crate::{Rows, ScreenError};

/// Video and keyboard offsets in the 0040 BIOS data area. Ring offsets are
/// reported as read. The keyboard writer must check them before using them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BiosScreen {
    pub mode: u8,
    pub columns: u16,
    pub rows: Rows,
    pub active_page: u8,
    pub cursor: (u8, u8),
    pub page_start: u16,
    pub video_segment: u16,
    pub ring_start: u16,
    pub ring_end: u16,
    pub head: u16,
    pub tail: u16,
}

impl BiosScreen {
    pub fn read(bytes: &[u8]) -> Result<Self, ScreenError> {
        super::check_size(bytes.len(), 256, 1)?;
        let word = |i: usize| u16::from_le_bytes([bytes[i], bytes[i + 1]]);
        let mode = bytes[0x49];
        let active_page = bytes[0x62];
        // The eight cursor words end at 0x5f. A larger page would read
        // unrelated BIOS state. The contract has no separate page error.
        let video_segment = match (mode, active_page) {
            (2 | 3, 0..=7) => 0xb800,
            (7, 0..=7) => 0xb000,
            _ => return Err(ScreenError::UnknownMode { mode: mode.into() }),
        };
        let columns = word(0x4a);
        let height = usize::from(bytes[0x84]) + 1;
        let rows = Rows::from_count(height)
            .filter(|_| usize::from(columns) == Rows::COLS)
            .ok_or(ScreenError::OddSize { rows: height as u32, cols: columns.into() })?;
        let pos = 0x50 + 2 * usize::from(active_page);
        Ok(Self {
            mode,
            columns,
            rows,
            active_page,
            video_segment,
            cursor: (bytes[pos + 1], bytes[pos]),
            page_start: word(0x4e),
            ring_start: word(0x80),
            ring_end: word(0x82),
            head: word(0x1a),
            tail: word(0x1c),
        })
    }
}
