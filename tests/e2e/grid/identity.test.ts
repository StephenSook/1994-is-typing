import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const build = 'a'.repeat(40);
const row = { build, shard: 0, lang: 'en', group: 'jobs', state: 'idle', v: 0,
  variant: { width: 390, height: 844, visualHeight: 844, seated: false, reduce: false, forced: false, scale: 100 },
  faults: [], errors: [] };
for (const [label, patch] of Object.entries({
  language: { lang: 'de' }, index: { shard: 3 }, build: { build: 'b'.repeat(40) },
  size: { variant: { ...row.variant, width: 320 } }, missing: { variant: undefined },
})) test('reject a shard with the wrong ' + label, () => {
  const dir = mkdtempSync(join(tmpdir(), 'grid-identity-'));
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ build }));
  writeFileSync(join(dir, '0.jsonl'), JSON.stringify({ ...row, ...patch }));
  const result = spawnSync(process.execPath, [join(import.meta.dirname, 'report.ts')], {
    env: { ...process.env, GRID: dir, GRID_REPORT: join(dir, 'report.json') }, encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Wrong shard 0/);
});
