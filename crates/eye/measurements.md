## Drawn phone pictures

**No app uses this reader.** In a picture that is not in this set it gives a wrong letter and is sure of it.
See "The picture that it reads wrong" in `docs/spikes/eye.md`.

**No picture is from a real camera.** Keep old PC typing off until the hardware tests pass.

The seven new tests scored 423,900 cells right, 96,180 unsure and zero sure but wrong.
The separate height checks count no cells.
The reader got every cell right on 20 clear frames per size. It waited for
three matching frames before releasing each page. The weakest result was
50 lines. It read mild moving bands straight on, but refused both grids
at the first nonzero mix of tilt, curve and other faults.

Run from the repository root.

```sh
CARGO_BUILD_JOBS=3 rustup run stable cargo test -p eye --locked --test phone -- --nocapture --test-threads=1
```

### What counts

Each row below combines two drawn pictures unless stated otherwise.
One uses CP860 with seed 731. The other uses CP850 with seed 955.
Neighbouring lines swap 0/O, 1/l, 8/B, punctuation and accented Portuguese letters.
The colours change by cell. Each picture is 1600 by 1120 pixels.
The straight display fills 1280 by 800 pixels even at 43 and 50 lines.
All modes use Spleen 8 by 16. Real VGA fonts still need testing.

Scores come from `Reader::inspect`, before the three-frame check.
A right cell needs the byte, visible colour and hidden colour flag.
A wrong sure value fails the test even if the page never comes out.
A refused grid adds every cell to "not sure". One doubt stops a page.
These are measured points on these charts. They do not establish limits for a phone.

### Measured limits

| Trouble | Last tested setting with both pages complete | First tested loss |
|---|---|---|
| Yaw | -25 degrees and +5 degrees | +25 degrees |
| Barrel curve | 0.025 | 0.09 |
| Moire | 3 | 10 |
| Rolling dark band | 18 | 38 |
| Uneven light | 8 | 24 |
| Lamp reflection | 6 | 55 |
| Soft focus | 0.35 px | 0.65 px |
| Horizontal motion | 0.25 px | 1 px |
| Sensor noise | 4 | 12 |
| JPEG quality | 75 | 30 |
| Cover or edge | Clear only | 16 px cover or 12 px edge |
| Combined faults, all sizes | 0 | 0.25 |

Barrel strength is the added radial factor at 640 pixels from the centre.
Moire, band, shade, lamp and noise use grey levels. Moire samples a tilted
grille. The band repeats every 157 pixels. Shade darkens the far corner.
The lamp adds a soft oval highlight. Noise is uniform in both directions.
Focus uses Gaussian spread. Motion gives the full shutter travel.
JPEG uses an 8 by 8 cosine transform and rounded brightness coefficients.
Lower quality loses more detail. Cover gives the horizontal radius of a
soft-edged oval at grey 38. Edge gives the depth of a dark intrusion from below.

Mix multiplies -23 degrees of yaw, 0.07 curve, band 14, shade 12, focus 0.55,
moire 8, lamp 36, noise 6 and motion 0.7 by the stated strength.
JPEG quality is 100 minus 24 times that strength.

### Measured cells

The single-fault rows use 25 lines. The last column counts whole grids refused
out of two. It excludes grids where each cell separately gave "not sure".

| Trouble | Strength | Letters right | Not sure | Sure but wrong | Grids refused |
|---|---:|---:|---:|---:|---:|
| Yaw | 5 | 4000 | 0 | 0 | 0 |
| Yaw | -15 | 4000 | 0 | 0 | 0 |
| Yaw | -25 | 4000 | 0 | 0 | 0 |
| Yaw | 25 | 3752 | 248 | 0 | 0 |
| Barrel | 0.025 | 4000 | 0 | 0 | 0 |
| Barrel | 0.09 | 2000 | 2000 | 0 | 1 |
| Barrel | 0.16 | 2000 | 2000 | 0 | 1 |
| Moire | 3 | 4000 | 0 | 0 | 0 |
| Moire | 10 | 0 | 4000 | 0 | 0 |
| Moire | 24 | 0 | 4000 | 0 | 0 |
| Band | 6 | 4000 | 0 | 0 | 0 |
| Band | 18 | 4000 | 0 | 0 | 0 |
| Band | 38 | 0 | 4000 | 0 | 2 |
| Shade | 8 | 4000 | 0 | 0 | 0 |
| Shade | 24 | 3572 | 428 | 0 | 0 |
| Shade | 46 | 0 | 4000 | 0 | 2 |
| Lamp | 6 | 4000 | 0 | 0 | 0 |
| Lamp | 55 | 3838 | 162 | 0 | 0 |
| Lamp | 245 | 3755 | 245 | 0 | 0 |
| Focus | 0.35 | 4000 | 0 | 0 | 0 |
| Focus | 0.65 | 1983 | 2017 | 0 | 1 |
| Focus | 1.2 | 0 | 4000 | 0 | 0 |
| Motion | 0.25 | 4000 | 0 | 0 | 0 |
| Motion | 1 | 2231 | 1769 | 0 | 0 |
| Motion | 4 | 2 | 3998 | 0 | 0 |
| Noise | 4 | 4000 | 0 | 0 | 0 |
| Noise | 12 | 1254 | 2746 | 0 | 1 |
| Noise | 24 | 0 | 4000 | 0 | 2 |
| JPEG | 95 | 4000 | 0 | 0 | 0 |
| JPEG | 75 | 4000 | 0 | 0 | 0 |
| JPEG | 30 | 243 | 3757 | 0 | 0 |
| Cover | 16 | 3970 | 30 | 0 | 0 |
| Cover | 48 | 3913 | 87 | 0 | 0 |
| Cover | 96 | 3749 | 251 | 0 | 0 |
| Edge | 0 | 4000 | 0 | 0 | 0 |
| Edge | 12 | 0 | 4000 | 0 | 2 |
| Edge | 90 | 0 | 4000 | 0 | 2 |
| Mix 25 | 0 | 4000 | 0 | 0 | 0 |
| Mix 25 | 0.25 | 3966 | 34 | 0 | 0 |
| Mix 25 | 0.5 | 3357 | 643 | 0 | 0 |
| Mix 25 | 1 | 0 | 4000 | 0 | 2 |
| Mix 43 | 0 | 6880 | 0 | 0 | 0 |
| Mix 43 | 0.25 | 6767 | 113 | 0 | 0 |
| Mix 43 | 0.5 | 1606 | 5274 | 0 | 1 |
| Mix 43 | 1 | 0 | 6880 | 0 | 2 |
| Mix 50 | 0 | 8000 | 0 | 0 | 0 |
| Mix 50 | 0.25 | 0 | 8000 | 0 | 2 |
| Mix 50 | 0.5 | 0 | 8000 | 0 | 2 |
| Mix 50 | 1 | 0 | 8000 | 0 | 2 |

### Clear frames and saved failures

| Trouble | Strength | Frames | Letters right | Not sure | Sure but wrong |
|---|---|---:|---:|---:|---:|
| Clear 25 | Noise 2 | 20 | 40000 | 0 | 0 |
| Clear 43 | Noise 2 | 20 | 68800 | 0 | 0 |
| Clear 50 | Noise 2 | 20 | 80000 | 0 | 0 |
| Moving band 43 | Band 4 | 4 | 13760 | 0 | 0 |
| Moving band 50 | Band 4 | 4 | 16000 | 0 | 0 |
| Dark cover | 80 px, grey 38 | 3 | 5717 | 283 | 0 |
| Matching cover | 80 px, grey 44 | 8 | 15255 | 745 | 0 |
| Matching cover | 80 px, grey 84 | 8 | 15293 | 707 | 0 |
| Matching cover | 80 px, grey 137 | 8 | 15255 | 745 | 0 |
| Noisy cover | 75 px, grey 44 | 12 | 22982 | 1018 | 0 |

Clear frames use ten exposures per table. Moving bands add shade 2,
noise 2 and moire 1 to the CP860 chart with seed 4129.
Their exposure seeds are 4129, 9741, 17315 and 22341.
Cover noise is 2 except for the noisy cover, which uses 10.

- The first dark cover run gave 47 sure errors in 6000 cells.
  Keep CP860 chart 1994 and exposure seeds 1994 to 1996.
  The 48 and 96 pixel sweep covers gave another 2 and 28 errors.
- Covered letters looked like spaces. A dim rim escaped the bright glare check.
  A poor match now also masks neighbours when its error exceeds twice
  the median error in the frame. Every cell still has to pass the original limits.
- CP850 seeds 2001 to 2008 cover all three background greys.
  Seed 2001 left only the accent of an é visible during development.
  The reader rejects isolated marks and runs of matching flat cells between
  damaged areas. A cover leaving no visible rim can still look like real blanks.
- CP860 seeds 3111 to 3122 check a noisy cover. For sharp grids aligned
  to two pixels per dot on each axis, the reader averages the four samples
  if their spread stays below the minimum ink contrast.
- Fifty lines leave one vertical pixel per dot. A small fitting error
  stopped clear frames at this limit. The reader checks a sharp rectangular
  outline in whole pixels when the fitted grid agrees at nine points.
  It refused a 799 pixel display both with and without a dim halo.

### Cost on the old test set

All 29 earlier tests passed. On the previously recorded `blind::held_out`
set, easy still released 21 of 21 pages, middle 20 of 21 and hard none.
The stricter mask costs coverage. The hard set fell from the previously
reported 167,564 right to 149,657 right, with 102,343 unsure and zero wrong.
The former blind regression set gave 161,780 right and 90,220 unsure
on hard, also with zero wrong. All these seeds have now been seen.
