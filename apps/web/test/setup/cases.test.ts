// @vitest-environment node
// The faults of two reviews, each as the folder of a shop. There is no yes any more, so what counts is that each fault is named.
import { beforeAll, describe, expect, it } from 'vitest';
import { program } from '../../src/setup/shapes';
import { readScreen } from '../../src/extras/fit/screen';
import type { Files } from '../../src/learn/rules';
import { screen } from '../../src/setup/screens';
import { bytes, change, exe, fileOf, judge, readers, real, second } from './kit';

beforeAll(async () => { await readers(); });
/** What this page says about every program that nothing is seen to stop, whole or not. */
const only = 'onlyTry';
const cut = (n: number) => (b: Uint8Array) => b.slice(0, n);

describe('one file is one thing', () => {
  const sccv = real('sccv');
  it.each([['a table', 'CVBCLIEN.DBF'], ['an index', 'CVICLI1.NTX'], ['a memo file', 'CVBFORNE.DBT']])('%s called .COM or .EXE is not a program', async (_, name) => {
    for (const as of ['BOOK.COM', 'BOOK.EXE']) {
      const got = await judge([[`SHOP/${as}`, fileOf(sccv, name)], ['SHOP/A.DBF', fileOf(sccv, 'CVBCLIEN.DBF')]]);
      expect(got.verdict, as).toBe(only);
      expect(got.system, as).toEqual(['none']);
    }
  });
  it('an index of FoxPro called .COM is not one either', async () => {
    expect((await judge([['SHOP/BOOK.COM', fileOf(real('alankar'), 'CLIENT.CDX')], ['SHOP/A.DBF', fileOf(sccv, 'CVBCLIEN.DBF')]])).system).toEqual(['none']);
  });
  it('a .COM has no head, so nobody can see that it is whole', async () => {
    for (const code of ['\xe8', '\xcd\x20', '\xb4\x09\xcd\x21']) expect(await judge([['SHOP/GO.COM', bytes(code)], ['SHOP/A.DBF', fileOf(sccv, 'CVBCLIEN.DBF')]])).toMatchObject({ verdict: only, system: ['com GO.COM'] });
  });
});

describe('one answer for one program', () => {
  const table = fileOf(real('sccv'), 'CVBCLIEN.DBF');
  it('the person says which program they start, when there are more', async () => {
    const two: Files = [['SHOP/A.EXE', exe()], ['SHOP/B.EXE', exe()], ['SHOP/A.DBF', table]];
    expect(await judge(two)).toMatchObject({ verdict: only, system: ['pick'] });
    expect((await judge(two, 'B.EXE')).system).toEqual(['dos B.EXE']);
    expect((await judge(two, 'B.EXE')).verdict).toBe(only);
  });
  it('a helper for DOS does not hide a program for Windows', async () => {
    const shop: Files = [['SHOP/SHOP.EXE', exe({ next: 'PE\0\0' })], ['SHOP/A.DBF', table]];
    expect((await judge(shop)).verdict).toBe('stops');
    const more: Files = [...shop, ['SHOP/HELP.COM', bytes('\xcd\x20')], ['SHOP/HELP.EXE', exe()]];
    expect((await judge(more)).verdict).toBe(only);
    expect((await judge(more, 'SHOP.EXE')).verdict).toBe('stops');
  });
  it('an answer about the program is never one about its files: that stands on the sheet every time', async () => {
    // SCCV beside another program and a table of that one. Nobody can see from the files whose table it is.
    const got = await judge([['SHOP/SCCV.EXE', fileOf(real('sccv'), 'SCCV.EXE')], ['SHOP/ALANKAR.EXE', fileOf(real('alankar'), 'ALANKAR.EXE')], ['SHOP/COLORS.DBF', fileOf(real('alankar'), 'COLORS.DBF')]], 'SCCV.EXE', []);
    expect(got).toMatchObject({ verdict: only, files: ['opened COLORS.DBF'] });
  });
});

describe('damage is named', () => {
  const patch = (b: Uint8Array, ...to: [at: number, n: number][]) => { const c = b.slice(); for (const [at, n] of to) new DataView(c.buffer).setUint16(at, n, true); return c; };
  it('a program whose list of places to mend does not fit, or points outside', async () => {
    const shop = real('sccv');
    for (const [what, to] of Object.entries<[number, number][]>({ 'too many': [[6, 65535], [24, 65535]], 'behind the head': [[24, 30000]], 'one too many for the head': [[6, 6600]], 'a place outside': [[30, 0xffff], [32, 0xffff]] })) {
      expect(await judge(change(shop, 'SCCV.EXE', (b) => patch(b, ...to))), what).toMatchObject({ verdict: only, system: ['broken SCCV.EXE'] });
    }
    expect((await judge(shop)).verdict).toBe(only);
  });
  it('a program for Windows that ends before its own sign', async () => {
    const table = fileOf(real('sccv'), 'CVBCLIEN.DBF');
    const win = exe({ next: 'PE\0\0' });
    new DataView(win.buffer).setUint32(60, 1024, true);
    for (const b of [win, exe({ next: 'XX' })]) expect(await judge([['SHOP/A.EXE', b], ['SHOP/A.DBF', table]])).toMatchObject({ verdict: only, system: ['broken A.EXE'] });
  });
  it('a second head that does not fit in the file', () => {
    const at = (sign: string, next: number, more: (v: DataView) => void = () => { /* nothing more */ }) => {
      const b = exe({ next: sign });
      const v = new DataView(b.buffer);
      second(b, sign, next);
      v.setUint32(60, next, true);
      more(v);
      return program('A.EXE', b).kind;
    };
    expect(at('LE\0\0', 128)).toBe('above');
    expect(at('LE\0\0', 1024 - 100)).toBe('unsure');
    expect(at('LE\0\0', 1024 - 60)).toBe('broken');
    expect(at('LE\0\0', 128, (v) => { v.setUint32(128 + 40, 7, true); })).toBe('unsure');
    expect(at('PE\0\0', 128)).toBe('windows');
    // Forty parts of 40 bytes each are more than the file holds.
    expect(at('PE\0\0', 128, (v) => { v.setUint16(128 + 6, 40, true); })).toBe('unsure');
    // Its one part ends behind the file.
    expect(at('PE\0\0', 128, (v) => { v.setUint32(128 + 248 + 16, 513, true); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { v.setUint16(128 + 24, 0, true); })).toBe('unsure');
    expect(at('NE', 128)).toBe('windows');
    expect(at('NE', 128, (v) => { v.setUint16(128 + 66, 513, true); })).toBe('unsure');
    // No part that holds bytes, and a first step that stands in none.
    expect(at('NE', 128, (v) => { v.setUint16(128 + 64, 0, true); })).toBe('unsure');
    expect(at('NE', 128, (v) => { v.setUint16(128 + 22, 2, true); })).toBe('unsure');
    expect(at('NE', 128, (v) => { v.setUint16(128 + 20, 512, true); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { v.setUint32(128 + 248 + 16, 0, true); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { v.setUint32(128 + 40, 0x1200, true); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { v.setUint32(128 + 40, 0xfff, true); })).toBe('unsure');
    // What the linker of Microsoft makes: lists, then names, then the parts in any order, and one part without bytes.
    const parts = (v: DataView, ...all: [from: number, size: number][]) => { v.setUint16(128 + 28, all.length, true); for (const n of [36, 38, 40, 42, 4]) v.setUint16(128 + n, 64 + 8 * all.length, true); all.forEach(([from, size], i) => { v.setUint16(192 + 8 * i, from, true); v.setUint16(194 + 8 * i, size, true); }); };
    const names = (v: DataView, from: number, size: number) => { v.setUint32(128 + 44, from, true); v.setUint16(128 + 32, size, true); };
    expect(at('NE', 128, (v) => { parts(v, [40, 100], [32, 128], [0, 0]); names(v, 216, 40); })).toBe('windows');
    expect(at('NE', 128, (v) => { parts(v, [40, 100], [32, 129], [0, 0]); })).toBe('unsure');
    expect(at('NE', 128, (v) => { parts(v, [40, 100], [0, 5]); })).toBe('unsure');
    expect(at('NE', 128, (v) => { parts(v, [12, 100]); })).toBe('unsure');
    expect(at('NE', 128, (v) => { names(v, 200, 313); })).toBe('unsure');
    expect(at('NE', 128, (v) => { names(v, 0, 5); })).toBe('unsure');
    expect(at('NE', 128, (v) => { v.setUint16(128 + 6, 400, true); })).toBe('unsure');
    // The same for PE: three parts in any order, the last one without bytes.
    const three = (v: DataView, ...all: [from: number, size: number][]) => { v.setUint16(128 + 6, all.length, true); all.forEach(([from, size], i) => { v.setUint32(128 + 248 + 40 * i + 12, 0x1000 * (i + 1), true); v.setUint32(128 + 248 + 40 * i + 16, size, true); v.setUint32(128 + 248 + 40 * i + 20, from, true); }); };
    expect(at('PE\0\0', 128, (v) => { three(v, [768, 256], [512, 256], [0, 0]); })).toBe('windows');
    expect(at('PE\0\0', 128, (v) => { three(v, [768, 256], [512, 257]); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { three(v, [512, 256], [0, 256]); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { three(v, [511, 256]); })).toBe('unsure');
    expect(at('PE\0\0', 128, (v) => { v.setUint32(128 + 84, 0, true); })).toBe('unsure');
    // Made for OS/2, and lists in the wrong order.
    expect(at('NE', 128, (v) => { v.setUint8(128 + 54, 1); })).toBe('unsure');
    expect(at('NE', 128, (v) => { v.setUint16(128 + 38, 70, true); })).toBe('unsure');
    expect(at('NE', 128, (v) => { v.setUint16(128 + 28, 200, true); })).toBe('unsure');
  });
  it('a part behind the program that we cannot check is said', async () => {
    expect((await judge(real('alankar'))).system).toEqual(['dos ALANKAR.EXE', 'tail ALANKAR.EXE']);
    expect((await judge(real('sccv'))).system).toEqual(['dos SCCV.EXE']);
  });
  it('a damaged table beside 22 good ones', async () => {
    const got = await judge(change(real('sccv'), 'CVBCLIEN.DBF', (b) => b.slice(0, -60)));
    expect(got.verdict).toBe(only);
    expect(got.files[0]).toBe('damaged CVBCLIEN.DBF');
  });
  it('an empty or cut index or memo file', async () => {
    const [sccv, alankar] = [real('sccv'), real('alankar')];
    for (const n of [0, 1, 512, 1024, 1500]) expect(await judge(change(sccv, 'CVICLI1.NTX', cut(n))), String(n)).toMatchObject({ verdict: only, files: expect.arrayContaining(['cut CVICLI1.NTX']) as string[] });
    for (const n of [0, 1, 1024, 1536, 2560]) expect(await judge(change(alankar, 'CLIENT.CDX', cut(n))), String(n)).toMatchObject({ verdict: only, files: expect.arrayContaining(['cut CLIENT.CDX']) as string[] });
    expect((await judge(change(sccv, 'CVBFORNE.DBT', cut(0)))).verdict).toBe(only);
    expect((await judge(change(alankar, 'CLIENT.FPT', cut(100)))).verdict).toBe(only);
  });
  it('a whole index is not called a cut one', async () => {
    for (const id of ['sccv', 'alankar', 'camera3', 'fluxo']) expect((await judge(real(id), undefined, [])).files.filter((f) => f.startsWith('cut')), id).toEqual([]);
  });
  it('a cut table of any name is named, however little is left', async () => {
    for (const n of [0, 5, 12, 32, 40, 200, 6000]) {
      const got = await judge(change(real('alankar'), 'ADDRESS.TRP', cut(n)));
      expect(got.verdict, String(n)).toBe(only);
      // In the first 12 bytes stand its kind, its day and its size. With less than that nobody can tell that it was a table, so it is only named.
      expect(got.files, String(n)).toContain(`${n < 12 ? 'unchecked' : 'damaged'} ADDRESS.TRP`);
    }
    // Alone with its name, its first 12 bytes are enough: kind, day and length of the head.
    const lone: Files = [...real('sccv'), ['SCCV/ADDRESS.XYZ', fileOf(real('alankar'), 'ADDRESS.TRP').slice(0, 32)]];
    expect((await judge(lone)).files[0]).toBe('damaged ADDRESS.XYZ');
  });
});

describe('names', () => {
  it('a damaged file is named with its folder, and a backslash is a letter of its name', async () => {
    const table = fileOf(real('sccv'), 'CVBCLIEN.DBF');
    const p = exe({ body: '\0ONE\0GO\0' });
    expect((await judge([['SHOP/A.EXE', p], ['SHOP/ONE.DBF', table], ['SHOP/X/GO.DBF', table.slice(0, 900)]])).files[0]).toBe('damaged X/GO.DBF');
    expect((await judge([['SHOP/A.EXE', p], ['SHOP/ABC\\GO.DBF', table.slice(0, 900)]])).files[0]).toBe('damaged ABC\\GO.DBF');
  });
  it('a first column with an old letter in its name is no damage', async () => {
    const shop = change(real('sccv'), 'CVCLIENT.DBF', (b) => { const c = b.slice(); c[32] = 0x82; return c; });
    expect((await judge(shop)).files[0]).toMatch(/^opened .*CVCLIENT\.DBF/);
  });
});

describe('a saved screen', () => {
  it('a text of 4,000 bytes is a text', async () => {
    const line = (text: string) => text.padEnd(78) + '\r\n';
    const b = bytes([line('F1 Help'), ...Array<string>(48).fill(line('')), line('Runtime error 200')].join(''));
    expect(b).toHaveLength(4000);
    const got = readScreen(b);
    if ('problem' in got) throw new Error(got.problem);
    expect(got.lines[0]).toBe('F1 Help');
    expect(screen(got, await readers()).map((f) => `${f.point} ${f.when}`)).toContain('screen error');
  });
  it('the bytes of the screen itself have no end mark and no new lines', () => {
    for (const sign of [0x1a, 0x0a, 0x0d, 0x0c, 0x09]) {
      const b = new Uint8Array(4000).map((_, i) => (i % 2 ? 7 : 32));
      [...'NAME'].forEach((c, i) => { b[2 * i] = c.charCodeAt(0); });
      b[20] = sign;
      [...'F1 Help'].forEach((c, i) => { b[24 * 160 + 2 * i] = c.charCodeAt(0); });
      const got = readScreen(b);
      if ('problem' in got) throw new Error(`${sign} ${got.problem}`);
      expect(got.lines, String(sign)).toHaveLength(25);
      expect(got.lines[24], String(sign)).toBe('F1 Help');
    }
  });
  it('a long text of 4,000 bytes is no screen memory, and a screen in letters for colours is', () => {
    expect(readScreen(bytes('word '.repeat(800)))).toEqual({ problem: 'noScreen' });
    const b = new Uint8Array(4000).map((_, i) => (i % 2 ? 0x70 : 32));
    b[0] = 65;
    expect(readScreen(b)).toMatchObject({ lines: ['A'] });
  });
  it('keeps an old letter at the end of a line: sign 160 is one, and no blank', () => { expect(readScreen(bytes('NOME\xa0\r\nF1'))).toMatchObject({ lines: ['NOME\xa0', 'F1'] }); });
  it('thousands of tabs are refused at once', () => {
    const from = performance.now();
    expect(readScreen(bytes(`A${'\t'.repeat(8000)}B`))).toEqual({ problem: 'noScreen' });
    expect(performance.now() - from).toBeLessThan(200);
  });
});
