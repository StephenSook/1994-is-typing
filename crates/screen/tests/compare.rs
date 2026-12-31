use screen::{Rows, Screen, still};
use text::Table;

fn page(top: &str, colour: u8, cursor: (u8, u8), rows: Rows) -> Screen {
    let table = Table::by_name("cp860").expect("Portuguese");
    let size = rows.count() * 80;
    let mut bytes = vec![b' '; size];
    bytes[..top.len()].copy_from_slice(top.as_bytes());
    Screen::from_parts(&bytes, &vec![colour; size], rows, cursor, &table).expect("page")
}

fn frame(top: &str) -> Screen {
    page(top, 7, (0, 0), Rows::R25)
}

#[test]
fn clock_does_not_change_the_print() {
    let s = frame("Form 08:59:59   Name: BLUE");
    let next = frame("Form 09:00:00   Name: BLUE");
    let filled = page("Form 09:00:00   Name: GOLD", 0x47, (0, 22), Rows::R25);
    let mask = [(0, 5, 8), (0, 22, 4)];
    assert_ne!(s.print(&[]), next.print(&[]));
    assert_eq!(s.print(&mask), next.print(&mask));
    assert_eq!(s.print(&mask), filled.print(&mask));
    assert_ne!(s.print(&mask[..1]), filled.print(&mask[..1]));
    assert_eq!(s.print(&mask), s.print(&[(0, 22, 4), (0, 5, 8), (0, 6, 2)]));
}

#[test]
fn moved_words_change_the_print() {
    let s = frame("   City: ____");
    let other = frame("  City:  ____");
    assert_ne!(s.print(&[(0, 9, 4)]), other.print(&[(0, 9, 4)]));
    assert_ne!(s.print(&[]), frame(&format!("{:80}   City: ____", "")).print(&[]));
    assert_ne!(s.print(&[]), page("   City: ____", 7, (0, 0), Rows::R43).print(&[]));
    let mask = [(0, 79, 255), (255, 255, 255)];
    assert_ne!(frame(&format!("{:80}A", "")).print(&mask), frame(&format!("{:80}B", "")).print(&mask));
}

#[test]
fn comparisons_distinguish_words_colour_and_cursor() {
    let s = frame("Text");
    let recoloured = page("Text", 0x47, (0, 0), Rows::R25);
    let moved = page("Text", 7, (4, 2), Rows::R25);
    assert_eq!(s.print(&[]), recoloured.print(&[]));
    assert!(s.same_words(&recoloured));
    assert!(!s.same_words(&frame("Next")));
    assert_eq!(s.changed_cells(&frame("Next")), [(0, 0)]);
    assert_eq!(s.changed_cells(&recoloured).len(), 2000);
    assert!(s.changed_cells(&moved).is_empty());
    let tall = page("Text", 7, (0, 0), Rows::R43);
    assert_eq!(tall.changed_cells(&s).len(), 18 * 80);
    assert_eq!(s.changed_cells(&tall).first(), Some(&(25, 0)));
    assert!(!still(&[]));
    assert!(!still(std::slice::from_ref(&s)));
    assert!(still(&[s.clone(), s.clone()]));
    assert!(!still(&[s.clone(), moved]));
    assert!(!still(&[s.clone(), recoloured]));
    assert!(!still(&[s.clone(), frame("Next"), s]));
}
