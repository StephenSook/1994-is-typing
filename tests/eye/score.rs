use super::{Observation, Page};

#[derive(Default)]
pub struct Score {
    pub n: usize,
    pub letters: usize,
    pub exact: usize,
    pub wrong: usize,
}
impl Score {
    pub fn check(&mut self, p: &Page, o: &Observation) {
        assert_eq!(o.cells.len(), p.rows.count() * 80);
        for (i, c) in o.cells.iter().enumerate() {
            self.n += 1;
            let (byte, attr) = visible(p.table, p.bytes[i], p.attrs[i]);
            let hidden = match p.table.picture(p.bytes[i]) {
                Some(' ' | '\u{a0}') => Some(eye::Hidden::Foreground),
                Some('█') => Some(eye::Hidden::Background),
                _ => None,
            };
            let wrong = c.byte.is_some_and(|b| b != byte || c.hidden != hidden) || c.attribute.is_some_and(|a| a != attr);
            if wrong {
                if self.wrong < 8 {
                    eprintln!("{} ({},{}) expected {} attr {} got {c:?}", p.name, i / 80, i % 80, p.bytes[i], p.attrs[i]);
                }
                self.wrong += 1;
            } else {
                self.letters += usize::from(c.byte.is_some());
                self.exact += usize::from(c.byte.is_some() && c.attribute.is_some());
            }
        }
    }
    pub fn report(&self, name: &str) {
        println!(
            "{name} cells={} letters={} exact={} doubt={} wrong={}",
            self.n,
            self.letters,
            self.exact,
            self.n - self.exact - self.wrong,
            self.wrong
        );
        assert!(self.n > 0);
        assert_eq!(self.wrong, 0);
    }
}

// Known uniform pictures in the CP test charts. Keep every visible bit.
pub fn visible(table: text::Table, b: u8, a: u8) -> (u8, u8) {
    match table.picture(b) {
        Some(' ' | '\u{a0}') => (32, a & 0xf0),
        Some('█') => (b, a & 15),
        _ => (b, a),
    }
}

pub fn expected(p: &Page) -> screen::Screen {
    let data: Vec<_> = p
        .bytes
        .iter()
        .zip(&p.attrs)
        .flat_map(|(&b, &a)| {
            let (b, a) = visible(p.table, b, a);
            [b, a]
        })
        .collect();
    screen::Screen::from_vram(&data, p.rows, &p.table).unwrap()
}
