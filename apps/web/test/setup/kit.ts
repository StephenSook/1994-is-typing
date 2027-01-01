// What the tests of the doctor share: the real programs of this repo, made-up files, and the doctor as its worker runs it. Nothing is run.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Finding, Answers } from '../../src/extras/fit/verdict';
import { weigh } from '../../src/extras/fit/verdict';
import { loadRules, type Files, type Rules } from '../../src/learn/rules';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { KNOWN } from '../../src/setup/known-lists';

export const web = resolve(import.meta.dirname, '../..');
export const programs = resolve(web, '../../programs');
const compile = (pack: string) => WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(resolve(web, pack)))));
let loaded: Promise<Rules> | undefined;
export const readers = () => loaded ??= (async () => {
  await checker.default({ module_or_path: await compile('src/local/checker/web_bg.wasm.pack') });
  return loadRules(await compile('src/learn/rules/watch_bg.wasm.pack'));
})();

export const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
/** A real shop's folder, program and files together. */
export const real = (id: string): Files => ['files', 'book'].flatMap((part) => {
  const folder = resolve(programs, id, part);
  return existsSync(folder) ? readdirSync(folder).map((name): Files[number] => [`${id.toUpperCase()}/${name}`, new Uint8Array(readFileSync(resolve(folder, name)))]) : [];
});
export const fileOf = (files: Files, name: string) => files.find(([path]) => path.endsWith(`/${name}`))![1];
/** The folder with one file changed, or with one more. */
export const change = (files: Files, name: string, to: (b: Uint8Array) => Uint8Array): Files => files.map(([path, b]) => [path, path.endsWith(`/${name}`) ? to(b) : b]);
export const moved = (files: Files, to: string): Files => files.map(([path, b]) => [`${to}/${path.split('/').at(-1)}`, b]);

/** A program file with a true head. `needs` is what it asks for, in bytes. */
export function exe({ needs = 100_000, body = '', next = '' } = {}): Uint8Array {
  const b = new Uint8Array(1024);
  const v = new DataView(b.buffer);
  b.set(bytes('MZ'));
  v.setUint16(4, 2, true);
  v.setUint16(8, 8, true);
  v.setUint16(10, Math.ceil((needs - 256 - (1024 - 128)) / 16), true);
  if (next) { v.setUint16(24, 0x40, true); v.setUint32(60, 128, true); b.set(bytes(next), 128); }
  b.set(bytes(body), 512);
  // Its last step. A program of zeros alone is no program.
  b.set(bytes('\xb4\x4c\xcd\x21'), 1016);
  return b;
}

/** What the sheet says about a folder. `pick`: the program that the person starts. */
export const found = async (files: Files, pick?: string, known = KNOWN): Promise<Finding[]> => about(await examine(files, await readers(), checker, known), pick);
export const good: Answers = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no', letters: 'pt' };
/** `known`: with an empty list, the program is one that we never saw. */
export const judge = async (files: Files, pick?: string, known = KNOWN) => {
  const all = await found(files, pick, known);
  const sheet = weigh(good, all);
  const named = (point: string) => all.filter((f) => f.point === point).map((f) => `${f.when} ${f.values?.what ?? ''}`.trim());
  return { verdict: sheet.verdict, missing: sheet.missing, files: named('files'), system: named('system'), all };
};
