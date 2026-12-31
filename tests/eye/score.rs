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
            let wrong = c.byte.is_some_and(|b| b != p.bytes[i]) || c.attribute.is_some_and(|a| a != p.attrs[i]);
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
