//! The keyboard and the screen of the old computer, both as places in its memory. The rules come from docs/spikes/2a.md.

use contract::{NamedKey, Rows};
use screen::{BiosScreen, Screen, ScreenError};
use std::{fmt, io};
use text::Table;

/// The memory of the old computer. The emulator serves it on this machine only.
pub trait Memory {
    fn read(&mut self, at: u32, size: usize) -> io::Result<Vec<u8>>;
    /// Writes only while the memory still holds `was`, which is as long as `now`. False: it had changed, and nothing was written.
    fn swap(&mut self, at: u32, was: &[u8], now: &[u8]) -> io::Result<bool>;
}

#[derive(Debug)]
pub enum OldError {
    /// A picture, or a size of text that we do not read. Normal while a program starts.
    Screen(ScreenError),
    /// The program takes no keys, or its ring is not where every BIOS has it.
    Ring(&'static str),
    /// No key gives this letter.
    Letter,
    Emulator(io::Error),
}
impl fmt::Display for OldError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Screen(_) => f.write_str("not a text screen that we read"),
            Self::Ring(why) => f.write_str(why),
            Self::Letter => f.write_str("a letter without a key"),
            Self::Emulator(e) => write!(f, "the emulator does not answer: {}", e.kind()),
        }
    }
}
impl std::error::Error for OldError {}
impl From<io::Error> for OldError {
    fn from(e: io::Error) -> Self {
        Self::Emulator(e)
    }
}
impl From<ScreenError> for OldError {
    fn from(e: ScreenError) -> Self {
        Self::Screen(e)
    }
}

/// One look: the bytes for the page, and the screen for the driver.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Frame {
    pub rows: Rows,
    pub cells: Vec<u8>,
    pub colours: Vec<u8>,
    /// Row, column.
    pub cursor: (u8, u8),
}
impl Frame {
    pub fn screen(&self, table: &Table) -> Result<Screen, ScreenError> {
        Screen::from_parts(&self.cells, &self.colours, self.rows, self.cursor, table)
    }
}

const BIOS: u32 = 0x400;
pub fn look(old: &mut impl Memory) -> Result<Frame, OldError> {
    let bios = BiosScreen::read(&old.read(BIOS, 256)?)?;
    let at = u32::from(bios.video_segment) * 16 + u32::from(bios.page_start);
    let raw = old.read(at, bios.rows.count() * Rows::COLS * 2)?;
    let (cells, colours) = raw.as_chunks::<2>().0.iter().map(|&[letter, colour]| (letter, colour)).unzip();
    Ok(Frame { rows: bios.rows, cells, colours, cursor: bios.cursor })
}

/// Scan code and letter, as the BIOS puts them into the ring.
pub type Code = (u8, u8);

pub fn named(key: NamedKey) -> Code {
    use NamedKey::*;
    match key {
        Enter => (0x1C, 13),
        Esc => (0x01, 27),
        Tab => (0x0F, 9),
        BackTab => (0x0F, 0),
        Backspace => (0x0E, 8),
        Insert => (0x52, 0),
        Delete => (0x53, 0),
        Home => (0x47, 0),
        End => (0x4F, 0),
        PageUp => (0x49, 0),
        PageDown => (0x51, 0),
        Up => (0x48, 0),
        Down => (0x50, 0),
        Left => (0x4B, 0),
        Right => (0x4D, 0),
        F1 => (0x3B, 0),
        F2 => (0x3C, 0),
        F3 => (0x3D, 0),
        F4 => (0x3E, 0),
        F5 => (0x3F, 0),
        F6 => (0x40, 0),
        F7 => (0x41, 0),
        F8 => (0x42, 0),
        F9 => (0x43, 0),
        F10 => (0x44, 0),
        CtrlW => (0x11, 23),
        CtrlEnter => (0x1C, 10),
        CtrlEnd => (0x75, 0),
    }
}

/// The key of a US keyboard for a letter below 127. A letter above has none and goes with 0 (rule 7).
fn scan(byte: u8) -> u8 {
    const PLAIN: [(u8, &[u8]); 4] = [(0x02, b"1234567890-="), (0x10, b"qwertyuiop[]"), (0x1E, b"asdfghjkl;'`"), (0x2B, b"\\zxcvbnm,./")];
    const SHIFTED: [(u8, &[u8]); 4] = [(0x02, b"!@#$%^&*()_+"), (0x10, b"QWERTYUIOP{}"), (0x1E, b"ASDFGHJKL:\"~"), (0x2B, b"|ZXCVBNM<>?")];
    if byte == b' ' {
        return 0x39;
    }
    let row = PLAIN.iter().chain(&SHIFTED).find_map(|(first, row)| row.iter().position(|b| *b == byte).map(|i| first + i as u8));
    row.unwrap_or(0)
}

/// A letter through the program's own table. Control bytes would be other keys, and 0x7F wipes the word before it (rule 8).
pub fn letter(letter: char, table: &Table) -> Result<Code, OldError> {
    match table.byte(letter) {
        Some(byte) if byte >= 0x20 && byte != 0x7F => Ok((scan(byte), byte)),
        _ => Err(OldError::Letter),
    }
}

/// Head, tail and the 16 places of the ring, in one piece.
const RING: u32 = 0x41A;
const FIRST: u16 = 0x1E;
const END: u16 = 0x3E;
const RING_BYTES: usize = 4 + (END - FIRST) as usize;
const WHERE: u32 = 0x480;

fn ends(raw: &[u8]) -> Result<(u16, u16), OldError> {
    let word = |i: usize| u16::from_le_bytes([raw[i], raw[i + 1]]);
    let (head, tail) = (word(0), word(2));
    let fine = |at: u16| (FIRST..END).contains(&at) && at.is_multiple_of(2);
    if fine(head) && fine(tail) { Ok((head, tail)) } else { Err(OldError::Ring("the keyboard ring is broken")) }
}

/// True when the program has taken every key.
pub fn drained(old: &mut impl Memory) -> Result<bool, OldError> {
    let (head, tail) = ends(&old.read(RING, 4)?)?;
    Ok(head == tail)
}

/// Puts one key behind the others. Only while nobody else moved the ring, so no key is lost and none is doubled.
/// The caller waits for [`drained`] before the next one.
pub fn press(old: &mut impl Memory, (scan, letter): Code) -> Result<(), OldError> {
    if old.read(WHERE, 4)? != [FIRST.to_le_bytes(), END.to_le_bytes()].concat() {
        return Err(OldError::Ring("the keyboard ring is in another place"));
    }
    for _ in 0..50 {
        let was = old.read(RING, RING_BYTES)?;
        let (_, tail) = ends(&was)?;
        let mut now = was.clone();
        let place = 4 + usize::from(tail - FIRST);
        now[place] = letter;
        now[place + 1] = scan;
        let next = if tail + 2 == END { FIRST } else { tail + 2 };
        if was[..2] == next.to_le_bytes() {
            return Err(OldError::Ring("the program takes no keys"));
        }
        now[2..4].copy_from_slice(&next.to_le_bytes());
        if old.swap(RING, &was, &now)? {
            return Ok(());
        }
    }
    Err(OldError::Ring("the keyboard ring never stands still"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An old computer that takes a key on every `busy`-th try to write.
    struct Old {
        memory: Vec<u8>,
        busy: u32,
        tries: u32,
    }
    impl Old {
        fn new() -> Self {
            let mut memory = vec![0; 0x100000];
            memory[0x449] = 3;
            memory[0x44A] = 80;
            memory[0x484] = 24;
            memory[0x450..0x452].copy_from_slice(&[22, 9]);
            memory[0x41A..0x41E].copy_from_slice(&[0x1E, 0, 0x1E, 0]);
            memory[0x480..0x484].copy_from_slice(&[0x1E, 0, 0x3E, 0]);
            for cell in memory[0xB8000..0xB8000 + 4000].as_chunks_mut::<2>().0 {
                *cell = [b' ', 0x17];
            }
            Self { memory, busy: 0, tries: 0 }
        }
        fn take(&mut self) -> Option<Code> {
            let word = |m: &[u8], at: usize| usize::from(u16::from_le_bytes([m[at], m[at + 1]]));
            let head = word(&self.memory, 0x41A);
            if head == word(&self.memory, 0x41C) {
                return None;
            }
            let code = (self.memory[0x401 + head], self.memory[0x400 + head]);
            self.memory[0x41A] = if head + 2 == 0x3E { 0x1E } else { head as u8 + 2 };
            Some(code)
        }
    }
    impl Memory for Old {
        fn read(&mut self, at: u32, size: usize) -> io::Result<Vec<u8>> {
            Ok(self.memory[at as usize..at as usize + size].to_vec())
        }
        fn swap(&mut self, at: u32, was: &[u8], now: &[u8]) -> io::Result<bool> {
            assert_eq!(was.len(), now.len(), "a shorter one is compared only for its own length");
            self.tries += 1;
            if self.tries < self.busy {
                self.take();
                self.memory[0x41E + 2 * (self.tries as usize % 16)] ^= 1;
            }
            let place = &mut self.memory[at as usize..at as usize + now.len()];
            let same = place == was;
            if same {
                place.copy_from_slice(now);
            }
            Ok(same)
        }
    }

    #[test]
    fn keys_arrive_in_order_also_around_the_end_of_the_ring() {
        let table = Table::by_name("cp860").unwrap();
        let mut old = Old::new();
        for round in 0..5 {
            let sent: Vec<Code> = "Ação 12".chars().map(|c| letter(c, &table).unwrap()).chain([named(NamedKey::Enter)]).collect();
            sent.iter().for_each(|code| press(&mut old, *code).unwrap());
            assert!(!drained(&mut old).unwrap());
            assert_eq!(std::iter::from_fn(|| old.take()).collect::<Vec<_>>(), sent, "round {round}");
            assert!(drained(&mut old).unwrap());
        }
    }

    #[test]
    fn a_ring_that_moved_is_read_again_and_a_full_one_takes_nothing() {
        let mut old = Old::new();
        old.busy = 4;
        press(&mut old, (0x1E, b'a')).unwrap();
        assert_eq!((old.tries, old.take()), (4, Some((0x1E, b'a'))));
        let mut old = Old::new();
        (0..15).for_each(|_| press(&mut old, (0x1E, b'a')).unwrap());
        let before = old.memory.clone();
        assert!(matches!(press(&mut old, (0x30, b'b')), Err(OldError::Ring("the program takes no keys"))));
        assert!(old.memory == before, "a sixteenth key would wipe all the others");
        let mut old = Old::new();
        old.busy = 1000;
        assert!(matches!(press(&mut old, (0x1E, b'a')), Err(OldError::Ring("the keyboard ring never stands still"))));
    }

    #[test]
    fn a_ring_in_another_place_is_left_alone() {
        for (at, value) in [(0x480, 0x20), (0x482, 0x40), (0x41A, 0x1F), (0x41C, 0x3E), (0x41C, 0x10)] {
            let mut old = Old::new();
            old.memory[at] = value;
            let before = old.memory.clone();
            assert!(matches!(press(&mut old, (0x1E, b'a')), Err(OldError::Ring(_))), "{at:#x}");
            assert!(old.memory == before);
        }
    }

    #[test]
    fn letters_have_the_keys_of_a_us_keyboard() {
        let table = Table::by_name("cp860").unwrap();
        for (c, code) in [
            ('a', (0x1E, b'a')),
            ('A', (0x1E, b'A')),
            (' ', (0x39, b' ')),
            ('1', (0x02, b'1')),
            ('!', (0x02, b'!')),
            ('\\', (0x2B, b'\\')),
            ('z', (0x2C, b'z')),
            ('?', (0x35, b'?')),
            ('ã', (0, 0x84)),
        ] {
            assert_eq!(letter(c, &table).unwrap(), code, "{c}");
        }
        for bad in ['\u{7f}', '\u{2302}', '\r', '\u{8}', '漢'] {
            assert!(matches!(letter(bad, &table), Err(OldError::Letter)), "{bad:?} would be another key");
        }
        assert!((0x20..0x7F).all(|b| scan(b) != 0), "each has a key");
    }

    #[test]
    fn one_look_gives_the_page_and_the_driver_the_same_screen() {
        let mut old = Old::new();
        old.memory[0xB8000 + 2 * (9 * 80 + 22)..][..4].copy_from_slice(&[0x84, 0x70, b'B', 0x70]);
        let frame = look(&mut old).unwrap();
        assert_eq!((frame.rows.count(), frame.cells.len(), frame.colours.len(), frame.cursor), (25, 2000, 2000, (9, 22)));
        let screen = frame.screen(&Table::by_name("cp860").unwrap()).unwrap();
        assert_eq!((screen.letter_at(9, 22), screen.cursor()), (Some('ã'), Some((9, 22))));
        old.memory[0x449] = 5;
        assert!(matches!(look(&mut old), Err(OldError::Screen(ScreenError::UnknownMode { mode: 5 }))));
    }
}
