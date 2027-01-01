# Browser grid

Run from the repository root with the pinned dependencies and a Playwright Chromium install.
Set CHROME to a local Chromium executable to use that build instead.

1. Set `export GRID=$(mktemp -d)` and run `node tests/e2e/grid/build.ts` from a clean checkout.
2. In one terminal start `pnpm --filter e2e serve`.
3. In another, run the commands below. Each number owns a separate browser and shop.
   The report exits 1 for any finding or missing case. The capture workers exit nonzero
   for an interrupted shard. Keep the directory to inspect its pictures or resume.

```sh
node tests/e2e/grid/run.ts list | xargs -P 2 -n 1 node tests/e2e/grid/run.ts
node tests/e2e/grid/report.ts
```

To split across machines use disjoint parts of the list, build the same commit and collect build.json and all numbered
JSONL files in the same directory before reporting. Run a failed shard again by
passing its number. The report unions findings from repeated measurements.
Use a fresh directory after any product or test change. Each row carries the build
from the commit meta tag, the page language, shard number, group, state and measured
variant. The worker checks these against the plan. The report checks the file name,
build, group, language, state and full variant again. Test this with
`node --test tests/e2e/grid/identity.test.ts`. Set GRID_REPORT for a separate output file.

For CI after the build use `pnpm --filter e2e exec playwright test grid.spec.ts --project=e2e`.
The short run checks the example, a narrow translation, the wide room, the proof
and the learner. It fails on findings, including unexpected English.

## Reading the output

Each variant uses CSS pixels and a root font percentage. The first 56 variants
include 844 by 390 landscape. Shop states add eight measurements after Sit down
at 1440 by 844. Each idle form adds one 390 by 844 measurement with the state
field focused and the visual viewport height simulated at 490px. The two media settings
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
