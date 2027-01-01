import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const build = 'a'.repeat(40);
const row = { run: 12, stops: 1, desktop: 0, build, shard: 0, lang: 'en', group: 'jobs', state: 'idle', v: 0,
  variant: { width: 390, height: 844, visualHeight: 844, seated: false, reduce: false, forced: false, scale: 100 },
  faults: [], errors: [] };
for (const [label, patch] of Object.entries({
  run: { run: 11 }, language: { lang: 'de' }, index: { shard: 3 }, build: { build: 'b'.repeat(40) },
  size: { variant: { ...row.variant, width: 320 } }, missing: { variant: undefined },
})) test('reject a shard with the wrong ' + label, () => {
  const dir = mkdtempSync(join(tmpdir(), 'grid-identity-'));
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ build, run: 12 }));
  writeFileSync(join(dir, '0.jsonl'), JSON.stringify({ ...row, ...patch }));
  const result = spawnSync(process.execPath, [join(import.meta.dirname, 'report.ts')], {
    env: { ...process.env, GRID: dir, GRID_RUN: '12', GRID_REPORT: join(dir, 'report.json') }, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Wrong shard 0/);
});

test('an old directory needs its explicit run number', () => {
  const dir = mkdtempSync(join(tmpdir(), 'grid-resume-'));
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ build, run: 12 }));
  writeFileSync(join(dir, '0.jsonl'), JSON.stringify(row));
  for (const number of ['', '11', '12']) {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'report.ts')], {
      env: { ...process.env, GRID: dir, GRID_RUN: number, GRID_REPORT: join(dir, 'report.json') }, encoding: 'utf8',
    });
    if (number === '12') assert.match(result.stderr, /measured: 1,/);
    else assert.match(result.stderr, /Set GRID_RUN/);
  }
});
