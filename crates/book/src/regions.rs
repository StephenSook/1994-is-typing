//! Split the raw file independently of the values a reader decoded.
use contract::Table;

pub(super) struct Regions<'a> {
    pub header: &'a [u8],
    pub records: &'a [u8],
    pub width: usize,
    pub dbf: bool,
    pub eof: bool,
}

impl<'a> Regions<'a> {
    pub fn split(table: &Table, data: &'a [u8]) -> Option<Self> {
        let dbf = matches!(table.columns.first()?.kind.as_str(), "C" | "N" | "F" | "D" | "L" | "M");
        let width = table.columns.iter().try_fold(usize::from(dbf), |sum, col| sum.checked_add(col.len as usize))?;
        let len = width.checked_mul(table.rows.len())?;
        let start = if dbf {
            if !crate::dbf::known_version(*data.first()?) {
                return None;
            }
            let start = u16::from_le_bytes(data.get(8..10)?.try_into().ok()?) as usize;
            let size = u16::from_le_bytes(data.get(10..12)?.try_into().ok()?) as usize;
            let count = u32::from_le_bytes(data.get(4..8)?.try_into().ok()?) as usize;
            if start < 33 || width != size || count != table.rows.len() {
                return None;
            }
            start
        } else {
            data.len().checked_sub(len)?
        };
        let end = start.checked_add(len)?;
        let eof = match data.get(end..)? {
            [] => false,
            [26] if dbf => true,
            _ => return None,
        };
        Some(Self { header: &data[..start], records: &data[start..end], width, dbf, eof })
    }

    pub fn record(&self, index: usize) -> &[u8] {
        let start = index * self.width;
        &self.records[start..start + self.width]
    }
}
