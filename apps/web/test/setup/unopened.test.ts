// @vitest-environment node
// A file that nobody can open, and a table that makes our fast reader break down. Each is named, and the rest of the folder is still read.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { weigh } from '../../src/extras/fit/verdict';
import type { Files } from '../../src/learn/rules';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { readAll, walk } from '../../src/setup/folder';
import { KNOWN } from '../../src/setup/known-lists';
import { steadyRules } from '../../src/setup/readers';
import { UNOPENED } from '../../src/setup/shapes';
import { change, crash, exe, fileOf, judge, readers, real, web } from './kit';

beforeAll(async () => { await readers(); });
const shut = (files: Files, name: string) => change(files, name, () => UNOPENED);

describe('a file that the browser cannot open', () => {
  it('a data file is named, and the others are still read', async () => {
    const got = await judge(shut(real('sccv'), 'CVBCLIEN.DBF'));
    expect(got.files).toContain('unread CVBCLIEN.DBF');
    expect(got.files.find((f) => f.startsWith('opened'))).toContain('CVBFORNE.DBF');
    expect(got.system).toEqual(['dos SCCV.EXE']);
    // It is there, so it is not missing. Nobody saw what is in it, so it is not another one, and the folder is not the same as ours either.
    expect(got.all.filter((f) => f.point === 'known')).toEqual([]);
  });
  it('a memo file or a table is not missing because nobody can open it', async () => {
    for (const name of ['CVBFORNE.DBT', 'CVBFORNE.DBF']) {
      const got = await judge(shut(real('sccv'), name));
      expect(got.files, name).toContain(`unread ${name}`);
      expect(got.files.filter((f) => /^(noMemo|noTable|maybe)/.test(f)), name).toEqual([]);
    }
  });
  it('the program itself gets the first line and is named once, and nothing else is said about it', async () => {
    const got = await judge(shut(real('fluxo'), 'FCAIXA.EXE'));
    expect(got.system).toEqual(['unread FCAIXA.EXE']);
    expect(got.files.some((f) => f.startsWith('unread'))).toBe(false);
    expect(got.files).toContain('damaged IMPRESS.DBF');
    for (const point of ['memory', 'known', 'serial', 'key', 'print']) expect(got.all.some((f) => f.point === point), point).toBe(false);
    expect(weigh({}, got.all).rows.open[0]!.point).toBe('system');
  });
  it('a program that cannot be opened beside the one that is started, and two at once', async () => {
    const two: Files = [['S/A.EXE', exe()], ['S/B.EXE', UNOPENED], ['S/C.DBF', UNOPENED]];
    const files = async (pick: string) => about(await examine(two, await readers(), checker, KNOWN), pick).filter((f) => f.when === 'unread').map((f) => [f.point, f.values?.what]);
    expect(await files('A.EXE')).toEqual([['files', 'B.EXE, C.DBF']]);
    expect(await files('B.EXE')).toEqual([['files', 'B.EXE, C.DBF'], ['system', 'B.EXE']]);
  });
  it('an empty file is still an empty file', async () => {
    expect((await judge(change(real('sccv'), 'CVBCLIEN.DBF', () => new Uint8Array(0)))).files).toContain('damaged CVBCLIEN.DBF');
  });
});

describe('on the way in', () => {
  const file = (name: string, read: () => Promise<ArrayBuffer>) => ({ path: `S/${name}`, file: Object.defineProperty(new File([], name), 'arrayBuffer', { value: read }) });
  const fine = (n: number) => file(String(n), () => Promise.resolve(Uint8Array.of(n).buffer));
  it('all others are read, in their order, and one without an answer does not hold them up', async () => {
    const closed = file('SHUT', () => Promise.reject(new DOMException('locked', 'NotReadableError')));
    const never = file('CLOUD', () => new Promise<ArrayBuffer>(() => { /* the cloud disk has no line */ }));
    const got = await readAll([...Array.from({ length: 60 }, (_, n) => fine(n)), closed, never, { path: 'S/GONE' }, fine(7)], 50);
    expect(got).toHaveLength(64);
    expect(got.slice(0, 60).map(([, b]) => b[0])).toEqual(Array.from({ length: 60 }, (_, n) => n));
    expect(got.filter(([, b]) => b === UNOPENED).map(([path]) => path)).toEqual(['S/SHUT', 'S/CLOUD', 'S/GONE']);
    expect(got.at(-1)![1][0]).toBe(7);
  });
  it('a dropped folder keeps the file, or the folder in it, that the browser does not hand over', async () => {
    const entry = (fullPath: string, more: object) => ({ isFile: true, isDirectory: false, fullPath, ...more }) as unknown as FileSystemEntry;
    const list = (fullPath: string, all?: FileSystemEntry[]) => entry(fullPath, { isFile: false, isDirectory: true, createReader: () => ({ readEntries: (done: (e: FileSystemEntry[]) => void, fail: () => void) => { if (all) done(all.splice(0)); else fail(); } }) });
    const got = await walk([list('/S', [
      entry('/S/A.EXE', { file: (done: (f: File) => void) => { done(new File(['x'], 'A.EXE')); } }), entry('/S/B.DBF', { file: (_: unknown, fail: () => void) => { fail(); } }), list('/S/OLD'),
    ])]);
    expect((got as { path: string; file?: File }[]).map(({ path, file }) => [path, !!file]).sort()).toEqual([['/S/A.EXE', true], ['/S/B.DBF', false], ['/S/OLD', false]]);
  });
});

describe('a table that makes our fast reader break down', () => {
  const wasm = () => WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(resolve(web, 'src/learn/rules/watch_bg.wasm.pack')))));
  it('is named, and with the spare reader all tables behind it are still read, and screens too', async () => {
    // With the one reader that we had before, the table after it is lost as well.
    const old = await readers();
    const ask = (rules: typeof old, b: Uint8Array) => { rules.keep('t', 'cp437', [['T.DBF', b]]); return rules.ask('columns', { folder: 't', file: 'T.DBF', row: 1, typed: [] }).columns.length; };
    const whole = fileOf(real('sccv'), 'CVBCLIEN.DBF');
    expect(ask(old, whole)).toBeGreaterThan(5);
    expect(() => ask(old, crash())).toThrow(WebAssembly.RuntimeError);
    expect(() => ask(old, whole)).toThrow(WebAssembly.RuntimeError);

    const rules = steadyRules(await wasm());
    const files: Files = [...real('sccv'), ['SCCV/CRASH.DBF', crash()], ['SCCV/CRASH2.DBF', crash()]];
    const say = async (f: Files) => about(await examine(f, rules, checker, KNOWN)).filter((x) => x.point === 'files');
    const one = await say(files.slice(0, -1));
    expect(one.find((f) => f.when === 'unread')?.values).toEqual({ what: 'CRASH.DBF' });
    // CVMGRUPO and all that comes behind CRASH in the order of names.
    for (const name of ['CVBCLIEN.DBF', 'CVVPEC.DBF']) expect(one.find((f) => f.when === 'opened')?.values?.what).toContain(name);
    expect(one.some((f) => f.when === 'damaged')).toBe(false);
    expect(ask(rules, whole)).toBeGreaterThan(5);
    // The same table again, and a twin of it, do not cost the spare one.
    for (let i = 0; i < 2; i++) expect((await say(files)).find((f) => f.when === 'unread')?.values).toEqual({ what: 'CRASH.DBF, CRASH2.DBF' });
    expect(ask(rules, whole)).toBeGreaterThan(5);
    // Another one does. Then the checker alone reads the tables.
    const other = crash();
    other[32] = 'M'.charCodeAt(0);
    expect((await say([...real('sccv'), ['SCCV/CRASH3.DBF', other]])).find((f) => f.when === 'unread')?.values).toEqual({ what: 'CRASH3.DBF' });
    expect(() => ask(rules, whole)).toThrow('our fast reader is gone');
    const three = await say(real('sccv'));
    expect(three.map((f) => f.when)).toEqual(['opened']);
  });
});
