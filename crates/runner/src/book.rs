//! The files of one shop: how they lie in the store, on the disk of the machine, and in a frozen copy.

use check::Files;
use std::{collections::BTreeMap, fmt, fs, io, path::Path};

/// `functions/shared/src/copy.ts` has the same limits, and refuses what is above them.
const MOST_FILES: usize = 512;
pub const MOST_BYTES: usize = 32 * 1024 * 1024;
const FIRST_LINE: usize = 64 * 1024;

#[derive(Debug)]
pub enum BookError {
    /// The stored copy is not one. Nothing of it may be used.
    Damaged(&'static str),
    /// The old program changed or lost a file of its own. The name is of the program, never of the shop.
    OwnFile(String),
    /// Something in the folder that is no plain file, or has a name that DOS cannot have.
    Strange,
    Disk(io::Error),
}
impl fmt::Display for BookError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Damaged(why) => write!(f, "the stored copy is damaged: {why}"),
            Self::OwnFile(name) => write!(f, "the program changed its own file {name}"),
            Self::Strange => f.write_str("the folder holds something that is no plain file"),
            Self::Disk(e) => write!(f, "the disk: {}", e.kind()),
        }
    }
}
impl std::error::Error for BookError {}
impl From<io::Error> for BookError {
    fn from(e: io::Error) -> Self {
        Self::Disk(e)
    }
}

fn dos_part(part: &str, most: usize) -> bool {
    (1..=most).contains(&part.len())
        && part.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b"_$~!#%&@^{}()'-".contains(&b))
}
fn dos_name(name: &str) -> bool {
    match name.split_once('.') {
        Some((base, end)) => dos_part(base, 8) && dos_part(end, 3),
        None => dos_part(name, 8),
    }
}

/// The object in the store: one line of JSON, `[["CVBCLIEN.DBF",4334],...]` in the order of the names, then the bytes.
pub fn pack(files: &Files) -> Vec<u8> {
    let list: Vec<(&str, usize)> = files.iter().map(|(name, bytes)| (name.as_str(), bytes.len())).collect();
    let mut out = serde_json::to_vec(&list).unwrap_or_default();
    out.push(b'\n');
    files.values().for_each(|bytes| out.extend(bytes));
    out
}

pub fn unpack(object: &[u8]) -> Result<Files, BookError> {
    let line = object.iter().take(FIRST_LINE).position(|b| *b == b'\n').ok_or(BookError::Damaged("no first line"))?;
    let list: Vec<(String, usize)> = serde_json::from_slice(&object[..line]).map_err(|_| BookError::Damaged("no list of files"))?;
    if list.is_empty() || list.len() > MOST_FILES {
        return Err(BookError::Damaged("no list of files"));
    }
    let mut rest = &object[line + 1..];
    if rest.len() > MOST_BYTES {
        return Err(BookError::Damaged("too large"));
    }
    let mut files = Files::new();
    for (name, size) in list {
        if !dos_name(&name) {
            return Err(BookError::Damaged("not a file name of DOS"));
        }
        if files.last_key_value().is_some_and(|(before, _)| *before >= name) {
            return Err(BookError::Damaged("the names are not in order"));
        }
        let (bytes, after) = rest.split_at_checked(size).ok_or(BookError::Damaged("cut short"))?;
        files.insert(name, bytes.to_vec());
        rest = after;
    }
    if rest.is_empty() { Ok(files) } else { Err(BookError::Damaged("more bytes than files")) }
}

/// The book, only when it is the one with this hash.
pub fn unpack_known(object: &[u8], sha: &str) -> Result<Files, BookError> {
    let files = unpack(object)?;
    if check::book_sha(&files) == sha { Ok(files) } else { Err(BookError::Damaged("another book")) }
}

/// Every plain file of a folder. Names go to capitals, the way DOS sees them.
pub fn read_folder(folder: &Path) -> Result<Files, BookError> {
    let mut files = Files::new();
    let mut total = 0;
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry.file_name().to_str().map(str::to_ascii_uppercase).filter(|n| dos_name(n)).ok_or(BookError::Strange)?;
        // `file_type` does not follow a link, so a link can never lead out of the folder.
        if !entry.file_type()?.is_file() || files.len() == MOST_FILES {
            return Err(BookError::Strange);
        }
        total += entry.metadata()?.len() as usize;
        if total > MOST_BYTES {
            return Err(BookError::Strange);
        }
        if files.insert(name, fs::read(entry.path())?).is_some() {
            return Err(BookError::Strange);
        }
    }
    Ok(files)
}

/// A fresh folder with the program's own files and this book. Nothing of an earlier try stays.
pub fn lay_out(folder: &Path, fixed: &Files, book: &Files) -> Result<(), BookError> {
    match fs::remove_dir_all(folder) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.into()),
        _ => fs::create_dir_all(folder)?,
    }
    for (name, bytes) in fixed.iter().chain(book) {
        if !dos_name(name) {
            return Err(BookError::Strange);
        }
        fs::write(folder.join(name), bytes)?;
    }
    Ok(())
}

/// The old program runs as another user than we do. It gets this folder and nothing else.
pub fn give_to(folder: &Path, user: u32) -> io::Result<()> {
    use std::os::unix::fs::chown;
    for entry in fs::read_dir(folder)? {
        chown(entry?.path(), Some(user), Some(user))?;
    }
    chown(folder, Some(user), Some(user))
}

/// The book as it lies in the folder now. The caller has seen that the emulator holds none of its files open.
pub fn freeze(folder: &Path, fixed: &Files) -> Result<Files, BookError> {
    let mut found: BTreeMap<_, _> = read_folder(folder)?;
    for (name, bytes) in fixed {
        if found.remove(name).as_ref() != Some(bytes) {
            return Err(BookError::OwnFile(name.clone()));
        }
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files(list: &[(&str, &[u8])]) -> Files {
        list.iter().map(|(n, b)| ((*n).to_owned(), b.to_vec())).collect()
    }
    fn folder(name: &str) -> std::path::PathBuf {
        let at = std::env::temp_dir().join(format!("runner-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&at);
        at
    }

    #[test]
    fn a_copy_comes_back_the_same_and_has_the_form_of_the_checker() {
        let book = files(&[("B.DBF", b"two\nlines"), ("A.NTX", b""), ("C", &[0, 255])]);
        let object = pack(&book);
        assert!(object.starts_with(b"[[\"A.NTX\",0],[\"B.DBF\",9],[\"C\",2]]\ntwo\nlines"), "the text that copy.ts reads");
        assert_eq!(unpack(&object).unwrap(), book);
        assert_eq!(unpack_known(&object, &check::book_sha(&book)).unwrap(), book);
        assert!(matches!(unpack_known(&object, &"0".repeat(64)), Err(BookError::Damaged("another book"))));
    }

    #[test]
    fn a_damaged_copy_is_never_loaded() {
        for bad in [
            &b""[..],
            b"no line",
            b"[]\n",
            b"{}\n",
            b"[[\"A\",2]]\nx",
            b"[[\"A\",1]]\nxy",
            b"[[\"B\",1],[\"A\",1]]\nxy",
            b"[[\"A\",1],[\"A\",1]]\nxy",
            b"[[\"../A\",1]]\nx",
            b"[[\"a\",1]]\nx",
            b"[[\"A.\",1]]\nx",
            b"[[\"TOOLONGNAME\",1]]\nx",
            b"[[\"A\",-1]]\n",
            b"[[\"A\",18446744073709551615]]\nx",
        ] {
            assert!(matches!(unpack(bad), Err(BookError::Damaged(_))), "{}", String::from_utf8_lossy(bad));
        }
    }

    #[test]
    fn nothing_of_an_earlier_try_stays() {
        let at = folder("fresh");
        let (fixed, book) = (files(&[("P.EXE", b"program")]), files(&[("A.DBF", b"1")]));
        lay_out(&at, &fixed, &files(&[("LEFT.TMP", b"half a sale")])).unwrap();
        lay_out(&at, &fixed, &book).unwrap();
        assert_eq!(freeze(&at, &fixed).unwrap(), book);
        fs::write(at.join("new.dbf"), b"2").unwrap();
        assert_eq!(
            freeze(&at, &fixed).unwrap(),
            files(&[("A.DBF", b"1"), ("NEW.DBF", b"2")]),
            "a file that the program made belongs to the book"
        );
        fs::remove_dir_all(at).unwrap();
    }

    #[test]
    fn a_changed_program_or_a_link_stops_the_freeze() {
        let at = folder("strange");
        let fixed = files(&[("P.EXE", b"program")]);
        lay_out(&at, &fixed, &Files::new()).unwrap();
        fs::write(at.join("P.EXE"), b"pr0gram").unwrap();
        assert!(matches!(freeze(&at, &fixed), Err(BookError::OwnFile(n)) if n == "P.EXE"));
        fs::remove_file(at.join("P.EXE")).unwrap();
        assert!(matches!(freeze(&at, &fixed), Err(BookError::OwnFile(_))));
        lay_out(&at, &fixed, &Files::new()).unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("/etc/hosts", at.join("LINK.DBF")).unwrap();
            assert!(matches!(freeze(&at, &fixed), Err(BookError::Strange)));
            fs::remove_file(at.join("LINK.DBF")).unwrap();
        }
        fs::create_dir(at.join("SUB")).unwrap();
        assert!(matches!(freeze(&at, &fixed), Err(BookError::Strange)));
        fs::remove_dir_all(at).unwrap();
    }
}
