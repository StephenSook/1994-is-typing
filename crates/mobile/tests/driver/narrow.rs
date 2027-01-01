//! One step, one exact screen. Each test here is a way in which an older version typed or confirmed by mistake.
use super::*;

/// The bar of the menu on the line below. Every letter is the same, only two colours are not.
fn bar_moved(menu: &Screen) -> Screen {
    let mut pairs = Vec::new();
    for r in 0..25u8 {
        for c in 0..80u8 {
            let from = match (r, (2..14).contains(&c)) {
                (4, true) => 5,
                (5, true) => 4,
                _ => r,
            };
            pairs.extend([menu.byte_at(r, c).unwrap(), program::attribute(menu, from, c)]);
        }
    }
    Screen::from_vram(&pairs, Rows::R25, &program::table()).unwrap()
}

/// Only the line that the map names is drawn so far.
fn half_drawn(menu: &Screen) -> Screen {
    let blank = Screen::from_parts(&[32; 2000], &[7; 2000], Rows::R25, (0, 0), &program::table()).unwrap();
    let row = menu.text().lines().position(|l| l.contains("Clientes")).unwrap() as u8;
    with_words(&blank, row, 0, &menu.row_text(row).unwrap())
}

#[test]
fn a_menu_that_is_not_the_recorded_one_gets_no_enter() {
    for saved in [false, true] {
        for change in [bar_moved, half_drawn] {
            let mut s = session();
            let mut old = Program::new();
            until(&mut s, &mut old, |p| p.at == At::Menu && saved != p.book.is_empty());
            let screen = change(&old.screen());
            assert_ne!(screen, old.screen());
            assert!((0..3 * QUIET).all(|_| s.see(Look::Clear(&screen)) == Action::Wait), "{saved}");
            assert_eq!(key(&settled(&mut s, &old.screen())), Some(enter()));
        }
    }
}

/// The program asks once more whether it may add the number, in front of the last question or after it.
#[test]
fn nothing_is_added_twice() {
    for fault in [Fault::AsksAgain, Fault::AsksAfterNo] {
        let (old, stop) = fails(fault);
        assert_eq!((stop.why, stop.save_was_pressed, old.book.len()), (Why::MayAlreadyBeThere, true, 1), "{fault:?}");
        assert_eq!(old.keys.iter().filter(|k| **k == Key::Text("S".into())).count(), 2, "one S for the new number, one for the save");
    }
}

#[test]
fn the_read_back_needs_the_whole_opened_screen() {
    let (_, stop) = fails(Fault::ErasesTheCommands);
    assert_eq!((stop.why, stop.save_was_pressed), (Why::MayAlreadyBeThere, true));
    // The last command next to a letter that has nothing to do with it.
    for words in ["X                                    <E>xclui", "<E>xclui"] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::Known);
        let screen = with_words(&old.screen(), 23, 12, &format!("{words:<68}"));
        assert_eq!(patient(&mut s, &screen).why, Why::MayAlreadyBeThere);
    }
}

/// Every value is on the screen. Who hears "it is not there" would type it again.
#[test]
fn a_doubt_after_the_save_never_says_that_it_is_missing() {
    let (_, stop) = fails(Fault::OtherHeading);
    assert_eq!((stop.why, stop.save_was_pressed), (Why::MayAlreadyBeThere, true));
    for (row, words) in [(23, "Deseja continuar (S/N)?"), (21, "Gravar de novo (S/N)?")] {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::Known);
        let screen = with_words(&old.screen(), row, 14, &format!("{words:<66}"));
        assert_eq!(patient(&mut s, &screen).why, Why::MayAlreadyBeThere, "{words}");
    }
    // Also a camera that moves, a picture that nobody can read, and a keyboard that fails.
    for what in 0..3 {
        let mut s = session();
        let mut old = Program::new();
        until(&mut s, &mut old, |p| p.at == At::GoOn);
        let end = match what {
            0 => s.see(Look::Moved),
            1 => (0..=PATIENCE).map(|_| s.see(Look::NotSure)).last().unwrap(),
            _ => s.key_failed(),
        };
        assert!(matches!(end, Action::NeedsPerson(Stop { why: Why::MayAlreadyBeThere, save_was_pressed: true, .. })), "{end:?}");
    }
}
