# NO PHOTO FROM A REAL CAMERA WAS USED YET

**Keep old PC typing off until hardware tests pass.** The reader released
all 21 clear SCCV screens on the third frame. On the final blind test it
released 20 of 21 middle screens within six frames. It released no hard
screens. That build passed 29 tests, the present one 42, with zero sure errors.

## Measured results

Each level uses six synthetic exposures of each of the 21 recorded pages in
`apps/web/test/look/frames/sccv.json`. Each exposure has 2,000 cells.
The holdout covers new camera settings and seeds. The text and Spleen font
are shared. A right cell needs the right picture, visible colours and hidden
colour flags. A wrong letter or visible colour fails the test. A refused grid
counts as 2,000 doubts. Each released page must match the normalized dump.

| Final blind run | Letters right | Doubt | Wrong | Coverage | Pages by frame 6 | Mean ms | Max ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Easy | 252,000 | 0 | 0 | 100% | 21/21 | 11.16 | 13.02 |
| Middle | 251,964 | 36 | 0 | 99.986% | 20/21 | 11.54 | 11.71 |
| Hard | 167,564 | 84,436 | 0 | 66.494% | 0/21 | 11.80 | 13.04 |

The final set in `tests/eye/blind.rs` ran once. All 378 grids passed.
Times cover `Reader::read` on this arm64 Mac in release mode, including
the history check. They exclude setup, rendering and camera capture.
Phone speed is unknown.

| Final build, other sets | Letters right | Doubt | Wrong |
|---|---:|---:|---:|
| Clear SCCV, first exposure | 42,000 | 0 | 0 |
| Round 1 holdout, now tuning | 41,641 | 359 | 0 |
| Calibration charts | 47,612 | 388 | 0 |
| First blind set, now regression, easy | 252,000 | 0 | 0 |
| Same, middle | 251,999 | 1 | 0 |
| Same, hard | 176,990 | 75,010 | 0 |
| 24 letter tables | 44,715 | 3,285 | 0 |
| Glare | 5,833 | 167 | 0 |
| Cropped | 0 | 4,000 | 0 |

The first blind run **failed**. Easy had 251,982 right and 18 doubts.
Middle had 251,999 right and one doubt. Hard had 177,637 right, 74,348
doubts and 15 wrong background readings. It released 18, 21 and zero
pages respectively. I kept all those cases in `tests/eye/holdout.rs`.
The fix samples sharp dots at the nearest pixel. It also checks whether
two estimates of the light could change the visible colour. I reserved
fresh settings and seeds for the final blind run. Treat both sets as seen
for future work.

### After the rule against every other letter

On 2026-12-31 the rule for the telling dots was made stricter, and a second lit
area gives doubt. The tables above are from before. These are the same
sets with the present code. They were seen before, so this is a regression
run and no blind test.

| Present build | Letters right | Doubt | Wrong | Pages by frame 6 | Mean ms |
|---|---:|---:|---:|---:|---:|
| Final blind set, easy | 252,000 | 0 | 0 | 21/21 | 33 |
| Same, middle | 251,960 | 40 | 0 | 20/21 | 32 |
| Same, hard | 131,038 | 120,962 | 0 | 0/21 | 26 |
| First blind set, easy | 252,000 | 0 | 0 | 21/21 | 27 |
| Same, middle | 251,993 | 7 | 0 | 20/21 | 28 |
| Same, hard | 141,466 | 110,534 | 0 | 0/21 | 27 |
| Round 1 holdout, now tuning | 41,208 | 792 | 0 | | |
| Calibration charts | 47,538 | 462 | 0 | | |
| Glare | 5,820 | 180 | 0 | | |

The times were taken while other builds ran on the same Mac.

## How to use the reader

1. Choose the proven `text::Table`, `contract::Rows` and complete allowed
   alphabet. Include every permitted ink as `Ink::new(attribute, foreground,
   background)`. Measure grey levels at least 32 apart for each pair.
2. Train with `Font::learn_screen` on a trusted dump or `Font::learn` on a
   single-ink chart. Hide the cursor. Cover all bytes. Repeated examples
   must agree. The SCCV test excludes full block because the dumps omit it.
   Never assume that restriction for a shop.
3. Create `Reader::new(rows, font, inks)`. Feed each fresh `GrayImage` once
   to `read_with_visibility`. Use `read` only if the caller needs just the
   normalized `screen::Screen`. Both methods advance the same history.
4. Stop on `Doubt`. Use zero-based row and column pairs. An empty list
   means a frame-level refusal. Call `restart_count` after a key or a pause.
   Call `reset` only at setup. After a key it would hide a moved camera, so
   a typing job uses `read_fixed`. Never send keys from `inspect`.
5. Require three consecutive complete equal readings after normalization.
   A disagreement starts a new run. A shift over 0.75 pixel at any of nine
   points stops the run. Frames never vote.

### What the driver can trust

- `Reading.hidden_foreground` lists blanks. Every empty picture, including
  CP860 bytes 0, 32 and 255, becomes space (32). Attribute `a & 0xf0`
  keeps the background. The driver can check for a visible space. It
  cannot recover the original byte or the foreground.
- `Reading.hidden_background` lists full blocks. The block keeps its byte
  and foreground with `a & 0x0f`. The driver cannot infer the background.
- Zero in the hidden half is a placeholder. Never use it to infer focus,
  blink or selection. A block and a blank with identical pixels stay in
  doubt. The driver cannot infer a cursor or prove a file save.
- `GrayImage` carries no exposure ID. Plain screens have no grid history or
  hidden colour flags. The caller owns capture order. The eye crate owns
  these flags and the run count. The shared contract is unchanged.

### Checks and limits

Run `rustup run stable cargo test -p eye --release --locked -- --nocapture --test-threads=1`.
The renderer in `tests/eye/camera.rs` uses two pixels per dot and a dark
surround. The reader fits subpixel edge peaks, downweights outliers, then
refines perspective and radial curvature against text strokes. It cannot
recover arbitrary tube distortion, overscan or text behind an opaque cursor.

The reader estimates blur from light at the border. It compares all 128
grey samples with every blurred letter and ink. The 48,000 calibration cells
in `tests/eye/calibration.rs` set the limits from the outer 0.1% tails.
Root mean square error must be at most 9 grey levels. The gap between the
two lowest squared errors must be at least 19% of their sum. The best letter is
then held against every other letter of the font, on the dots that tell those
two apart, on a scale from 0 at the midpoint to 1 at the expected level. With
one or two such dots each needs at least 0.45. With more of them their mean
needs 0.45, and no single dot may be past the midpoint towards the other letter.
The telling dots may also not be much worse than the rest of the same letter
(0.15 and five times its noise), because then something lies over just them.
One `Doubt` in any of the looks starts the count again.

`tests/eye/pairs.rs` turns each letter into each other one, dot by dot. The
reader may say the first, the second only at its full shape, and doubt between.

`Font::learn` refuses a chart with two letters that differ in fewer than two
dots, and one with a letter that is all full or all empty when the table does
not say so. A shop whose screen font has such letters cannot use this reader.
The drawn font keeps them, but never reads them as sure.

**Limits.** In drawn pictures, dots that kept 20 percent of their light were
always doubt. With 15 percent or less they can read as the other letter. A letter that is not on the chart is
unknown. A second lit area in the photo gives doubt for the whole frame. A
second screen that is dark, that touches the first one, or that stands inside
it is not seen. So the person is asked to keep only one screen in the picture.

I lowered only `MIN_SEPARATION` to 0.10 in a test build.
`distinguishing_dots_must_be_clean` read B as A at (0, 1). The wrong
count reached one and Cargo exited 101. Restoring 0.45 gave one doubt
and zero wrong in each of four smudge cases.

The 43 and 50 row tests use scaled Spleen 8 x 16 glyphs. Real 8 x 8 VGA
fonts remain untested. Include `crates/eye/LICENSE.spleen` with binaries.
Rebuild the font with `python3 -I crates/eye/spleen.py`.

## Photos to take next

Use the same phone, stand and computer for each run. Repeat the list on a flat
display and a tube display. Keep separate results for each phone and display.
Measure yaw from straight ahead, positive to the right. Keep pitch and roll at
zero unless stated. Use the rear camera at 1x. Lock focus and exposure.
Include the entire lit rectangle and a dark border on all sides.
Keep the original frames in order, with no resizing or extra compression.

Use a controlled test computer with sample records. Use the same screen bytes
and colour bytes as the reference dump. Pair each photo with its dump, table,
screen mode and cursor state. Keep calibration photos separate from test photos.
Do not type customer data or send keys during this test.

| Screen | View | Light | Frames per display and phone |
|---|---|---|---:|
| CP860 byte chart, all allowed bytes repeated, one chart per permitted ink | Straight | Diffuse 400 lux, no reflection | 3 per ink per row mode |
| SCCV main-menu, form-open, box-phone, question-correct, menu-again | Straight | Diffuse 400 lux | 4 consecutive per screen, 20 total |
| Same five SCCV screens | Yaw -15 degrees, then +15 degrees, then pitch 10 degrees from above with zero yaw | Diffuse 400 lux | 4 per screen per view, 60 total |
| Same five SCCV screens | Straight | Dim 80 lux, then side daylight near 800 lux | 4 per screen per light, 40 total |
| Known 80 x 43 and 80 x 50 pages with accents, box lines, solid blocks, reverse video and look-alikes | Straight | Diffuse 400 lux | 20 per mode |
| SCCV form-open with the cursor blinking in the name box | Straight | Diffuse 400 lux | 30 over 2 seconds, include both cursor states |
| SCCV box-phone | Straight | 400 lux plus a lamp reflection on the phone digits, then a window reflection over the label | 10 per reflection |
| SCCV box-phone | Straight | Diffuse 400 lux, short exposure to show rolling bands | 30 consecutive |
| SCCV form-open | Straight, move the stand 1 cm right after frame 2 | Diffuse 400 lux | 6 consecutive |
| SCCV main-menu | Crop one text cell on the left, right, top, then bottom | Diffuse 400 lux | 3 per edge |

Score each cell against the normalized dump. Record whole-frame refusals. A wrong sure
byte or colour fails the run. A refusal on a clear page is a miss. Require 20
complete clear pages per supported size and no keys on uncertainty or motion.
If a size has no reference, leave that size off. The keyboard route needs its
own test on the same equipment. The phone may say "Read back on the screen"
only after that read. The camera cannot prove a file save.
