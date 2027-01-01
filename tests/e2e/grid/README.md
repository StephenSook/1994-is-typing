# Browser grid

Run from the repository root with the pinned dependencies and a Playwright Chromium install.
Set CHROME to a local Chromium executable to use that build instead.

1. Set `export GRID=$(mktemp -d)` and run `node tests/e2e/grid/build.ts` from a clean checkout.
2. Export the printed number with `export GRID_RUN=...`. In one terminal start `pnpm --filter e2e serve`.
3. In the terminal with GRID and GRID_RUN, run the commands below. Each number owns a separate browser and shop.
   The report exits 1 for any finding or missing case. The capture workers exit nonzero
   for an interrupted shard. Keep the directory to inspect its pictures or resume.

```sh
node tests/e2e/grid/run.ts list | xargs -P 2 -n 1 node tests/e2e/grid/run.ts
node tests/e2e/grid/report.ts
```

One run has one build.json. Share that manifest and the matching build
with workers on other machines. The worker and report both require GRID_RUN.
To continue a run, set GRID and GRID_RUN to that directory and number on
purpose. Pass an interrupted shard number to run.ts. A completed shard is
published by rename and cannot be appended to. An incomplete .part file
does not count. Repeated cases fail the report.

Start in an empty directory after a product or test change. Each row carries
the run, commit read from the page, language, shard, group, state, measured
variant, Tab stop count and number of small desktop controls. The report
checks identity against the file name, manifest and plan. Run the rejection
tests with `node --test tests/e2e/grid/identity.test.ts`. Set GRID_REPORT
for a separate output file.

For CI after the build use `pnpm --filter e2e exec playwright test grid.spec.ts --project=e2e`.
The short run checks the example, a narrow translation, the wide room, the proof
and the learner. It fails on findings, including unexpected English.

## Reading the output

Each variant uses CSS pixels and a root font percentage. All pages have
nine sizes including 844 by 390, 768 by 568 and 1100 by 480. The landscape
room loads before measurement. Shop states add eight views after Sit down
at 1440 by 844. The 1100 by 480 shop opens directly on the desktop. The
own keyboard requires enabled keys, input and Give back. Its wide views
stay seated because standing up gives away the keyboard. Idle adds three
simulated visual heights with State focused, 490px on the 390px phone and
140px and 160px in landscape. Read the indices in cases against shopVariants
for the shop, keyboardVariants for keyboard_mine and variants for other pages.

Each observation has required controls by state. It opens More and Receipt,
requires the new stops too and rejects empty walks. Conflict and unsure
each require two distinct stops with the local button names. The own keyboard must
deliver Up, Down, Left, Right and Enter once each to the server and show
each change on the old screen before the variant checks begin.

Each observation walks native Tab from the start of the document, including
same-origin proof tools. The walk checks the focus against the visual viewport,
the sticky footer and hit testing. It checks link fragments and the centres of
irregular room objects separately. Small mouse controls inside the old desktop
office are counted outside faults. Saved, refused and unsure must have
the local words, visible text ranges and ink in a second exposure comparison
at every size. When a clip or mask is active the scan lines containing ink
are compared with the same letters without the clip or mask. Saved also
requires a visible receipt button below the words.

The page reveals a verdict once. For each variant the stand-in shows checking
and then delivers the result at that size. The grid never scrolls to help the
verdict pass.

With the server running, `node tests/e2e/grid/verdicts.ts` sweeps just these
three results across the shop variants. Pass language codes to narrow the run.
It exits nonzero on findings and never publishes a grid shard.

The two media settings
vary independently. Each state is a held observation, not a benchmark.
The on state uses the live guest server. The other job pictures use contract
snapshots for the same checked entry. They test rendering, not legal transitions
between outcomes or the DOS checker. Power snapshots and cut polling are separate.
Door scenarios describe replies, which can share the same visible message.
The proof page is English. It includes the visible calculator and comparison frames.
The learner runs in the browser and is paused to avoid moving labels during axe.

The text probe checks intersecting ranges against canvas glyph bounds.
When bounds intersect, both runs are painted into alpha masks to check for common ink pixels. The sticky footer masks the scrolling form.
For PixelText canvases, the probe reads the painted dots, tests them against
the solid backing and checks for clipping, separately on each axis. The program
picture is not a text canvas. A focused field under the footer is a fault. English matches use the two English
catalogues plus keyboard names. Shared local words, program names, machine
commands and the prescribed draft glosses are accounted for.
They are review candidates. A token outside the catalogues can go undetected.
Only a matching HTTP status at the simulated door is expected.

Run `node tests/e2e/grid/saved.ts chromium` with the server running. Substitute
firefox or webkit for the other engines. This submits a new entry at each
width with enlarged type already applied. The grid-probes spec checks planted
faults and compares text against a second exposure with the ink hidden.

Run `pnpm --filter e2e exec tsc -p grid` to type check the standalone workers.
See [review.md](review.md) for the visual review and the original findings by file.
