# Browser grid

Run from the repository root with the pinned dependencies and a Playwright Chromium install.
Set CHROME to a local Chromium executable to use that build instead.

1. Build with `pnpm --filter e2e page`.
2. In one terminal start `pnpm --filter e2e serve`.
3. In another, run the commands below. Each number owns a separate browser and shop.
   The report exits 1 for any finding or missing case. The capture workers exit nonzero
   for an interrupted shard. Keep the directory to inspect its pictures or resume.

```sh
export GRID=$(mktemp -d)
node tests/e2e/grid/run.ts list | xargs -P 3 -n 1 node tests/e2e/grid/run.ts
node tests/e2e/grid/report.ts
```

To split across machines use disjoint parts of the list, then collect all numbered
JSONL files in the same directory before reporting. Run a failed shard again by
passing its number. The report unions findings from repeated measurements.
Use a fresh directory after any product or test change.

For CI after the build use `pnpm --filter e2e exec playwright test grid.spec.ts --project=e2e`.
The short run checks the example, a narrow translation, the wide room, the proof
and the learner. It fails on findings, including unexpected English.

## Reading the output

Each variant uses CSS pixels and a root font percentage. The two media settings
vary independently. Each state is a held observation, not a benchmark.
The on state uses the live guest server. The other job pictures use contract
snapshots for the same checked entry. They test rendering, not legal transitions
between outcomes or the DOS checker. Power snapshots and cut polling are separate.
Door scenarios describe replies, which can share the same visible message.
The proof page is English. It includes the visible calculator and comparison frames.
The learner runs in the browser and is paused to avoid moving labels during axe.

The text probe checks intersecting ranges against canvas glyph bounds.
When bounds intersect, both runs are painted into alpha masks to check for common ink pixels. The sticky footer masks the scrolling form.
Canvas lettering is outside this probe. English matches use the two English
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
