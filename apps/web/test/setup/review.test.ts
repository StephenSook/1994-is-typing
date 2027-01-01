// @vitest-environment node
// The folders of the reviews. Each of them once got a favourable answer that nobody could give. Now there is no such answer, so what each test
// asks is that the fault is named, that the headline is the same as for the whole folder, and that nobody hears "these are the files of X".
import { beforeAll, describe, expect, it } from 'vitest';
import { readScreen } from '../../src/extras/fit/screen';
import type { Files } from '../../src/learn/rules';
import { program } from '../../src/setup/shapes';
import { screen } from '../../src/setup/screens';
import { weigh } from '../../src/extras/fit/verdict';
import { bytes, change, exe, fileOf, good, judge, moved, readers, real } from './kit';

beforeAll(async () => { await readers(); });
const sccv = real('sccv');
const alankar = real('alankar');
const without = (files: Files, ...names: string[]) => files.filter(([path]) => !names.includes(path.split('/').at(-1)!));
const ONLY = 'onlyTry';
const look = async (files: Files, pick?: string) => { const got = await judge(files, pick); return { ...got, said: JSON.stringify(got.all), same: got.all.some((f) => f.when === 'same') }; };

describe('files missing, foreign, doubled or emptied', () => {
  it('H1: a file of a program that we know is missing, so it is named', async () => {
    const got = await look(without(sccv, 'CVBCLIEN.DBF', 'CVICLI1.NTX'));
    expect(got.verdict).toBe(ONLY);
    expect(got.said).toContain('CVBCLIEN.DBF, CVICLI1.NTX');
  });
  it('H1: all indexes are missing', async () => {
    const got = await look(sccv.filter(([path]) => !path.endsWith('.NTX')));
    expect(got.verdict).toBe(ONLY);
    expect(got.said).toContain('CVICLI1.NTX');
  });
  it('H2: a table of another program is no reason for a better answer', async () => {
    const got = await look([['SHOP/SCCV.EXE', fileOf(sccv, 'SCCV.EXE')], ['SHOP/ALANKAR.EXE', fileOf(alankar, 'ALANKAR.EXE')], ['SHOP/COLORS.DBF', fileOf(alankar, 'COLORS.DBF')]], 'SCCV.EXE');
    expect(got.verdict).toBe(ONLY);
    expect(got.said).toContain('CVBCLIEN.DBF');
  });
  it('H3: two tables of one name are both named, and the order of the files changes nothing', async () => {
    const table = fileOf(sccv, 'CVBCLIEN.DBF');
    const files: Files = [['SHOP/SCCV.EXE', exe({ body: '\0CVBCLIEN\0' })], ['SHOP/BAK/CVBCLIEN.DBF', table], ['SHOP/DATA/CVBCLIEN.DBF', table.slice(0, -60)]];
    const all = [files, files.toReversed(), [files[2]!, files[0]!, files[1]!]];
    const got = await Promise.all(all.map((f) => look(f)));
    for (const one of got) {
      expect(one.verdict).toBe(ONLY);
      expect(one.files).toEqual(['damaged DATA/CVBCLIEN.DBF', 'twins BAK/CVBCLIEN.DBF, DATA/CVBCLIEN.DBF', 'opened BAK/CVBCLIEN.DBF']);
      expect(one.said).toBe(got[0]!.said);
    }
  });
  it('H1 again: our program under another name, without its indexes', async () => {
    const camera = real('camera3').map(([path, b]): Files[number] => [path.replace('CAM3.EXE', 'SHOP.EXE'), b]);
    expect(await look(camera)).toMatchObject({ verdict: ONLY, same: true, system: ['dos SHOP.EXE', 'tail SHOP.EXE'] });
    const less = camera.filter(([path]) => !path.endsWith('.CDX'));
    expect(camera.length - less.length).toBe(10);
    const got = await look(less);
    expect(got).toMatchObject({ verdict: ONLY, same: false });
    for (const [path] of camera) if (path.endsWith('.CDX')) expect(got.said).toContain(path.split('/')[1]);
  });
  it('H1 again: another program under the name of ours is not ours', async () => {
    expect((await look(change(sccv, 'SCCV.EXE', () => exe()))).all.filter((f) => f.point === 'known')).toEqual([]);
  });
  it('H2 again: a whole other installation in the folder changes no word of the headline', async () => {
    const bare: Files = [['SHOP/GO.EXE', exe()]];
    const more = await look([...bare, ...moved(alankar, 'SHOP/OTHER')], 'GO.EXE');
    expect(more).toMatchObject({ verdict: (await look(bare)).verdict, same: false });
    expect(more.files[0]).toMatch(/^opened OTHER\//);
  });
  it('H3 again: the stock table of the cash register with its head alone, or less', async () => {
    const shop = real('dhpos');
    expect(fileOf(shop, 'KEYSHOP.TBL')).toHaveLength(240_120);
    expect((await look(shop, 'POS.EXE')).same).toBe(true);
    for (const n of [240_119, 120, 0]) {
      const got = await look(change(shop, 'KEYSHOP.TBL', (b) => b.slice(0, n)), 'POS.EXE');
      expect(got, String(n)).toMatchObject({ verdict: ONLY, same: false });
      expect(got.all[0], String(n)).toMatchObject({ point: 'known', when: 'changed', values: { what: 'KEYSHOP.TBL' } });
    }
  });
  it('H4: a program whose body is gone behind a true head', async () => {
    const got = await look(change(sccv, 'SCCV.EXE', (b) => b.map((n, i) => (i < 26_112 ? n : 0))));
    expect(got).toMatchObject({ verdict: ONLY, system: ['broken SCCV.EXE'] });
  });
});

describe('damage that hid', () => {
  it('M1: a program for Windows without its second head, when its first head has no list of places', () => {
    const b = exe();
    const v = new DataView(b.buffer);
    v.setUint16(24, 28, true);
    v.setUint32(60, 1024, true);
    expect(program('A.EXE', b).kind).toBe('unchecked');
    // In an old program the list of places can lie over the same four bytes.
    v.setUint16(6, 10, true);
    for (let i = 0; i < 10; i++) v.setUint16(28 + 4 * i, 4 * i + 8, true);
    expect(program('A.EXE', b).kind).toBe('dos');
  });
  it('M2: a table that is cut and has a field of a strange kind is a damaged table', async () => {
    const got = await look(change(sccv, 'CVBCLIEN.DBF', (b) => { const c = b.slice(0, -60); c[43] = 0; return c; }));
    expect(got.files[0]).toBe('damaged CVBCLIEN.DBF');
  });
  it('M3: tables of which nothing is left are named by the comparison with our copy', async () => {
    const files = change(change(alankar, 'ADDRESS.TRP', (b) => b.slice(0, 1)), 'CLIENT.TRP', () => new Uint8Array(0));
    const got = await look([...files, ['ALANKAR/OTHER.DBF', fileOf(sccv, 'CVBCLIEN.DBF')]]);
    expect(got.verdict).toBe(ONLY);
    expect(got.all.find((f) => f.when === 'changed')?.values?.what).toBe('ADDRESS.TRP, CLIENT.TRP');
    expect(got.files).toContain('unchecked CLIENT.FPT');
    expect(got.files.join()).not.toMatch(/noTable|damaged/);
  });
  it('M4: the memo file of a table that has no row yet', async () => {
    const got = await look(without(sccv, 'CVBFORNE.DBT'));
    expect(got.verdict).toBe(ONLY);
    expect(got.files).toContain('noMemo CVBFORNE.DBF');
  });
  it('M4: a memo file whose table is gone', async () => {
    expect((await look(without(alankar, 'CLIENT.TRP'))).files).toContain('unchecked CLIENT.FPT');
    expect((await look([...sccv, ['SCCV/LEFT.DBT', fileOf(sccv, 'CVREPAR.DBT')]])).files).toContain('noTable LEFT.DBT');
  });
  it('M5: a serial port in small letters, and in a start file of any size', async () => {
    for (const before of ['', 'REM\r\n'.repeat(60_000)]) expect((await look([...sccv, ['SCCV/START.BAT', bytes(`${before}mode com1:9600,n,8,1\r\n`)]])).said, String(before.length)).toContain('com1 (START.BAT)');
  });
  it('M6: an error on the last row of a real screen memory, with an arrow and a colour that is also a letter', async () => {
    const b = new Uint8Array(4000).map((_, i) => (i % 2 ? 0x70 : 32));
    const put = (row: number, text: string) => { [...text].forEach((c, i) => { b[row * 160 + 2 * i] = c.charCodeAt(0); }); };
    put(0, 'F1 \x1a');
    put(24, 'Runtime error 200 at 0D3A:0091.');
    const got = readScreen(b);
    if ('problem' in got) throw new Error(got.problem);
    expect(got.lines[24]).toContain('Runtime error 200');
    expect(JSON.stringify(screen(got, await readers()))).toContain('Runtime');
  });
  it('M6: two blanks inside the error', async () => {
    const got = readScreen(bytes('Runtime  error 200 at 0D3A:0091.'));
    if ('problem' in got) throw new Error(got.problem);
    expect(JSON.stringify(screen(got, await readers()))).toContain('Runtime');
  });
  it('M1 again: a table of another kind is named as one that we cannot open', async () => {
    const q = fileOf(alankar, 'COLORS.DBF').map((n, i) => (i ? n : 0x30));
    expect((await look([['SHOP/GO.EXE', exe()], ['SHOP/DATA.DBF', fileOf(sccv, 'CVBCLIEN.DBF')], ['SHOP/Q.DBF', q]])).files).toContain('some Q.DBF');
  });
  it('M2 again: both of seven twins are named, each in both lists', async () => {
    const cut = fileOf(sccv, 'CVBCLIEN.DBF').slice(0, 418);
    const names = ['A', 'B'].flatMap((folder) => Array.from({ length: 7 }, (_, i) => `${folder}/T${i}.DBF`));
    const got = await look([['SHOP/GO.EXE', exe()], ...names.map((name): Files[number] => [`SHOP/${name}`, cut])]);
    expect(got.files).toEqual([`damaged ${names.join(', ')}`, `twins ${names.join(', ')}`]);
  });
  it('M5 again: an error behind the end mark of a saved screen', async () => {
    const got = readScreen(bytes('Menu\x1aRuntime error 200'));
    if ('problem' in got) throw new Error(got.problem);
    expect(got.lines).toEqual(['Menu', 'Runtime error 200']);
    const found = screen(got, await readers());
    expect(found).toContainEqual({ point: 'screen', when: 'error', values: { what: 'Runtime error 200' } });
    expect(weigh(good, [], found)).toMatchObject({ verdict: 'onlyTry', rows: { open: [{ point: 'screen' }] } });
  });
  it('M7: a start file full of blanks does not hold up the reader', async () => {
    const from = performance.now();
    await look([['SHOP/A.EXE', exe()], ['SHOP/GO.BAT', bytes(' '.repeat(200_000) + 'X')], ['SHOP/UP.BAT', bytes('COPY ' + '> '.repeat(100_000))]]);
    expect(performance.now() - from).toBeLessThan(1_000);
  });
});

describe('nothing read is never nothing found', () => {
  it.each<[what: string, files: Files]>([
    ['no file at all', []],
    ['only hidden and system files', [['SHOP/.DS_Store', bytes('\0\0\0\x01Bud1')], ['SHOP/Thumbs.db', bytes('\xd0\xcf\x11\xe0')], ['SHOP/desktop.ini', bytes('[.ShellClassInfo]\r\n')]]],
    ['tables without a program', sccv.filter(([path]) => path.endsWith('.DBF'))],
  ])('%s', async (_, files) => {
    const got = await look(files);
    expect(got.verdict).toBe(ONLY);
    expect(got.system).toEqual(['none']);
  });
});

/** The same small numbers for the same seed, so a red run can be run again. */
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

it('the order of the files never changes the answer', async () => {
  const shop: Files = [...change(sccv, 'CVBCLIEN.DBF', (b) => b.slice(0, 900)), ...moved(alankar, 'SCCV/OLD'), ...moved(real('dhpos'), 'SCCV/POS'), ['SCCV/GO.BAT', bytes('MODE COM1\r\nPRINT A\r\n')], ['SCCV/UP.BAT', bytes('MODE COM2\r\nPRINT B\r\n')]];
  const want = (await look(shop, 'SCCV.EXE')).said;
  for (let seed = 1; seed <= 30; seed++) {
    const roll = dice(seed);
    const mixed = shop.map((f) => [roll(), f] as const).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
    expect((await look(mixed, 'SCCV.EXE')).said, `seed ${seed}`).toBe(want);
  }
}, 60_000);

describe('any one file of a real program taken out, cut, swapped or blanked', () => {
  const TRIES = 200;
  const shops = ([['sccv', 'SCCV.EXE'], ['alankar', 'ALANKAR.EXE'], ['camera3', 'CAM3.EXE'], ['fluxo', 'FCAIXA.EXE'], ['dhpos', 'POS.EXE']] as const).map(([id, start]) => ({ id, start, files: real(id) }));
  /** One fault by the dice. Undefined when the dice chose a fault that changes nothing, or the start file itself is gone. */
  const fault = (files: Files, start: string, roll: () => number) => {
    const at = Math.floor(roll() * files.length);
    const [path, b] = files[at]!;
    const name = path.split('/').at(-1)!;
    const kind = (['removed', 'cut', 'swapped', 'blank'] as const)[Math.floor(roll() * 4)]!;
    const to = kind === 'removed' ? undefined : kind === 'cut' ? b.slice(0, Math.floor(roll() * b.length)) : kind === 'blank' ? new Uint8Array(b.length) : files[Math.floor(roll() * files.length)]![1];
    if ((!to && name === start) || (to && Buffer.compare(to, b) === 0)) return;
    return { name, kind, to, was: b, files: files.flatMap((f, i): Files => (i !== at ? [f] : to ? [[path, to]] : [])) };
  };
  it.each(shops)('$id, as one of the programs that we know: every fault is named', async ({ files, start }) => {
    const roll = dice(7);
    let n = 0;
    for (let i = 0; i < TRIES; i++) {
      const one = fault(files, start, roll);
      if (!one) continue;
      n++;
      const got = await look(one.files, start);
      expect([got.verdict, got.same], `${one.kind} ${one.name}`).toEqual([ONLY, false]);
      // Without its own bytes nobody can know the program, whatever it is called.
      if (one.name !== start) expect(JSON.stringify(got.all.filter((f) => f.point === 'known')), `${one.kind} ${one.name}`).toContain(one.name);
    }
    expect(n).toBeGreaterThan(TRIES * 0.8);
  }, 120_000);
  it.each(shops)('$id, as a program that nobody knows: what our own checks can see is named', async ({ files, start }) => {
    const roll = dice(11);
    const seen = { n: 0, named: 0 };
    for (let i = 0; i < TRIES; i++) {
      const one = fault(files, start, roll);
      if (!one) continue;
      seen.n++;
      const got = await judge(one.files, start, []);
      const label = `${one.kind} ${one.name}`;
      expect(got.verdict, label).toBe(ONLY);
      const kind = /\.(EXE|DBF|TRP|NTX|CDX|DBT|FPT)$/.exec(one.name)?.[1];
      if (!kind) continue;
      // What each check says that it sees. An index is none of them, and neither is a cut behind the last block of a memo.
      const claims = !['NTX', 'CDX'].includes(kind) && (one.kind === 'blank' || (one.kind === 'cut' && ['DBF', 'TRP', 'EXE'].includes(kind) && one.to!.length < whole(one.was, kind)));
      if (!claims) continue;
      seen.named++;
      const faults = JSON.stringify(got.all.filter((f) => ['damaged', 'unchecked', 'broken', 'tail'].includes(f.when)));
      expect(faults, label).toContain(one.name);
    }
    expect(seen.named).toBeGreaterThan(20);
  }, 120_000);
  /** How much of a table or a program its own head counts. What stands behind that is not looked at. */
  function whole(b: Uint8Array, kind: string): number {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (kind !== 'EXE') return v.getUint16(8, true) + v.getUint32(4, true) * v.getUint16(10, true);
    const last = v.getUint16(2, true);
    return v.getUint16(4, true) * 512 - (last ? 512 - last : 0);
  }
});
