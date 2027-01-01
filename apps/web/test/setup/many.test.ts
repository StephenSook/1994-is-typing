// @vitest-environment node
// One odd file must never take away the answer about the others, and a large folder must not take longer than the page waits.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Files } from '../../src/learn/rules';
import { program } from '../../src/setup/shapes';
import { bytes, exe, fileOf, found, judge, memo, readers, real } from './kit';

beforeAll(async () => { await readers(); });
afterEach(() => { vi.restoreAllMocks(); });
const camera = real('camera3');

/** A helper for Windows of which only the first 512 bytes are left: its list of parts would begin right behind them. */
function setup(): Uint8Array {
  const b = new Uint8Array(512);
  for (const [at, n] of [
    [0, 0x4d], [1, 0x5a], [2, 0xc0], [3, 1], [4, 1], [8, 4], [24, 0x40], [60, 0xc0], [61, 1], [64, 0xb8], [65, 1], [66, 0x4c], [67, 0xcd], [68, 0x21], [448, 0x4e], [449, 0x45], [452, 0x48], [470, 1], [476, 1],
    [482, 0x40], [484, 0x48], [486, 0x48], [488, 0x48], [490, 0x48], [498, 4], [502, 2],
  ] as const) b[at] = n;
  return b;
}

describe('a file that is cut', () => {
  it('a helper for Windows cut after 512 bytes leaves the program beside it alone', async () => {
    const got = await judge([...camera, ['CAMERA3/SETUP.EXE', setup()]], 'CAM3.EXE');
    expect(got.system).toContain('dos CAM3.EXE');
    expect(got.all.some((f) => f.when === 'same')).toBe(true);
    expect((await judge([...camera, ['CAMERA3/SETUP.EXE', setup()]], 'SETUP.EXE')).system).toEqual(['maybeWindows SETUP.EXE']);
  });
  const all = ['alankar', 'camera3', 'dhpos', 'fluxo', 'sccv'].flatMap((id) => real(id));
  const kinds = [...new Set(all.flatMap(([path]) => /\.[^./]*$/.exec(path) ?? []))];
  const cases = [
    ...all.filter(([path]) => path.endsWith('.EXE')),
    // One whole file of every other kind too.
    ...kinds.filter((kind) => kind !== '.EXE').map((kind) => all.find(([path, b]) => path.endsWith(kind) && b.length > 600) ?? all.find(([path]) => path.endsWith(kind))!),
    ...['', 'PE\0\0', 'NE', 'LE\0\0'].map((next): Files[number] => [`KIT/HEAD${next.slice(0, 2)}.EXE`, exe({ next })]),
  ];
  it('is there for every real program, every head of our kit and every kind of file', () => { expect(cases.length).toBeGreaterThan(18 + 4 + 5); });
  it.each(cases)('%s, at each length from 0 to 1,100', async (path, whole) => {
    const name = path.split('/').at(-1)!;
    const lengths = Array.from({ length: Math.min(1100, whole.length) + 1 }, (_, n) => n);
    // The second time its first head says that this is all of it. Only then does anybody read its second head.
    const cuts = lengths.map((n) => whole.slice(0, n));
    if (name.endsWith('.EXE')) cuts.push(...lengths.slice(28).map((n) => { const b = whole.slice(0, n); const v = new DataView(b.buffer); v.setUint16(2, n % 512, true); v.setUint16(4, Math.ceil(n / 512), true); return b; }));
    for (const [at, b] of cuts.entries()) {
      const n = `${String(b.length)} bytes, cut ${String(at)}`;
      if (name.endsWith('.EXE')) expect(() => program(name, b), n).not.toThrow();
      const got = await found([['SHOP/GO.EXE', exe()], [`SHOP/${name}`, b]], 'GO.EXE');
      expect(got, n).toContainEqual({ point: 'system', when: 'dos', values: { what: 'GO.EXE' } });
      expect(got.some((f) => f.when === 'unread'), n).toBe(false);
    }
  }, 60_000);
});

it.each(['BAD.EXE', 'BAD.DBF', 'BAD.NTX', 'BAD.OVL', 'BAD.BAT', 'BAD.TXT'])('a file that our reader falls over is named, and the program is still judged: %s', async (name) => {
  const bad = Object.defineProperty(new Uint8Array(900), 'length', { get: () => { throw new RangeError('outside'); } });
  const got = await judge([...camera, [`CAMERA3/${name}`, bad]], 'CAM3.EXE');
  expect(got.files).toContain(`unread ${name}`);
  expect(got.system).toEqual(['dos CAM3.EXE', 'tail CAM3.EXE']);
  // What is in it can change what the others mean together, so about them nothing is said.
  expect(got.files.at(-1)).toBe('rest');
  expect(got.files).toHaveLength(2);
});

it('a memo file or a table that our reader falls over is there, so nobody is told that it is missing', async () => {
  const bad = Object.defineProperty(new Uint8Array(900), 'length', { get: () => { throw new RangeError('outside'); } });
  const shop = real('sccv');
  const [table, memo] = [fileOf(shop, 'CVBFORNE.DBF'), fileOf(shop, 'CVBFORNE.DBT')];
  const go: Files[number] = ['SHOP/GO.EXE', exe()];
  expect((await judge([go, ['SHOP/A.DBF', table], ['SHOP/A.DBT', bad]])).files).toEqual(['unread A.DBT', 'rest']);
  expect((await judge([go, ['SHOP/A.DBF', bad], ['SHOP/A.DBT', memo]])).files).toEqual(['unread A.DBF', 'rest']);
});

it('a memo file beside what may be left of its table does not lack one, and nobody checked it', async () => {
  const got = await judge([['SHOP/GO.EXE', exe()], ['SHOP/A.XYZ', bytes('left')], ['SHOP/A.DBT', fileOf(real('sccv'), 'CVBFORNE.DBT')]]);
  expect(got.files).toEqual(['unchecked A.DBT', 'other']);
});

it('a trouble in the program itself is named before the same one in a program beside it', async () => {
  const body = 'HASP COM1 \xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1';
  const all = await found([['SHOP/A.EXE', exe({ body })], ['SHOP/B.EXE', exe({ body })]], 'B.EXE');
  for (const point of ['key', 'serial', 'error200']) expect(all.find((f) => f.point === point)?.values?.what, point).toContain('B.EXE');
});

const N = 5_000;
const table = fileOf(real('sccv'), 'CVBCLIEN.DBF');
const numbered = (name: (n: string) => string, b: (n: number) => Uint8Array, n: number) => Array.from({ length: n }, (_, i): Files[number] => [`CAMERA3/${name(String(i + 1).padStart(5, '0'))}`, b(i + 1)]);
/** One of the 4,096 ways to write one name of twelve letters. */
const cased = (n: number) => [...'invoicesbook'].map((c, i) => ((n >> i) & 1 ? c.toUpperCase() : c)).join('');
/** The largest folders that the page takes, each full of another kind of file. */
const FOLDERS: [what: string, files: () => Files][] = [
  ['invoices as text', () => [...camera, ...numbered((n) => `accounts/archive/retail/invoices/printed/inv${n}.txt`, (n) => bytes(`Invoice ${n}\r\n`), N - camera.length)]],
  ['programs', () => [...camera, ...numbered((n) => `P${n}.EXE`, () => exe(), N - camera.length)]],
  ['programs that are not whole', () => [...camera, ...numbered((n) => `P${n}.EXE`, () => bytes('MZ'), N - camera.length)]],
  ['tables', () => [...camera, ...numbered((n) => `T${n}.DBF`, () => table.slice(0, 900), N - camera.length)]],
  ['indexes and memo files without a table', () => [...camera, ...numbered((n) => `T${n}.${Number(n) % 2 ? 'DBT' : 'CDX'}`, () => bytes('x'), N - camera.length)]],
  ['whole memo files without a table', () => [...camera, ...numbered((n) => `M${n}.DBT`, () => memo(), N - camera.length)]],
  ['tables and memo files whose names differ only in large and small letters', () => [...camera, ...numbered((n) => `${cased(Number(n) >> 1)}.${Number(n) % 2 ? 'DBT' : 'DBF'}`, (n) => (n % 2 ? bytes('x') : table.slice(0, 900)), N - camera.length)]],
  ['one name in many folders', () => [...camera, ...numbered((n) => `F${n}/T.DBF`, () => table.slice(0, 900), N - camera.length)]],
];
it.each(FOLDERS)('a folder of 5,000 files is looked through a few times, not once for each file: %s', async (what, make) => {
  const files = make();
  expect(files).toHaveLength(N);
  const count = { folds: 0, looks: 0 };
  // Far over what is needed, and far under 5,000 times 5,000. Stops at once, for the slow way would take minutes.
  const most = 100 * N;
  const see = (what: 'folds' | 'looks', n: number) => { count[what] += n; if (count[what] > most) throw new Error(`more than ${most} ${what}`); };
  const replace = String.prototype.replace;
  vi.spyOn(String.prototype, 'replace').mockImplementation(function (this: string, ...to: unknown[]) { see('folds', 1); return Reflect.apply(replace, this, to) as string; });
  for (const name of ['some', 'filter', 'find', 'every', 'map', 'flatMap', 'reduce', 'includes'] as const) {
    const was = Array.prototype[name] as (...all: unknown[]) => unknown;
    vi.spyOn(Array.prototype, name).mockImplementation(function (this: unknown[], ...all: unknown[]) { see('looks', this.length); return Reflect.apply(was, this, all); } as never);
  }
  let got;
  try { got = await found(files, 'CAM3.EXE'); } finally { vi.restoreAllMocks(); }
  // With two names that are one for DOS, nobody can say that a program is the same as ours.
  expect(got.some((f) => f.when === 'same')).toBe(!what.includes('differ'));
  expect(got.some((f) => f.when === 'twice')).toBe(what.includes('differ'));
  expect(count.folds).toBeGreaterThan(N);
  expect(count.folds).toBeLessThan(20 * N);
}, 120_000);
