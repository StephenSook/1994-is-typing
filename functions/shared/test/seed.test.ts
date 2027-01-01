import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const at = (path: string) => new URL(`../../../${path}`, import.meta.url);

// It needs `make wasm`. Without that there is nothing to test here, and CI runs it beside that build.
test.skipIf(!existsSync(at('crates/web/pkg-node/web.js')))('a new shop starts with the records that stand in the files', () => {
  const { start } = JSON.parse(execFileSync('node', [at('functions/shared/seed.ts').pathname, 'sccv'], { encoding: 'utf8' }));
  expect(start.sha).toBe(JSON.parse(readFileSync(at('crates/check/tests/saves/sccv.json'), 'utf8')).parent);
  expect(start.records.length).toBe(22);
  expect(start.records[0]).toMatchObject({ formId: 'customer', key: '1', values: { code: '1', name: 'SAMPLE, ANITA ABACATE' } });
});
