// @vitest-environment node
// "Damaged" is said only of a table with a broken place in its own bytes. An owner who hears it about a healthy customer file does not come back.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, expect, it, vi } from 'vitest';
import { weigh } from '../../src/extras/fit/verdict';
import type { Files, Rules } from '../../src/learn/rules';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { LIMIT, readAll, walk, type Picked } from '../../src/setup/folder';
import { KNOWN } from '../../src/setup/known-lists';
import { steadyRules } from '../../src/setup/readers';
import { shapeOf } from '../../src/setup/shapes';
import { bytes, change, crash, exe, fileOf, judge, memo, readers, real, table, web } from './kit';

vi.mock('virtual:fresh-reader', async (real) => ({ default: (await import('./falls')).falls((await real<typeof import('virtual:fresh-reader')>()).default) }));
const isTable = (path: string, b: Uint8Array) => shapeOf(path, b, new Set()) === 'table';
const pack = () => WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(resolve(web, 'src/learn/rules/watch_bg.wasm.pack')))));
let rules: Rules;
beforeAll(async () => { rules = await readers(); });
const SHOPS = ['sccv', 'fluxo', 'alankar', 'camera3', 'dhpos'];
const u16 = (b: Uint8Array, at: number) => b[at]! + 256 * b[at + 1]!;
const files = async (list: Files, pick?: string) => (await judge(list, pick)).files;
const set = (b: Uint8Array, ...to: [at: number, value: number][]) => { const out = b.slice(); for (const [at, value] of to) out[at] = value; return out; };
const stem = (path: string) => path.replace(/\.[^.]*$/, '');

/** Every table of the five programs with its memo file. One of them, IMPRESS.DBF of Fluxo, was damaged when we found it. */
const tables = () => SHOPS.flatMap((id) => {
  const all = real(id);
  return all.filter(([path, b]) => isTable(path, b) && !path.endsWith('/IMPRESS.DBF'))
    .map(([path, b]) => ({ path, b, beside: all.filter(([other]) => other !== path && stem(other) === stem(path) && /\.(DBT|FPT)$/i.test(other)) }));
});
/** The same table with `n` rows, each like its first one, so the first column says the same in all. */
function grown(b: Uint8Array, n: number): Uint8Array {
  const [head, width] = [u16(b, 8), u16(b, 10)];
  const row = b[4]! + b[5]! + b[6]! + b[7]! ? b.slice(head, head + width) : new Uint8Array(width).fill(32);
  const out = new Uint8Array(head + n * width + 1);
  out.set(b.subarray(0, head));
  new DataView(out.buffer).setUint32(4, n, true);
  out.set(row, head);
  // Each step copies what is there already.
  for (let have = width; have < n * width; have *= 2) out.copyWithin(head + have, head, head + Math.min(have, n * width - have));
  out[out.length - 1] = 26;
  return out;
}
const fields = (b: Uint8Array) => Math.floor((u16(b, 8) - 33) / 32);

it('no healthy table of the five programs is damaged, whatever it is called and however often a row stands in it', async () => {
  const wrong: string[] = [];
  let n = 0;
  for (const { path, b, beside } of tables()) {
    const name = path.split('/')[1]!;
    const go = async (what: string, called: string, t: Uint8Array) => {
      const ending = (p: string) => (called === called.toLowerCase() ? p.toLowerCase() : p);
      const got = await files([[`S/${called}`, t], ...beside.map(([p, m]): Files[number] => [`S/${stem(called)}.${ending(p.split('.').at(-1)!)}`, m])]);
      n++;
      if (got.join().includes('damaged')) wrong.push(`${path} ${what}: ${got.join(' | ')}`);
    };
    for (const called of [name, name.toLowerCase(), `${stem(name)}.BAK`, `${stem(name)}.cfg`]) {
      await go('renamed', called, b);
      await go('three times the same row', called, grown(b, 3));
    }
  }
  expect(wrong).toEqual([]);
  expect(n).toBeGreaterThan(300);
}, 300_000);
it('a healthy table with more rows than we can read at once is not damaged', async () => {
  const wrong: string[] = [];
  let n = 0;
  // One for each size of row: what the reader refuses is the number of its rows and columns.
  const sizes = new Map(tables().map((t) => [`${u16(t.b, 10)} ${fields(t.b)}`, t]));
  for (const { path, b, beside } of sizes.values()) {
    const rows = Math.ceil(2_000_000 / fields(b)) + 1;
    if (u16(b, 8) + rows * u16(b, 10) > LIMIT) continue;
    const got = await files([[`S/${path.split('/')[1]!}`, grown(b, rows)], ...beside.map(([p, m]): Files[number] => [`S/${p.split('/')[1]!}`, m])]);
    n++;
    if (got.join().includes('damaged')) wrong.push(`${path}: ${got.join(' | ')}`);
  }
  expect(wrong).toEqual([]);
  expect(n).toBeGreaterThan(5);
}, 600_000);
it('no strange backup beside the tables is damaged', async () => {
  for (const id of SHOPS) {
    const all = real(id);
    const one = all.find(([path, b]) => isTable(path, b) && !path.endsWith('/IMPRESS.DBF'))?.[1] ?? table('ANNA');
    // Each other file of the program once more, under the last part of a name that a table has too.
    const copies = all.filter(([path, b]) => !isTable(path, b)).map(([path, b]): Files[number] => [`${path.replace('.', '_')}.BAK`, b]);
    expect(copies.length).toBeGreaterThan(3);
    const got = await files([...all, [`${all[0]![0].split('/')[0]!}/TABLE.BAK`, one], ...copies], id === 'dhpos' ? 'POS.EXE' : undefined);
    expect(got.filter((f) => f.startsWith('damaged')), id).toEqual(id === 'fluxo' ? ['damaged IMPRESS.DBF'] : []);
  }
}, 120_000);
it('a file that only another one makes a table goes to no reader, so it cannot make one fall over and take the comparison away', async () => {
  const shop = real('camera3');
  const list: Files = [...shop, ['CAMERA3/GENERO_F.BAK', fileOf(shop, 'GENERO_F.DBF')], ['CAMERA3/CAM3.BAK', fileOf(shop, 'CAM3.HLP')], ['CAMERA3/CAM3_2.BAK', set(fileOf(shop, 'CAM3.HLP'), [0, 3])]];
  const got = about(await examine(list, steadyRules(await pack()), checker, KNOWN));
  expect(got.some((f) => f.when === 'same')).toBe(true);
  expect(got.find((f) => f.when === 'unchecked')?.values).toEqual({ what: 'CAM3.BAK, CAM3_2.BAK' });
});
it('H2: several repairs of one customer, in small and in capital letters, are one healthy table', async () => {
  const shop = real('sccv');
  const twice = grown(fileOf(shop, 'CVREPAR.DBF'), 2);
  for (const name of ['CVREPAR', 'cvrepar', 'CvRepar', 'R\u00e9par']) expect(await files([[`S/${name}.DBF`, twice], [`S/${name}.DBT`, fileOf(shop, 'CVREPAR.DBT')]]), name).toContain(`opened ${name}.DBF`);
});
it('H4: a copy of the settings beside a copy of a table', async () => {
  const shop = real('camera3');
  const got = await files([...shop, ['CAMERA3/GENERO_F.BAK', fileOf(shop, 'GENERO_F.DBF')], ['CAMERA3/CAM3.BAK', fileOf(shop, 'CAM3.CFG')]]);
  expect(got).toContain('unchecked CAM3.BAK');
  expect(got.join()).not.toContain('damaged');
});

/** A name, a day, and a place for longer words. */
const two = table('ANNA', '1');
const PROOFS: [string, (b: Uint8Array) => Uint8Array][] = [
  ['its list of fields has no end', (b) => set(b, [96, 7])],
  ['its list of fields ends too early', (b) => set(b, [64, 13])],
  ['its head is longer than its fields', (b) => set(b, [64, 13], [10, 11], [4, 0]).slice(0, 98)],
  ['the size of a row is not that of its fields', (b) => set(b, [10, 22], [4, 0])],
  ['a row has a mark that no row has', (b) => set(b, [98, 33])],
  ['the last row is not whole', (b) => b.slice(0, 118)],
  ['the head is not whole', (b) => b.slice(0, 70)],
  ['only its first 12 bytes are left', (b) => b.slice(0, 12)],
];
it.each(PROOFS)('it is damaged when %s, whatever is beside it, and under another name it is not checked', async (_, harm) => {
  const t = harm(two);
  for (const [name, when] of [['A.DBF', 'damaged'], ['a.dbf', 'damaged'], ['A.BAK', 'unchecked'], ['A.TRP', 'unchecked']] as const)
    for (const beside of [[], [['S/A.DBT', memo()]], [['S/A.DBT', new Uint8Array(0)]], [['S/A.DBT', memo()], ['S/a.dbt', memo()]]] satisfies Files[]) expect((await files([[`S/${name}`, t], ...beside])).find((f) => f.startsWith(`${when} `))?.split(/[ ,]+/), name).toContain(name);
});
it('each proof is one on a real table too, and the harm is what makes it', async () => {
  const b = fileOf(real('sccv'), 'CVBCLIEN.DBF');
  const [head, width] = [u16(b, 8), u16(b, 10)];
  const of = async (t: Uint8Array) => (await files([['S/A.DBF', t]])).join();
  expect(await of(b)).not.toContain('damaged');
  for (const t of [set(b, [head + width, 0]), set(b, [64, 13]), b.slice(0, head + width + 3), set(b, [10, b[10]! - 1])]) expect(await of(t)).toContain('damaged A.DBF');
});
/** One table with one column of letters, and one row. `wide`: its real length. `behind`: what stands between its fields and its rows. */
function column(wide: number, [low, high]: [number, number], behind = 1, mark = 32): Uint8Array {
  const b = new Uint8Array(64 + behind + 1 + wide + 1).fill(32, 64 + behind);
  const v = new DataView(b.buffer);
  b.set([3, 99, 1, 1, 1]);
  v.setUint16(8, 64 + behind, true);
  v.setUint16(10, wide + 1, true);
  b.set(bytes('NAME\0\0\0\0\0\0\0C'), 32);
  b.set([low, high], 48);
  b[64] = 13;
  b[64 + behind] = mark;
  b[b.length - 1] = 26;
  return b;
}
it.each<[string, Uint8Array]>([
  ['a long text of Clipper, with its length in two bytes', column(300, [44, 1])],
  ['something else in the second byte of a length', column(10, [10, 7])],
  ['one byte more behind the fields', column(10, [10, 0], 2)],
  ['263 bytes more behind the fields', column(10, [10, 0], 264)],
  ['a row that the program has deleted', column(10, [10, 0], 1, 42)],
  ['a kind of table whose rows we do not know', set(table(), [0, 0x04], [98, 33])],
])('a healthy table stays healthy: %s', async (_, b) => {
  const got = await files([['S/A.DBF', b]]);
  expect(got.join()).toContain('A.DBF');
  expect(got.join()).not.toContain('damaged');
});
it.each<[string, Files]>([
  ['a file without one byte', [['S/A.DBF', new Uint8Array(0)]]],
  ['words under the name of a table', [['S/A.DBF', bytes('hello')]]],
  ['a table that is locked, or a change that never ended', [['S/A.DBF', set(table(), [14, 1])]]],
  ['rows in secret writing', [['S/A.DBF', set(table(), [15, 1], [98, 200])]]],
  ['bytes behind the last row', [['S/A.DBF', Uint8Array.from([...table(), 1, 2, 3])]]],
  ['a memo file that is empty', [['S/A.DBF', two], ['S/A.DBT', new Uint8Array(0)]]],
  ['a long text whose place is no number', [['S/A.DBF', table('ANNA', 'x')], ['S/A.DBT', memo()]]],
])('not checked, and not damaged: %s', async (_, list) => {
  const got = await files(list);
  expect(got.find((f) => f.startsWith('unchecked A.DBF'))).toBeDefined();
  expect(got.join()).not.toContain('damaged');
});
it('an answer of the reader that we do not know yet is no damage', async () => {
  const no = (error: object) => ({ decode: checker.decode, read_book: () => JSON.stringify({ Err: error }) });
  // With bytes behind its last row it goes to the checker.
  const long = Uint8Array.from([...table(), 1, 2, 3]);
  for (const error of [{ code: 'something_new', file: 'S' }, { code: 'bad_header', file: 'A.DBF', at: 98, detail: 'new' }, { code: 'cut_short', file: 'A.DBF', at: 5, detail: '' }, { code: 'missing', file: 'A.DBT', detail: '' }]) {
    const got = about(await examine([['S/A.DBF', long]], rules, no(error), KNOWN)).filter((f) => f.point === 'files');
    expect(got.map((f) => `${f.when} ${String(f.values?.what)}`), error.code).toContain('unchecked A.DBF');
    expect(got.some((f) => f.when === 'damaged')).toBe(false);
  }
});

const quick = (b: Uint8Array) => ({ size: b.length, arrayBuffer: () => Promise.resolve(b.buffer as ArrayBuffer) }) as unknown as File;
const stuck = { size: 1, arrayBuffer: () => new Promise(() => { /* the cloud disk has no line */ }) } as unknown as File;
const windows = exe({ next: 'PE\0\0' });
it.each([49, 50, 51, 400])('H1: %i files that never come do not hide a program for Windows', async (n) => {
  const list: Picked[] = [...Array.from({ length: n }, (_, i) => ({ path: `S/${i}.DAT`, file: stuck })), { path: 'S/WIN.EXE', file: quick(windows) }];
  expect(weigh({}, about(await examine(await readAll(list, 60), rules, checker, KNOWN))).verdict).toBe('stops');
});
it.each([48, 49, 50, 400])('H1: nor when %i of them, or as many folders, do not come while the list goes on', async (n) => {
  const never = (fullPath: string, isFile: boolean) => ({ isFile, isDirectory: !isFile, fullPath, file: () => undefined, createReader: () => ({ readEntries: () => undefined }) }) as unknown as FileSystemEntry;
  const win = (fullPath: string) => ({ isFile: true, isDirectory: false, fullPath, file: (done: (f: File) => void) => { setTimeout(() => { done(quick(windows)); }); } }) as unknown as FileSystemEntry;
  /** Gives this list, and then nothing for ever. */
  const open = (fullPath: string, list: FileSystemEntry[]) => ({ isFile: false, isDirectory: true, fullPath, createReader: () => { const left = [list]; return { readEntries: (done: (e: FileSystemEntry[]) => void) => { setTimeout(() => { const more = left.shift(); if (more) done(more); }); } }; } }) as unknown as FileSystemEntry;
  const many = (isFile: boolean) => Array.from({ length: n }, (_, i) => never(`/S/${i}${isFile ? '.DAT' : ''}`, isFile));
  for (const list of [[...many(true), win('/S/WIN.EXE')], [...many(false), win('/S/WIN.EXE')], [...many(true), open('/S/IN', [win('/S/IN/WIN.EXE')])]]) {
    const got = await walk([open('/S', list)], () => false, 60);
    if (typeof got === 'string') throw new Error(got);
    expect(weigh({}, about(await examine(await readAll(got, 60), rules, checker, KNOWN))).verdict).toBe('stops');
  }
});

it('H5: two folders whose names differ only in capitals are not compared as one', async () => {
  const shop = real('camera3');
  const split = (list: Files) => list.map(([path, b]): Files[number] => [`SHOP/${path.endsWith('.EXE') ? 'CAMERA3' : 'camera3'}/${path.split('/')[1]!}`, b]);
  for (const list of [shop, change(shop, 'CAM3.HLP', (b) => set(b, [9, 1])), shop.slice(0, -1)]) {
    const got = await judge(split(list));
    expect(got.all.filter((f) => f.point === 'known')).toEqual([]);
    expect(got.files).toContain('twice CAMERA3/, camera3/');
  }
  // Also when they stand somewhere else: nobody knows which of them the program would get.
  const beside = await judge([...shop, ['CAMERA3/OLD/A.TXT', bytes('a')], ['CAMERA3/old/B.TXT', bytes('b')]]);
  expect(beside.all.some((f) => f.when === 'same')).toBe(false);
  expect(beside.files).toContain('twice OLD/, old/');
});
it('M1: a table over which our reader falls makes the folder one that is not whole', async () => {
  for (const shop of [real('camera3'), real('camera3').slice(0, -1), change(real('camera3'), 'CAM3.HLP', (b) => set(b, [9, 1]))]) {
    const got = about(await examine([...shop, ['CAMERA3/CRASH.DBF', crash()]], steadyRules(await pack()), checker, KNOWN));
    expect(got.filter((f) => f.point === 'known' || f.point === 'files').map((f) => [f.when, f.values?.what])).toEqual([['unread', 'CRASH.DBF'], ['rest', undefined]]);
  }
});
