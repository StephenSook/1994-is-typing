// @vitest-environment node
// A file that nobody can open, and a table that makes our fast reader break down. Each is named, and the rest of the folder is still read.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import fresh from 'virtual:fresh-reader';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readScreen } from '../../src/extras/fit/screen';
import { weigh } from '../../src/extras/fit/verdict';
import type { Files, Rules } from '../../src/setup/rules';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { walk } from '../../src/setup/folder';
import { KNOWN } from '../../src/setup/known-lists';
import { steadyRules } from '../../src/setup/readers';
import { screen } from '../../src/setup/screens';
import { UNOPENED } from '../../src/setup/shapes';
import { brittle, change, crash, exe, fileOf, judge, readers, real, web } from './kit';

beforeAll(async () => { await readers(); });
const shut = (files: Files, name: string) => change(files, name, () => UNOPENED);

describe('a file that the browser cannot open', () => {
  it('a data file is named, what the program tells by itself stays, and about the rest we say that it was not checked', async () => {
    const got = await judge(shut(real('sccv'), 'CVBCLIEN.DBF'));
    expect(got.files).toEqual(['unread CVBCLIEN.DBF', 'rest']);
    expect(got.system).toEqual(['dos SCCV.EXE']);
    // It is there, so it is not missing. Nobody saw what is in it, so it is not another one, and the folder is not the same as ours either.
    expect(got.all.filter((f) => f.point === 'known')).toEqual([]);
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
    expect((await judge(change(real('sccv'), 'CVBCLIEN.DBF', () => new Uint8Array(0)))).files).toContain('unchecked CVBCLIEN.DBF');
  });
});

describe('on the way in', () => {
  it('a dropped folder keeps the file, or the folder in it, that the browser does not hand over', async () => {
    const entry = (fullPath: string, more: object) => ({ isFile: true, isDirectory: false, fullPath, ...more }) as unknown as FileSystemEntry;
    const list = (fullPath: string, all?: FileSystemEntry[]) => entry(fullPath, { isFile: false, isDirectory: true, createReader: () => ({ readEntries: (done: (e: FileSystemEntry[]) => void, fail: () => void) => { if (all) done(all.splice(0)); else fail(); } }) });
    const got = await walk([list('/S', [
      entry('/S/A.EXE', { file: (done: (f: File) => void) => { done(new File(['x'], 'A.EXE')); } }), entry('/S/B.DBF', { file: (_: unknown, fail: () => void) => { fail(); } }), list('/S/OLD'),
    ])]);
    expect((got as { path: string; file?: File }[]).map(({ path, file }) => [path, !!file]).sort()).toEqual([['/S/A.EXE', true], ['/S/B.DBF', false], ['/S/OLD', false]]);
  });
});

it('the table that our reader once broke down over is read like any other', async () => {
  const got = await judge([['S/A.EXE', exe()], ['S/CRASH.DBF', crash()]]);
  expect(got.files).toEqual(['opened CRASH.DBF']);
});
describe('a table that makes our fast reader break down', () => {
  const { Instance } = WebAssembly;
  beforeAll(() => { brittle(WebAssembly); });
  afterAll(() => { WebAssembly.Instance = Instance; });
  const wasm = () => WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(resolve(web, 'src/setup/rules/watch_bg.wasm.pack')))));
  it('is named, and with a fresh reader all tables behind it are still read, and screens too', async () => {
    // With the one reader that we had before, the table after it is lost as well.
    const old = fresh(await wasm());
    const askOld = (b: Uint8Array) => { old.keep('t', JSON.stringify(['cp437', [['T.DBF', b.length]]]), b); return (JSON.parse(old.ask(JSON.stringify({ op: 'columns', folder: 't', file: 'T.DBF' }))) as { columns: unknown[] }).columns.length; };
    const ask = (rules: Rules, b: Uint8Array) => { rules.keep('t', 'cp437', [['T.DBF', b]]); return rules.ask('columns', { folder: 't', file: 'T.DBF' }).columns.length; };
    const whole = fileOf(real('sccv'), 'CVBCLIEN.DBF');
    expect(askOld(whole)).toBeGreaterThan(5);
    expect(() => askOld(crash())).toThrow(WebAssembly.RuntimeError);
    expect(() => askOld(whole)).toThrow(WebAssembly.RuntimeError);

    const rules = steadyRules(await wasm());
    const files: Files = [...real('sccv'), ['SCCV/CRASH.DBF', crash()], ['SCCV/CRASH2.DBF', crash()]];
    let opened = 0;
    const counted = { ...rules, ask: ((...to: Parameters<typeof rules.ask>) => { const got = rules.ask(...to); opened++; return got; }) as typeof rules.ask };
    const say = async (f: Files) => { opened = 0; return about(await examine(f, counted, checker, KNOWN)).filter((x) => x.point === 'files'); };
    await say(real('sccv'));
    const all = opened;
    expect(all).toBeGreaterThan(10);
    const one = await say(files.slice(0, -1));
    expect(one.map((f) => [f.when, f.values?.what])).toEqual([['unread', 'CRASH.DBF'], ['rest', undefined]]);
    // Most of them come behind CRASH in the order of names.
    expect(opened).toBe(all);
    expect(ask(rules, whole)).toBeGreaterThan(5);
    // However many of them there are, a fresh reader takes the place of each. Screens need it too.
    const other = crash();
    other[32] = 'M'.charCodeAt(0);
    for (let i = 0; i < 3; i++) expect((await say([...files, ['SCCV/CRASH3.DBF', other]])).find((f) => f.when === 'unread')?.values).toEqual({ what: 'CRASH.DBF, CRASH2.DBF, CRASH3.DBF' });
    expect(ask(rules, whole)).toBeGreaterThan(5);
    const keys = readScreen(Uint8Array.from('F1 Help\r\n', (c) => c.charCodeAt(0)));
    if ('problem' in keys) throw new Error(keys.problem);
    expect(screen(keys, rules)).toContainEqual(expect.objectContaining({ point: 'keys', when: 'some' }));
    const three = await say(real('sccv'));
    expect(three.map((f) => f.when)).toEqual(['opened']);
  });
  it('alone in its folder, it is not called a table of another kind', async () => {
    const got = about(await examine([['S/A.EXE', exe()], ['S/CRASH.DBF', crash()]], steadyRules(await wasm()), checker, KNOWN));
    expect(got.filter((f) => f.point === 'files').map((f) => f.when)).toEqual(['unread', 'rest']);
  });
  it('with a second file of its name, nobody reads it, and both are named', async () => {
    const got = about(await examine([['S/A.EXE', exe()], ['S/X/CRASH.DBF', crash()], ['S/x/CRASH.DBF', crash()]], steadyRules(await wasm()), checker, KNOWN));
    expect(got.filter((f) => f.point === 'files').map((f) => f.when)).toEqual(['twice', 'unchecked']);
  });
});
