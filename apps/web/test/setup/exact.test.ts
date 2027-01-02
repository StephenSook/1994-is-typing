// @vitest-environment node
// The exact inputs of the last review. Each of them once gave a sentence that the bytes do not carry.
import { beforeAll, describe, expect, it } from 'vitest';
import { readScreen } from '../../src/extras/fit/screen';
import { weigh, type Finding } from '../../src/extras/fit/verdict';
import type { Files } from '../../src/setup/rules';
import { KNOWN } from '../../src/setup/known-lists';
import { screen } from '../../src/setup/screens';
import { program } from '../../src/setup/shapes';
import { say } from '../../src/setup/words';
import { en } from '../../src/setup/words/en';
import { bytes, change, fileOf, found, judge, readers, real } from './kit';

beforeAll(async () => { await readers(); });
const none = new Uint8Array(0);
const { t } = say('en', en);
/** The sentences of the sheet with their parts, as a person reads them. Without the two signs that stand around a word from outside. */
const sheet = (folder: Finding[], shown: Finding[] = []) => {
  const { verdict, rows } = weigh({}, folder, shown);
  const part = (mark: keyof typeof rows) => rows[mark].flatMap((r) => r.lines.map((l) => t(l.rule.why, l.values).replace(/[\u2068\u2069]/g, ''))).join('\n');
  return { verdict, stops: part('stops'), open: part('open'), looked: part('looked') };
};
const SAME = 'These are the files of';
const shown = async (b: Uint8Array) => {
  const got = readScreen(b);
  if ('problem' in got) throw new Error(got.problem);
  return screen(got, await readers());
};

describe('H1: the chosen program has to be the one that the known program starts', () => {
  const shop = real('dhpos');
  const empty: Files[number] = ['DHPOS/SHOP.EXE', none];
  it('the list of ours holds an empty file, so an empty file can have its hash', () => { expect(fileOf(shop, 'KEYSHOP.DAT')).toHaveLength(0); });
  it.each<[what: string, files: Files]>([
    ['one byte in KEYSHOP.DAT', [...change(shop, 'KEYSHOP.DAT', () => bytes('\x01')), empty]],
    ['no KEYSHOP.DAT', [...shop.filter(([path]) => !path.endsWith('/KEYSHOP.DAT')), empty]],
    ['every file as it was', [...shop, empty]],
  ])('an empty SHOP.EXE, and %s', async (_, files) => {
    const all = await found(files, 'SHOP.EXE');
    expect(all.filter((f) => f.point === 'known')).toEqual([]);
    expect(sheet(all).looked).not.toContain(SAME);
  });
  it('another file of ours that is no start file does not stand for the program either', async () => {
    const tool = [...real('dhpos'), ['DHPOS/TOOL.EXE', fileOf(shop, 'KEYSHOP.TBL')]] as Files;
    expect((await found(tool, 'TOOL.EXE')).filter((f) => f.point === 'known')).toEqual([]);
  });
  it('with the true start file, the changed or missing one is named', async () => {
    expect(sheet(await found(change(shop, 'KEYSHOP.DAT', () => bytes('\x01')), 'POS.EXE')).open).toContain('Not the same as in our copy of DH Cash Register: KEYSHOP.DAT.');
    expect(sheet(await found(shop.filter(([path]) => !path.endsWith('/KEYSHOP.DAT')), 'POS.EXE')).open).toContain('but not here: KEYSHOP.DAT.');
  });
  it('a renamed program beside another file under its old name', async () => {
    const files: Files = [...change(shop, 'POS.EXE', (b) => b.slice(0, -1)), ['DHPOS/SHOP.EXE', fileOf(shop, 'POS.EXE')]];
    expect(sheet(await found(files, 'SHOP.EXE'))).toMatchObject({ looked: expect.not.stringContaining(SAME) as string, open: expect.stringContaining('DH Cash Register: POS.EXE.') as string });
  });
  it('each program that we know has its own start file in its list', () => {
    expect(KNOWN.length).toBeGreaterThanOrEqual(5);
    for (const { name, start, files } of KNOWN) expect(files.has(start), name).toBe(true);
  });
});

describe('H2: two files with one name for DOS', () => {
  const camera = real('camera3');
  const help = fileOf(camera, 'CAM3.HLP');
  it('the damaged one is not hidden by the good one', async () => {
    const got = sheet(await found([...change(camera, 'CAM3.HLP', () => none), ['CAMERA3/cam3.hlp', help]], 'CAM3.EXE'));
    expect(got.looked).not.toContain(SAME);
    expect(got.open).toMatch(/same name.*CAM3\.HLP, cam3\.hlp/);
    expect(got.open).toContain('Camera 3: CAM3.HLP.');
  });
  it('two good ones are no whole copy either, and a file in another folder is no second one', async () => {
    const two = sheet(await found([...camera, ['CAMERA3/cam3.hlp', help]], 'CAM3.EXE'));
    expect(two.looked).not.toContain(SAME);
    expect(two.open).toMatch(/same name.*CAM3\.HLP, cam3\.hlp/);
    const apart = sheet(await found([...camera, ['CAMERA3/OLD/cam3.hlp', help]], 'CAM3.EXE'));
    expect(apart.looked).toContain(SAME);
    expect(apart.open).not.toContain('same name');
  });
  it('a folder is the same for DOS too, in large and small letters', async () => {
    const shop = camera.map(([path, b]): Files[number] => [`SHOP/${path}`, b]);
    for (const b of [none, help]) {
      const got = sheet(await found([...shop, ['SHOP/camera3/cam3.hlp', b]], 'CAMERA3/CAM3.EXE'));
      expect(got.looked).not.toContain(SAME);
      expect(got.open).toContain('CAMERA3/CAM3.HLP, camera3/cam3.hlp');
    }
    // JavaScript makes MASS out of both of these. For DOS they are two folders, so nobody can say that all is the same. It is in the shop, so it is not missing.
    const apart = camera.map(([path, b]): Files[number] => [`SHOP/${path.endsWith('/CAM3.HLP') ? 'MA\u00df' : 'MASS'}/${path.split('/')[1]!}`, b]);
    const got = sheet(await found(apart, 'MASS/CAM3.EXE'));
    expect(got.looked).not.toContain(SAME);
    expect(got.open).not.toContain('but not here');
    expect(got.open).not.toContain('same name');
    // A table that stands there twice is no table in two folders.
    const table = fileOf(camera, 'FITAS.DBF');
    expect(sheet(await found([...shop, ['SHOP/camera3/fitas.dbf', table]], 'CAMERA3/CAM3.EXE')).open).not.toContain('In more than one folder');
  });
});

describe('H3: a saved text can be a live error, a history or a help page, so an error in it never stops', () => {
  const history = 'Error history\r\nRuntime error 200\r\nResolved\x1aMenu';
  it.each([
    history, history.padEnd(4000, ' '), history.padEnd(4096, ' '), 'F1 Help: How to fix\r\nRuntime error 200', 'F1 Help: How to fix Runtime error 200', 'Last Runtime error 200 resolved. Ready.',
    'Runtime error 200 at 0D3A:0091.', 'Runtime error 200', 'C:\\SHOP>GO\r\nRuntime error 200 at 0D3A:0091.\r\nC:\\SHOP>',
  ])('%j', async (text) => {
    const got = sheet(await found(real('alankar')), await shown(bytes(text)));
    expect(got).toMatchObject({ verdict: 'onlyTry', stops: '' });
    expect(got.open).toContain('Your saved screen says: Runtime error 200. Find out why before a try.');
  });
  it('two errors are both named, each once', async () => {
    expect(sheet([], await shown(bytes('Runtime error 200\r\nRuntime error 6\r\nRuntime error 200'))).open).toContain('says: Runtime error 200, Runtime error 6.');
  });
});

describe('H4: two letters are no program for Windows', () => {
  it('the cash register with NE at byte 64', async () => {
    const files = change(real('dhpos'), 'POS.EXE', (b) => { const c = b.slice(); c[60] = 0x40; c[64] = 0x4e; c[65] = 0x45; return c; });
    const got = sheet(await found(files, 'POS.EXE'));
    expect(got).toMatchObject({ verdict: 'onlyTry', stops: '' });
    expect(got.open).toMatch(/POS\.EXE.*Windows/);
  });
  it('the cash register with a whole second head whose one part is empty', async () => {
    const files = change(real('dhpos'), 'POS.EXE', (b) => {
      const c = b.slice();
      for (const [at, n] of [[60, 0x40], [64, 0x4e], [65, 0x45], [68, 0x48], [92, 1], [98, 0x40], [100, 0x48], [102, 0x48], [104, 0x48], [106, 0x48], [118, 2]] as const) c[at] = n;
      return c;
    });
    const got = sheet(await found(files, 'POS.EXE'));
    expect(got).toMatchObject({ verdict: 'onlyTry', stops: '' });
    expect(got.open).toContain('POS.EXE may be for Windows. We could not tell.');
  });
  it('the pole display program with one part inside its own head, and one that has a length and no place', async () => {
    const files = change(real('dhpos'), 'POLE.EXE', (b) => {
      const c = b.slice();
      for (const [at, n] of [[60, 0x40], [64, 0x4e], [65, 0x45], [68, 0x50], [86, 1], [92, 2], [98, 0x40], [100, 0x50], [102, 0x50], [104, 0x50], [106, 0x50], [114, 4], [118, 2], [128, 5], [130, 1], [138, 0xff], [139, 0xff]] as const) c[at] = n;
      return c;
    });
    const got = sheet(await found(files, 'POLE.EXE'));
    expect(got).toMatchObject({ verdict: 'onlyTry', stops: '' });
    expect(got.open).toContain('POLE.EXE may be for Windows. We could not tell.');
  });
  it('20,000 second heads by the dice in the real programs: none is for Windows', () => {
    const shops = ['alankar', 'camera3', 'dhpos', 'fluxo', 'sccv'].flatMap((id) => real(id)).filter(([path]) => path.endsWith('.EXE'));
    expect(shops.length).toBeGreaterThanOrEqual(18);
    // What stands behind the first 4 KB changes nothing for a second head, so every program is kept small and its own head is made to fit.
    let seed = 1994;
    const roll = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const kinds: Record<string, number> = {};
    for (let i = 0; i < 20_000; i++) {
      const b = shops[roll(shops.length)]![1].slice(0, 4096);
      const v = new DataView(b.buffer);
      v.setUint16(2, 0, true);
      v.setUint16(4, 8, true);
      v.setUint16(6, 0, true);
      v.setUint16(8, 32, true);
      v.setUint32(20, 0, true);
      const at = 64 + roll(384);
      v.setUint32(60, at, true);
      b.set(bytes(roll(2) ? 'NE' : 'PE\0\0'), at);
      for (let n = 1 + roll(20); n; n--) b[roll(512)] = roll(256);
      const { kind } = program('A.EXE', b);
      kinds[kind] = (kinds[kind] ?? 0) + 1;
    }
    expect(kinds.windows, JSON.stringify(kinds)).toBeUndefined();
    // So the dice did reach the check of the second head.
    expect(kinds.unsure).toBeGreaterThan(10_000);
  });
});

describe('what was only likely was said as if it was sure', () => {
  it.each([4000, 4096])('M1: an error before the end mark, padded to %i bytes', async (size) => {
    const b = bytes('Runtime error 200\x1aMenu'.padEnd(size, ' '));
    const got = sheet([], await shown(b));
    expect(got).toMatchObject({ verdict: 'onlyTry', open: expect.stringContaining('Runtime error 200') as string });
    // With so many letters that they fit in no line, nothing is made up out of every second one.
    const long = readScreen(bytes(`Runtime error 200\x1aMenu${'x'.repeat(100)}`.padEnd(size, ' ')));
    expect(long).toEqual({ problem: 'noScreen' });
  });
  it('M2: what the words in another program name is not said about the chosen one', async () => {
    const files: Files = [...real('alankar'), ['ALANKAR/POS.EXE', fileOf(real('dhpos'), 'POS.EXE')]];
    expect(sheet(await found(files, 'POS.EXE')).open).toContain('COM1 (POS.EXE)');
    const got = sheet(await found(files, 'ALANKAR.EXE')).open;
    expect(got).toContain('Named in this folder: COM1 (POS.EXE).');
    expect(got).not.toContain('It names');
  });
  it('M3: a program whose name does not say so', async () => {
    const got = await judge([['SHOP/SHOP.BIN', fileOf(real('camera3'), 'CAM3.EXE')]]);
    expect(sheet(got.all).looked).toContain('We did not find a DOS program that we can start.');
    expect(sheet(got.all).looked).not.toContain('No DOS program');
  });
  it('M4: a text with the name of a print helper', async () => {
    const list: Files[number] = ['ALANKAR/PRINTFIL.TXT', bytes('Grocery list')];
    expect(sheet(await found([...real('alankar'), list])).open).not.toContain('PRINTFIL');
    const helper = sheet(await found([...real('alankar'), ['ALANKAR/PRINTFIL.EXE', fileOf(real('sccv'), 'SCCV.EXE')]], 'ALANKAR.EXE')).open;
    expect(helper).toContain('PRINTFIL.EXE may print for the program.');
  });
  it('M5: seven bytes are no screen of 80 by 25, and no answer of the owner', async () => {
    const seen = await shown(bytes('F1 Help'));
    expect(sheet([], seen).looked).not.toMatch(/80|25/);
    expect(sheet([], seen).looked).toContain('One saved screen');
    expect(weigh({}, [], seen).missing).toContain('screen');
  });
});
