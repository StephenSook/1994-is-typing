//! Two lit things in one photo. Nobody can say then which one the keys go to.
use super::*;

fn with_light(at: (usize, usize), size: (usize, usize)) -> contract::GrayImage {
    let p = page(shop(), Rows::R25, 4);
    let small = Camera::default().shoot(&p);
    let (width, height) = (small.width + 400, small.height + 200);
    let mut pixels = vec![7; width * height];
    for (from, to) in small.pixels.chunks(small.width).zip(pixels.chunks_mut(width)) {
        to[..small.width].copy_from_slice(from);
    }
    for row in pixels.chunks_mut(width).skip(at.1).take(size.1) {
        row[at.0..at.0 + size.0].fill(177);
    }
    contract::GrayImage { width, height, pixels }
}

#[test]
fn a_second_display_is_doubt() {
    let p = page(shop(), Rows::R25, 4);
    let r = reader(&p);
    // Alone it reads well, also in the larger photo.
    assert!(r.inspect(&with_light((0, 0), (0, 0))).unwrap().cells.iter().all(|c| c.byte.is_some()));
    for (at, size) in
        [((700, 900), (64, 40)), ((20, 20), (30, 20)), ((1500, 100), (300, 500)), ((300, 1000), (900, 100)), ((1400, 940), (8, 8))]
    {
        let seen = r.inspect(&with_light(at, size));
        assert_eq!(seen.err(), Some(Reason::Geometry), "{at:?} {size:?}");
    }
}
