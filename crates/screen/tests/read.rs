use screen::{BiosScreen, Colour, Rows, Screen, ScreenError};
use text::Table;

fn portuguese() -> Table {
    Table::by_name("cp860").expect("Portuguese")
}

#[test]
fn reads_portuguese_letters() {
    let mut raw = [b' ', 7].repeat(2000);
    raw[..10].copy_from_slice(&[b'n', 7, 0x84, 0xe3, b'o', 7, 1, 7, 0, 7]);
    let screen = Screen::from_vram(&raw, Rows::R25, &portuguese()).expect("screen");
    assert_eq!(screen.rows(), Rows::R25);
    assert_eq!(screen.cursor(), None);
    assert_eq!(screen.letter_at(0, 1), Some('ã'));
    assert_eq!(screen.byte_at(0, 1), Some(0x84));
    assert_eq!(screen.colour_at(0, 1), Some(Colour { foreground: 3, background: 6, blink_or_bright: true }));
    assert_eq!(screen.colour_at(0, 1).expect("colour").background_if_bright(), 14);
    assert_eq!(screen.row_text(0), Some(format!("{:80}", "não☺")));
    assert_eq!(screen.text().lines().count(), 25);
    assert_eq!(screen.text().chars().count(), 2000 + 24);
    assert_eq!(screen.row_text(25), None);
    assert_eq!(screen.letter_at(0, 80), None);
    assert_eq!(screen.byte_at(255, 79), None);
    assert_eq!(screen.colour_at(25, 0), None);
}

#[test]
fn unknown_letter_is_an_error() {
    let table = Table::by_name("cp869").expect("Greek");
    assert_eq!(table.picture(0x80), None);
    let mut letters = [b' '; 2000];
    letters[3 * 80 + 79] = 0x80;
    assert_eq!(
        Screen::from_parts(&letters, &[7; 2000], Rows::R25, (0, 0), &table),
        Err(ScreenError::UnknownLetter { row: 3, col: 79, byte: 0x80 })
    );
}

fn bios() -> [u8; 256] {
    let mut bytes = [0; 256];
    bytes[0x49] = 3;
    bytes[0x4a] = 80;
    bytes[0x84] = 24;
    bytes
}

#[test]
fn reads_43_and_50_lines() {
    for (rows, height) in [(Rows::R43, 43), (Rows::R50, 50)] {
        let mut b = bios();
        b[0x84] = height - 1;
        assert_eq!(BiosScreen::read(&b).expect("BIOS").rows, rows);
        let size = usize::from(height) * 80;
        let mut raw = [b' ', 7].repeat(size);
        raw[2 * size - 2] = b'Z';
        let s = Screen::from_vram(&raw, rows, &portuguese()).expect("complete");
        assert_eq!(s.letter_at(height - 1, 79), Some('Z'));
        let mut letters = vec![b' '; size];
        letters[size - 1] = b'Z';
        let split = Screen::from_parts(&letters, &vec![7; size], rows, (height - 1, 79), &portuguese()).expect("split");
        assert_eq!(split.cursor(), Some((height - 1, 79)));
        assert_eq!(s.text(), split.text());
        assert_eq!(split.colour_at(height - 1, 79), s.colour_at(height - 1, 79));
    }
}

#[test]
fn odd_size_is_refused() {
    let t = portuguese();
    assert_eq!(Screen::from_vram(&[0; 3999], Rows::R25, &t), Err(ScreenError::TooShort { want: 4000, got: 3999 }));
    assert!(Screen::from_vram(&[0; 4001], Rows::R25, &t).is_err());
    for (letters, colours) in [(1999, 2000), (2000, 1999), (2001, 2000), (2000, 2001)] {
        assert!(Screen::from_parts(&vec![0; letters], &vec![7; colours], Rows::R25, (0, 0), &t).is_err());
    }
    assert_eq!(BiosScreen::read(&[0; 255]), Err(ScreenError::TooShort { want: 256, got: 255 }));
    assert!(BiosScreen::read(&[0; 257]).is_err());
    let mut b = bios();
    b[0x84] = 255;
    assert_eq!(BiosScreen::read(&b), Err(ScreenError::OddSize { rows: 256, cols: 80 }));
    b[0x84] = 24;
    b[0x4b] = 1;
    assert_eq!(BiosScreen::read(&b), Err(ScreenError::OddSize { rows: 25, cols: 336 }));
}

#[test]
fn second_page_is_read() {
    let mut b = bios();
    b[0x62] = 1;
    b[0x50..0x54].copy_from_slice(&[1, 2, 55, 12]);
    b[0x4e..0x50].copy_from_slice(&[0, 0x10]);
    b[0x80..0x84].copy_from_slice(&[0x1e, 0, 0x3e, 0]);
    b[0x1a..0x1e].copy_from_slice(&[0x20, 0, 0x32, 0]);
    let read = BiosScreen::read(&b).expect("page 1");
    assert_eq!((read.mode, read.columns, read.active_page, read.page_start), (3, 80, 1, 4096));
    assert_eq!((read.cursor, read.video_segment), ((12, 55), 0xb800));
    assert_eq!((read.ring_start, read.ring_end, read.head, read.tail), (0x1e, 0x3e, 0x20, 0x32));
    b[0x49] = 7;
    assert_eq!(BiosScreen::read(&b).expect("mono").video_segment, 0xb000);
    b[0x49] = 2;
    assert_eq!(BiosScreen::read(&b).expect("80 columns").video_segment, 0xb800);
    for page in [8, 255] {
        b[0x62] = page;
        assert!(BiosScreen::read(&b).is_err());
    }
}

#[test]
fn unknown_mode_stops() {
    for mode in [0, 1, 4, 0x13, 0xff] {
        let mut b = bios();
        b[0x49] = mode;
        assert_eq!(BiosScreen::read(&b), Err(ScreenError::UnknownMode { mode: mode.into() }));
    }
}
