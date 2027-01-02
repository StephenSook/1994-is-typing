// @vitest-environment node
// Each definite sentence of the sheet stands on bytes or names that prove it. Each folder here is one that a real shop can have, and with each of
// them the sheet once said something that nobody could know. In doubt it says less: "not checked", or nothing.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Files } from '../../src/learn/rules';
import { program } from '../../src/setup/shapes';
import { bytes, change, exe, fileOf, judge, memo, readers, real, table } from './kit';

beforeAll(async () => { await readers(); });
const go: Files[number] = ['SHOP/GO.EXE', exe()];
const files = async (...list: Files) => (await judge([go, ...list])).files;
const set = (b: Uint8Array, ...to: [at: number, value: number][]) => { const out = b.slice(); for (const [at, value] of to) out[at] = value; return out; };
const DEFINITE = /damaged|noMemo|noTable|cut|maybe/;
const [alankar, sccv] = [real('alankar'), real('sccv')];

describe('damaged: only a .DBF that is a table by its own bytes', () => {
  /** The memo file of dBASE IV: the number of its next free block, its own name, and the size of a block. */
  const four = (name: string) => { const b = new Uint8Array(3 * 512); b[0] = 3; b.set(bytes(name), 8); b[21] = 2; for (const at of [512, 1024]) { b.set([0xff, 0xff, 8, 0, 12, 0, 0, 0], at); b.set(bytes('call'), at + 8); } return b; };
  it.each(['ACCOUNTS', 'BOOKKEEP', 'CUSTOMER'])('the memo file of dBASE IV is no table: %s', async (name) => {
    const pair: Files = [[`SHOP/${name}.DBF`, set(table('ANNA', '1'), [0, 0x8b])], [`SHOP/${name}.DBT`, four(name)]];
    expect((await files(...pair)).join()).not.toMatch(DEFINITE);
    expect((await files(...pair)).join()).not.toContain('.DBT');
  });
  it.each(['A.TRP', 'A.BAK', 'A.COM', 'A.DBT', 'DBF'])('a broken table under another name is not checked, and not damaged: %s', async (name) => {
    const torn = table().slice(0, 100);
    expect((await files([`SHOP/${name}`, torn], ['SHOP/GOOD.TRP', table()])).join()).not.toMatch(/damaged|opened A/);
    for (const as of ['A.DBF', 'a.dbf', 'A.Dbf']) expect(await files([`SHOP/${as}`, torn])).toContain(`damaged ${as}`);
  });
  it('a file whose name does not say that it is a table is not called a kind of table', async () => {
    const fox = set(table(), [0, 0x30]);
    expect(await files(['SHOP/A.BAK', fox])).toEqual(['unchecked A.BAK']);
    expect(await files(['SHOP/A.DBF', fox])).toContain('some A.DBF');
  });
});

describe('an index can be built again by the old program, so nothing is said about it', () => {
  it.each([0x0e, 0x26, 0x06])('an index of Clipper with the sign %i', async (sign) => {
    const list = change(sccv, 'CVICLI1.NTX', (b) => set(b, [0, sign]));
    expect((await judge(list, undefined, [])).files.map((f) => f.split(' ')[0])).toEqual(['opened']);
  });
  it('the index of the cash register, with a table of another program beside it', async () => {
    const shop = real('dhpos');
    const got = await judge([...shop, ['DHPOS/BACKUP.DBF', fileOf(real('camera3'), 'GENERO_F.DBF')]], 'POS.EXE');
    expect(got.all.some((f) => f.when === 'same')).toBe(true);
    expect(got.files).toEqual(['opened BACKUP.DBF']);
  });
  it('a changed or missing index of a program that we tested is still named', async () => {
    const known = async (list: Files) => (await judge(list)).all.filter((f) => f.point === 'known').map((f) => [f.when, f.values?.what]);
    expect(await known(change(sccv, 'CVICLI1.NTX', (b) => b.slice(0, 1024)))).toEqual([['changed', 'CVICLI1.NTX']]);
    expect(await known(sccv.filter(([path]) => !path.endsWith('CVICLI1.NTX')))).toEqual([['lacks', 'CVICLI1.NTX']]);
  });
});

describe('missing: only when nothing in the whole folder can be the other half', () => {
  const [form, words] = [fileOf(sccv, 'CVBFORNE.DBF'), fileOf(sccv, 'CVBFORNE.DBT')];
  it('is said of a table and of a memo file that stand alone', async () => {
    expect(await files(['SHOP/VISITS.DBF', form])).toContain('noMemo VISITS.DBF');
    expect(await files(['SHOP/visits.dbf', form])).toContain('noMemo visits.dbf');
    expect(await files(['SHOP/VISITS.DBT', memo()])).toContain('noTable VISITS.DBT');
  });
  it.each<[string, Files]>([
    ['the two backups of FoxPro', [['SHOP/CLIENT.BAK', fileOf(alankar, 'CLIENT.TRP')], ['SHOP/CLIENT.TBK', fileOf(alankar, 'CLIENT.FPT')]]],
    ['a report of FoxPro', [['SHOP/CLIENT.FRX', fileOf(alankar, 'CLIENT.TRP')], ['SHOP/CLIENT.FRT', fileOf(alankar, 'CLIENT.FPT')]]],
    ['a table beside a memo file with another last part', [['SHOP/CLIENT.DBF', form], ['SHOP/CLIENT.TBK', words]]],
    ['an accent in large and in small', [['SHOP/CAF\u00c9.DBF', form], ['SHOP/caf\u00e9.dbt', words]]],
    ['an accent in one sign and in two', [['SHOP/CAF\u00c9.DBF', form], ['SHOP/CAFE\u0301.DBT', words]]],
    ['an accent that was lost on one side', [['SHOP/CAFE.DBF', form], ['SHOP/CAF\u00c9.DBT', words]]],
    ['an accent that was read with another letter table', [['SHOP/CAF\u00c9.DBF', form], ['SHOP/CAF\u201a.DBT', words]]],
    ['a long name that DOS has cut', [['SHOP/CUSTOMERS.DBF', form], ['SHOP/CUSTOM~1.DBT', words]]],
    ['a memo file that was put aside', [['SHOP/VISITS.DBF', form], ['SHOP/VISITS.DBT.OLD', words]]],
    ['the other half in a folder beside it', [['SHOP/VISITS.DBF', form], ['SHOP/MEMO/VISITS.DBT', words]]],
  ])('%s', async (_, list) => {
    const got = await files(...list);
    expect(got.join()).not.toMatch(/noMemo|noTable/);
    // Neither is a table that wants a memo file opened when none stands beside it.
    expect(got.some((f) => f.startsWith('unchecked'))).toBe(true);
  });
  it('a table whose first byte says that it has no memo file does not lack one', async () => {
    expect((await files(['SHOP/A.DBF', set(table(), [0, 3])])).join()).not.toContain('noMemo');
  });
  it('a file with the name of a memo file and other bytes lacks no table', async () => {
    for (const text of ['Dear Anna', 'Dear Anna. '.repeat(100)]) expect(await files(['SHOP/A.DBT', bytes(text)])).toEqual(['unchecked A.DBT', 'other']);
  });
  it('a table under the name of a memo file is not checked, and nobody says that there is no table', async () => {
    for (const name of ['A.DBT', 'A.FPT']) expect(await files([`SHOP/${name}`, fileOf(sccv, 'CVBCLIEN.DBF')])).toEqual([`unchecked ${name}`]);
  });
  it('a file of ours that stands in another folder is not missing, and then nobody says that all is the same', async () => {
    const list = sccv.map(([path, b]): Files[number] => [path.endsWith('.EXE') ? path : path.replace('/', '/DATA/'), b]);
    const got = await judge(list);
    expect(got.all.filter((f) => f.point === 'known')).toEqual([]);
  });
});

describe('a program: what its own bytes prove', () => {
  const word = (b: Uint8Array, ...to: [at: number, n: number][]) => { const out = b.slice(); for (const [at, n] of to) new DataView(out.buffer).setUint16(at, n, true); return out; };
  const kind = (b: Uint8Array, name = 'A.EXE') => program(name, b).kind;
  it('not a whole file: nothing in it, one sign only, or a whole block less than its own head counts', () => {
    for (const b of [new Uint8Array(0), new Uint8Array(900), exe().slice(0, 27), exe().slice(0, 300), exe().slice(0, 512), exe().fill(0, 128)]) expect(kind(b), String(b.length)).toBe('broken');
  });
  it.each<[string, Uint8Array]>([
    ['the code of a .COM under the name .EXE, which DOS starts', bytes('\xb4\x09\xcd\x21\xcd\x20')],
    ['a few bytes less than the head counts, which DOS starts too', exe().slice(0, 1020)],
    ['a last page that counts 512', word(exe(), [2, 512])],
    ['a second head of a kind that we do not know', exe({ next: 'P3' })],
    ['a start that we do not understand', word(exe(), [20, 0x4000])],
  ])('not checked: %s', async (_, b) => {
    expect(kind(b)).toBe('unchecked');
    const got = await judge([['SHOP/A.EXE', b]]);
    expect(got).toMatchObject({ verdict: 'onlyTry', system: ['unchecked A.EXE'] });
    expect(got.all.some((f) => f.point === 'memory')).toBe(false);
  });
  it('an overlay file with nothing in it is not checked, for only its name calls it a part of a program', async () => {
    expect((await judge([go, ['SHOP/GO.OVL', new Uint8Array(600)]])).system).toEqual(['dos GO.EXE', 'unchecked GO.OVL']);
  });
  it.each(['PE\0\0', 'NE'])('for Windows only when its DOS part is nothing but the line that says so: %s', (next) => {
    const win = exe({ next });
    expect(kind(win)).toBe('windows');
    // Borland and others made DOS programs with the same second head. Their DOS part starts the rest.
    const silent = win.slice();
    silent.fill(0, 64, 128);
    expect(kind(silent)).toBe('unsure');
  });
  it.each(['PE\0\0', 'NE'])('only a known refusal says so, in large or small letters, and not the word Windows alone: %s', (next) => {
    const says = (text: string) => { const b = exe({ next }); b.fill(0, 64, 128); b.set(bytes(text), 72); return kind(b); };
    for (const text of ['This program cannot be run in DOS mode.', 'This program requires Microsoft Windows.', 'This program must be run under Win32']) for (const as of [text, text.toUpperCase()]) expect(says(as), as).toBe('windows');
    for (const text of ['DOS mode: Mon-Fri 9-5', 'Windows and doors', 'Win32']) expect(says(text), text).toBe('unsure');
  });
  it('a program for both has a DOS part that is a program of its own', async () => {
    const small = exe({ next: 'PE\0\0' });
    const both = new Uint8Array(8192 + small.length).fill(0x90);
    both.set(small.subarray(0, 128));
    both.set(small.subarray(128), 8192);
    both.set(bytes('\xb4\x09\xcd\x21'), 128);
    const v = new DataView(both.buffer);
    v.setUint16(4, 16, true);
    v.setUint32(60, 8192, true);
    for (const at of [8192 + 84, 8192 + 248 + 20]) v.setUint32(at, 8192 + 512, true);
    expect(kind(both)).toBe('unsure');
    expect((await judge([['SHOP/A.EXE', both]])).verdict).toBe('onlyTry');
  });
  it('a word in a program does not prove that it needs more memory', async () => {
    const memory = async (b: Uint8Array) => (await judge([['SHOP/A.EXE', b]])).all.filter((f) => f.point === 'memory').map((f) => f.when);
    expect(await memory(exe({ body: 'Not for use with DOS/4GW' }))).toEqual(['unchecked']);
    expect(await memory(exe({ next: 'LE\0\0' }))).toEqual(['above']);
  });
  it('a table or a text with the name of a maker names no hardware key', async () => {
    const key = async (name: string) => (await judge([go, [`SHOP/${name}`, table()]])).all.some((f) => f.point === 'key');
    for (const name of ['SENTINEL.DBF', 'HASPEL.TXT', 'HASPAID.EXE', 'HASPRICE.EXE', 'KEYLOKER.COM']) expect(await key(name), name).toBe(false);
    for (const name of ['HASPDOS.SYS', 'hardlock.vxd', 'SENTINEL.386', 'SENTDOS.SYS']) expect(await key(name), name).toBe(true);
  });
});
