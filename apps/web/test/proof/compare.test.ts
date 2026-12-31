// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { initSync } from '../../src/local/checker/web.js';
import { maxBytes, maxCells } from '../../src/proof/limits';
import { proofHtml } from '../../src/proof/build';
import { readNumbers, REPO } from '../../src/proof/numbers';

const read = (path: string) => readFileSync(join(REPO, path));
const page = proofHtml();
initSync({ module: Uint8Array.from(gunzipSync(read('apps/web/src/local/checker/web_bg.wasm.pack'))) });
const data = readNumbers();
const before = read('programs/sccv/book/CVBCLIEN.DBF');
const events: { t: string; file: string; at: number; hex: string }[] = JSON.parse(read(data.picture.file).toString()).value;
const changes = events.filter(e => e.t === 'bytes' && e.file === 'CVBCLIEN.DBF');
const after = Buffer.alloc(Math.max(...changes.map(e => e.at + e.hex.length / 2)));
before.copy(after);
for (const change of changes) after.write(change.hex, change.at, 'hex');

it('offers the local comparison with the limit in plain HTML', () => {
  expect(page).toContain('<summary>Compare two files</summary>');
  expect(page).toContain('Files never leave your browser');
  expect(page).toContain('/proof/compare.html');
  expect(data.fileMiB * 1024 ** 2).toBe(maxBytes);
  expect(page).toContain(data.fileMiB + ' MiB');
  expect(data.fileCells).toBe(maxCells);
  expect(page).toContain(maxCells.toLocaleString('en-US') + ' cells');
  expect(page).toContain('CP860');
});

it('the shipped checker compares the original DBF with the recorded save in both directions', async () => {
  const { compareFiles } = await import('../../src/proof/dbf');
  const rows = (f: Buffer) => f.readUInt32LE(4);
  expect(rows(after)).toBe(rows(before) + 1);
  expect(compareFiles(before, after)).toBe(rows(before) + ' live rows before, ' + rows(after) + ' after. 1 added, 0 changed, 0 deleted. Header changed.');
  expect(compareFiles(after, before)).toContain('0 added, 0 changed, 1 deleted');
  expect(compareFiles(before, before)).toContain('0 added, 0 changed, 0 deleted.');
  const edited = Buffer.from(after);
  const last = edited.readUInt16LE(8) + rows(before) * edited.readUInt16LE(10);
  edited.write('<img src=x>', last + 6);
  expect(compareFiles(after, edited)).toContain('0 added, 1 changed, 0 deleted.');
  expect(compareFiles(after, edited)).not.toContain('<img');
  edited[last + 1] = edited[last + 1]! ^ 1;
  expect(compareFiles(after, edited)).toMatch(/flagged/);
  edited[last] = 42;
  expect(compareFiles(after, edited)).toContain('0 added, 0 changed, 1 deleted');
});

it('rejects short, mismatched, oversized and excessive tables without returning any record data', async () => {
  const { compareFiles } = await import('../../src/proof/dbf');
  expect(maxBytes).toBe(1024 ** 2);
  const huge = Buffer.from(before);
  huge.writeUInt32LE(0xffffffff, 4);
  const different = Buffer.from(before);
  different.write('BAD', 64);
  for (const file of [before.subarray(0, 30), before.subarray(0, -5), Buffer.alloc(maxBytes + 1), huge, Buffer.from('<script>bad</script>')]) {
    expect(compareFiles(before, file)).toMatch(/Choose|smaller/);
    expect(compareFiles(file, before)).toMatch(/Choose|smaller/);
  }
  expect(compareFiles(before, different)).toMatch(/layout/);
});
