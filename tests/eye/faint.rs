//! A picture in which the reader gives a wrong letter and calls it sure. The reader was taken out of the product with this fault in it.
use super::*;

const NAME: &[u8] = b"SAMPLE, MARIA MAEIEIRA";
/// The first E of MAEIEIRA.
const AT: usize = 16;

/// One straight picture of the name, two camera dots for each dot of the screen. Of the E at AT the dots that a C does not have keep only
/// `left` parts of their light, and every other dot of that letter is `grey` levels nearer to the middle.
fn taken(left: f32, grey: f32) -> (Page, GrayImage) {
    let mut p = page(shop(), Rows::R25, 1);
    // White on red in this table of greys: 244 for the letter and 84 for the ground.
    p.attrs.fill(0x4f);
    p.bytes.fill(32);
    p.bytes[..NAME.len()].copy_from_slice(NAME);
    let images = face(&p);
    let bits = |b: u8| u128::from_be_bytes(images[b as usize].unwrap());
    let tell = bits(b'E') ^ bits(b'C');
    assert_eq!(tell.count_ones(), 3, "the middle stroke");
    let (width, height) = (1440, 960);
    let mut pixels = vec![7; width * height];
    for (cell, &byte) in p.bytes.iter().enumerate() {
        for dot in 0..128 {
            let on = |b: u128| b >> (127 - dot) & 1 == 1;
            let near = if cell == AT { grey } else { 0. };
            let shade = match on(bits(byte)) {
                true if cell == AT && on(tell) => 84. + 160. * left,
                true => 244. - near,
                false => 84. + near,
            };
            let (x, y) = (80 + 2 * (cell % 80 * 8 + dot % 8), 80 + 2 * (cell / 80 * 16 + dot / 8));
            for line in [y, y + 1] {
                pixels[line * width + x..line * width + x + 2].fill(shade.round() as u8);
            }
        }
    }
    (p, GrayImage { width, height, pixels })
}

/// What one picture gives for the letter at AT. No letter means that the reader is not sure.
fn read_once(left: f32, grey: f32) -> Option<char> {
    let (p, photo) = taken(left, grey);
    reader(&p).inspect(&photo).unwrap().cells[AT].byte.map(char::from)
}

/// The table in docs/spikes/eye.md.
#[test]
fn how_faint_the_middle_stroke_may_get() {
    for grey in [0., 2., 4., 6., 8., 10.] {
        let line = [1., 0.5, 0.4, 0.35, 0.3, 0.25, 0.2, 0.1]
            .map(|left| format!("{}% {}", (left * 100f32).round(), read_once(left, grey).unwrap_or('?')));
        println!("faint, other dots {grey} levels off: {}", line.join(", "));
    }
    // The picture itself is right: with its whole middle stroke the letter is read as what it is.
    assert_eq!(read_once(1., 6.), Some('E'));
}

/// KNOWN FAULT, and the reason why no app uses this reader. The screen holds MAEIEIRA. The three dots that tell E from C keep 25% of their light
/// and stand 40 levels above the ground, and after three pictures the reader gives MACIEIRA without any doubt. Whoever repairs that takes
/// should_panic away. Nobody brings the reader back while it is there.
#[test]
#[should_panic(expected = "MAEIEIRA was read as MACIEIRA")]
fn a_faint_middle_stroke_is_doubt_and_not_another_name() {
    let (p, photo) = taken(0.25, 6.);
    let mut r = reader(&p);
    for _ in 0..3 {
        if let Ok(screen) = r.read(&photo) {
            let name: String = screen.row_text(0).unwrap().chars().skip(14).take(8).collect();
            assert_eq!(name, "MAEIEIRA", "MAEIEIRA was read as {name}");
        }
    }
}
