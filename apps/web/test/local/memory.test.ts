// A small broken file must not make the checker fill the memory of the phone before it says no.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import init, { read_book, records } from '../../src/local/checker/web.js';
import { map } from '../../src/local/sccv';

const pack = resolve(import.meta.dirname, '../../src/local/checker/web_bg.wasm.pack');

it('a hundred thousand records with one key are refused before they are read', async () => {
  const wasm = await init({ module_or_path: await WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(pack)))) });
  // One column of one byte: 65 bytes of head, and then the same record again and again.
  const count = 100_000;
  const file = new Uint8Array(65 + 2 * count);
  const head = new DataView(file.buffer);
  file[0] = 3;
  head.setUint32(4, count, true);
  head.setUint16(8, 65, true);
  head.setUint16(10, 2, true);
  file.set(new TextEncoder().encode('ID'), 32);
  file.set([0x4e], 43);
  file.set([1], 48);
  file.set([13], 64);
  file.set(new TextEncoder().encode(' 1'.repeat(count)), 65);
  const before = wasm.memory.buffer.byteLength;
  const meta = {
    tables: [{ file: 'ONE.DBF', reader: 'dbf', keyColumn: 'ID', layout: null }],
    storageTable: map.text.storage.table,
    files: [['ONE.DBF', file.length]],
    map: { ...map, programId: 'one', sideChanges: [], file: 'ONE.DBF', keyColumn: 'ID' },
    bookFiles: [{ file: 'ONE.DBF', role: 'table', columns: 'ID N1' }],
  };
  const answer = JSON.parse(records(JSON.stringify(meta), file)) as { Err: { code: string } };
  expect(answer.Err.code).toBe('key');
  // A page that only reads the book gets the same answer, also before any row is built.
  const read = JSON.parse(read_book(JSON.stringify({ ...meta, map: undefined, bookFiles: undefined }), file)) as { Err: { code: string; detail: string } };
  expect(read.Err).toMatchObject({ code: 'bad_header', detail: 'two records have the same key' });
  // It used to take seventy million bytes for these two hundred thousand.
  expect(wasm.memory.buffer.byteLength - before).toBeLessThan(5_000_000);
});
