use super::{Evidence, Table, words::Words};
use contract::{BookSource, Reader};
use dbf::{Book, Dbf};

pub(super) fn read(mut source: BookSource, words: &Words, tables: &mut Vec<Table>, evidence: &mut Evidence) -> Option<()> {
    // Among the reader's supported kinds, only FoxPro here identifies the
    // code page field unambiguously. A legacy header can reserve this byte.
    for spec in &source.tables {
        if spec.reader == Reader::Dbf {
            let data = source.files.get(&spec.file)?;
            if data.first() == Some(&0xf5)
                && let Some(&mark @ 1..) = data.get(29)
            {
                evidence.marks.push(mark);
            }
        }
    }

    // The reader needs a name before it can open a book. Use its raw hex
    // columns only, so this temporary decoding cannot vote for itself.
    source.storage_table = "cp437".into();
    let folder = if source.tables.iter().all(|s| s.reader == Reader::Dbf) { Dbf::read(&source) } else { book::read_book(&source) }.ok()?;
    for table in &folder.tables {
        for col in &table.columns {
            if !matches!(col.kind.as_str(), "C" | "M" | "text" | "text-nul" | "text-len") {
                continue;
            }
            for row in table.live() {
                let hex = row.bytes.get(&col.name)?;
                let mut bytes = Vec::with_capacity(hex.len() / 2);
                for pair in hex.as_bytes().as_chunks::<2>().0 {
                    let byte = u8::from_str_radix(std::str::from_utf8(pair).ok()?, 16).ok()?;
                    if col.kind == "text-nul" && byte == 0 {
                        break;
                    }
                    bytes.push(byte);
                }
                if col.kind == "text-len" && !bytes.is_empty() {
                    let said = usize::from(bytes.remove(0)); // what stands after the text is left over
                    bytes.truncate(said);
                }
                evidence.records += words.narrow(&bytes, tables);
            }
        }
    }
    Some(())
}
