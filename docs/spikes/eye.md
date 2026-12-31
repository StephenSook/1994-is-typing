# NO PHOTO FROM A REAL CAMERA WAS USED YET

**Keep old PC typing off.** All photos below were drawn in memory. The reader
passed the clear synthetic test. It could not recover a complete SCCV page
with every colour byte. It refused every photo in the harder set.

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

Score every cell against the dump. Record whole-frame refusals. A wrong sure
byte or colour fails the run. A refusal on a clear page is a miss. Require 20
complete clear pages per supported size and no keys on uncertainty or motion.
If a size has no reference, leave that size off. The keyboard route needs its
own test on the same equipment. The phone may say "Read back on the screen"
only after that read. The camera cannot prove a file save.

## Measured results on the Mac

Reproduce from the repository root with
`rustup run stable cargo test -p eye --release --locked -- --nocapture --test-threads=1`.
All 18 tests passed. The harder set ran once after tuning. Its test counts
refusals and fails on any sure error. All 21 frames stopped at the geometry
check, including both menus and every intermediate screen. It provides no
evidence of recognition at that difficulty.

Each input photo counts once per test case. Calibration inputs and malformed
buffers are outside the scores. A rejected crop or grid counts as doubt for
the whole page. The movement and flicker rows score the individual pictures
before the separate three-frame check. The tests also check that gate.

"Letters" counts correct byte readings, including those with an unknown
attribute. "Exact" requires both the byte and the entire display attribute.
A wrong answer on either part counts as wrong. Exact, doubt and wrong sum to
the number of cells.

| Test set | Cells | Letters | Exact | Doubt | Wrong |
|---|---:|---:|---:|---:|---:|
| cropped | 4,000 | 0 | 0 | 4,000 | 0 |
| tables | 48,000 | 44,715 | 44,715 | 3,285 | 0 |
| bands and cursor | 14,000 | 13,999 | 13,999 | 1 | 0 |
| glare | 6,000 | 5,827 | 5,827 | 173 | 0 |
| held out | 42,000 | 0 | 0 | 42,000 | 0 |
| learned | 2,000 | 1,899 | 1,899 | 101 | 0 |
| movement | 12,000 | 12,000 | 12,000 | 0 | 0 |
| cp860 | 6,000 | 6,000 | 6,000 | 0 | 0 |
| cp850 | 6,000 | 6,000 | 6,000 | 0 | 0 |
| sccv | 42,000 | 42,000 | 14,076 | 27,924 | 0 |
| block alias | 2,000 | 1,994 | 1,935 | 65 | 0 |
| blur | 4,000 | 3,523 | 58 | 3,942 | 0 |
| exposure | 4,000 | 2,850 | 292 | 3,708 | 0 |
| from program | 2,000 | 2,000 | 711 | 1,289 | 0 |
| moving sccv | 4,000 | 4,000 | 1,422 | 2,578 | 0 |
| reflection | 2,000 | 1,950 | 1,950 | 50 | 0 |
| 43 rows | 68,800 | 68,800 | 68,800 | 0 | 0 |
| 50 rows | 80,000 | 80,000 | 80,000 | 0 | 0 |
| clear | 40,000 | 40,000 | 40,000 | 0 | 0 |
| tilted | 4,000 | 3,914 | 207 | 3,793 | 0 |
| All | 392,800 | 341,471 | 299,891 | 92,909 | 0 |

The clear set has 20 different CP860 pages at 25 rows. Each had 2,000 exact
cells. All 20 pages at each taller size were exact too. These use distinct
ink pairs. The tall tests scale an 8 x 16 face. They do not test a real
8 x 8 VGA font.

The SCCV set uses all 21 real text-memory dumps in
`apps/web/test/look/frames/sccv.json`. The photos use Spleen. The SCCV test
alphabet excludes full block because those dumps do not use it. A blue full
block and a blue space can have identical pixels. The block alias test enables
both and requires doubt. A shop must establish its allowed alphabet separately.

Even on clear SCCV pictures a space hides its foreground. For example,
attributes 7 and 8 both draw a space on black. All 42,000 letters matched,
but no complete SCCV screen could pass the gate. Greyscale also loses hue.
The reader needs calibrated grey levels and a complete list of permitted
attribute pairs. A missing competitor can make a false answer look certain.

The 24-table test checks every candidate set against the source glyphs. My
initial extra expectation of over 47,000 unique readings was invalid. In
these 48,000 cells, 3,285 have exactly the same dots as another byte in the
same table. The test requires every unique reading and every exact tie,
including the competing bytes. It gives no credit for guessing a tie.

The final single-thread release run averaged 5.42 ms per clear 25-row photo
and 5.20 ms per SCCV photo on this arm64 Mac. These time `Reader::inspect`,
including geometry and matching. They exclude setup, photo generation, camera
capture and the history check. Earlier development timings varied with load.
**Phone estimate only.** At an assumed 2 to 5 times the Mac cost, allow about
11 to 27 ms per frame and 33 to 81 ms of processing for three frames. Add
camera delivery time. No phone timing was measured.

## How to use the reader

1. Choose the proven `text::Table`, `contract::Rows` and allowed display bytes.
   The row count is a setup input. Never infer a mode from an empty page.
2. Measure foreground and background grey levels for each allowed attribute.
   Supply them as `Ink::new(attribute, foreground, background)`. Pairs need
   at least 32 grey levels of contrast.
3. Use `Font::learn_screen` with a trusted matching `screen::Screen` and its
   photo, or `Font::learn` with a single-ink chart. Cover all allowed bytes.
   Repeated examples must agree. Capture with the cursor hidden. A lone
   example cannot prove its own label. A partial chart covers only its bytes.
4. Create `Reader::new(rows, font, inks)`. Feed each fresh `GrayImage` once to
   `Reader::read`. Call `reset` after a key, a pause or a change of view.
   Never send a key from `inspect`. It is a single-frame diagnostic.
5. Stop on any `Doubt`. Cell coordinates are zero-based, row first.
   Candidate lists follow the same order. Whole-frame failures have no cell
   list. Only three consecutive complete, equal readings release a
   `screen::Screen`. It has no inferred cursor. Use its existing box methods.

The shared contract has `GrayImage`, `Rows`, `BoxAt` and `ScreenEvidence`.
It has no camera doubt type, exposure ID or grid history. `ScreenEvidence`
describes the driver's read-back. A slice of plain screens cannot show motion
or start a three-frame run after two refusals. The eye crate owns `Doubt`
and keeps the first grid and the run length in the reader. The caller must
supply distinct exposures. No contract or driver changes were made.

## What the camera model covers

The reader looks for a lit rectangle against a dark surround. It fits four
edges with a projective map and a radial division term. It rejects poor fits,
clipped edges and undersized grids. It projects each row of dots inside each
cell separately, then samples the grey image by bilinear interpolation.
The tilt test checks five points against the independent drawing formula,
with less than 0.8 photo pixel error per axis. This is a fit to a regular
text grid. It cannot correct arbitrary local tube distortion or overscan.

The match score counts equal dots out of 128. Only a perfect pattern can
pass. A one-dot lead needs every level within 10 of its target. Ties stay
uncertain. The colour check compares both levels and contrast. A bright
patch or a reflection rim masks neighbouring and enclosed cells. Motion
over 0.75 pixel at any of nine reference points stops the run. A cursor
underline that changes the pattern breaks the run. A static opaque cursor
or a reflection with no visible rim may look exactly like valid text.
Hidden text cannot be recovered from those pixels.

The built-in Spleen 8 x 16 data comes from the web app's BSD-2-Clause BDF.
Rebuild with `python3 -I crates/eye/spleen.py`. Include
`crates/eye/LICENSE.spleen` in binary distributions. No IBM font is included.
The generator is a maintenance tool. The reader uses only Rust.

## Fixed test settings

- The maker in `tests/eye/camera.rs` draws an 80-column raster at two camera
  pixels per dot, with an 80-pixel border at grey 7. Photo width is 1,440.
  Heights are 960, 1,536 and 1,760. The same packed font supplies the
  independent test renderer and starter matcher. This favours clear renders.
- The test palette in DOS order is 44, 60, 122, 137, 84, 100, 123, 177,
  110, 125, 188, 203, 150, 166, 228, 244. Random pages use attributes
  7, 49 and 79. SCCV also uses 8, 23, 31 and 55.
- Random pages use xorshift32 over supported nonblank Spleen pictures from
  bytes 32 to 255 plus ordinary space. Missing pictures and blank aliases
  are outside that sample. Table seeds are 1234 to 1257, with noise up to
  3 levels. Clear seeds are 1 to 20 and 432 to 451 for each taller mode.
  Clear noise and horizontal slope reach 2 levels each, except seed 432
  which has neither. Camera noise starts at the case seed plus 721.
- Tilt uses the box-city dump at strength 1, curve 0 or 0.024, blur 0.12,
  noise 2, slope 2, block offsets 1, moire 2 and scan lines 2.
  Tilt controls shear and perspective in the drawing formula. Curve multiplies
  squared radius in units of 640 pixels. Blur mixes the four axial neighbours.
  The block effect changes 8 x 8 brightness levels. It is not a JPEG codec.
- Glare has a 42-pixel radius centred at (728, 496), with a falloff of 6
  levels per pixel. Peaks are 255, 222 and 177. Motion is 5 or -6 pixels.
  Crops shift the display by -96 or 110 pixels. Rolling bands have amplitude
  8 and phase steps of one radian. The cursor fills the bottom two dot rows.
  Additional tests use slope up to 15 and blur up to 0.32.
- The held-out settings use the same 21 source dumps with new distortions.
  Seeds are 9041 to 9061. Tilt alternates -1.45 and 1.65. Curve is 0.044,
  blur 0.37, noise 8, slope 9, block offsets 4, moire 5 and scan lines 5.
  Band phase equals the zero-based frame index. No tuning followed this run.
