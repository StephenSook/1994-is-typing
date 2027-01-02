// What the tests of the doctor share: the real programs of this repo, made-up files, and the doctor as its worker runs it. Nothing is run.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Finding, Answers } from '../../src/extras/fit/verdict';
import { weigh } from '../../src/extras/fit/verdict';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { KNOWN } from '../../src/setup/known-lists';
import { isLitter } from '../../src/setup/lists';
import type { Files, Rules } from '../../src/setup/rules';
import init, * as watch from '../../src/setup/rules/watch.js';

export const web = resolve(import.meta.dirname, '../..');
export const programs = resolve(web, '../../programs');
const compile = (pack: string) => WebAssembly.compile(new Uint8Array(gunzipSync(readFileSync(resolve(web, pack)))));
/** One reader for good. The page takes a fresh one after a break down, see readers.ts. */
async function oneReader(pack: string): Promise<Rules> {
  await init({ module_or_path: await compile(pack) });
  return {
    ask: (op, question) => JSON.parse(watch.ask(JSON.stringify({ op, ...question }))) as never,
    keep: (folder, letters, files) => { watch.keep(folder, JSON.stringify([letters, files.map(([name, b]) => [name, b.length])]), Buffer.concat(files.map(([, b]) => b))); },
    forget: watch.forget,
  };
}
let loaded: Promise<Rules> | undefined;
export const readers = () => loaded ??= (async () => {
  await checker.default({ module_or_path: await compile('src/local/checker/web_bg.wasm.pack') });
  return oneReader('src/setup/rules/watch_bg.wasm.pack');
})();

export const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
/** A real shop's folder, program and files together. */
export const real = (id: string): Files => ['files', 'book'].flatMap((part) => {
  const folder = resolve(programs, id, part);
  return readdirSync(folder).filter((name) => !isLitter(name)).map((name): Files[number] => [`${id.toUpperCase()}/${name}`, new Uint8Array(readFileSync(resolve(folder, name)))]);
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
  if (next) { v.setUint16(24, 0x40, true); v.setUint32(60, 128, true); b.set(bytes('This program requires Microsoft Windows.'), 72); second(b, next, 128); }
  b.set(bytes(body), 512);
  // Its last step. A program of zeros alone is no program.
  b.set(bytes('\xb4\x4c\xcd\x21'), 1016);
  return b;
}

/** A whole second head with one part, for the letters PE, NE and LE. Of other letters only themselves. */
export function second(b: Uint8Array, sign: string, at: number) {
  b.set(bytes(sign), at);
  const v = new DataView(b.buffer);
  const word = (n: number, to: number) => { if (at + n + 2 <= b.length) v.setUint16(at + n, to, true); };
  if (sign.startsWith('PE')) { word(6, 1); word(20, 224); word(24, 0x10b); word(40, 0x1000); word(84, 512); word(248 + 12, 0x1000); word(248 + 16, 512); word(248 + 20, 512); }
  if (sign.startsWith('NE')) { word(22, 1); word(28, 1); word(34, 64); for (const n of [36, 38, 40, 42, 4]) word(n, 72); word(50, 4); word(54, 2); word(64, 32); word(66, 512); }
  if (sign.startsWith('LE')) { word(8, 2); word(20, 1); word(40, 4096); word(64, 176); word(68, 1); }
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

/** Our fast reader broke down over this whole table once: it looked for the next number of a counter, and behind this one there is none.
    That fault is gone. So `brittle` lets the reader break down over it, in the same way. */
export function crash(): Uint8Array {
  const rows = ['1', '18446744073709551615', '5'];
  const b = new Uint8Array(32 + 32 + 2 + rows.length * 21 + 1);
  const v = new DataView(b.buffer);
  b.set([3, 99, 1, 1]);
  v.setUint32(4, rows.length, true);
  v.setUint16(8, 66, true);
  v.setUint16(10, 21, true);
  b.set(bytes('NUMBER\0\0\0\0\0C'), 32);
  b[48] = 20;
  b[64] = 13;
  rows.forEach((row, i) => { b.set(bytes(` ${row.padEnd(20)}`), 66 + 21 * i); });
  b[b.length - 1] = 26;
  return b;
}
/** From now on each new reader stops at the table `crash`, as a fault in it stops it, and is then of no use for anything. */
export function brittle(web: typeof WebAssembly) {
  const Real = web.Instance;
  type Call = (...all: number[]) => unknown;
  web.Instance = function (module: WebAssembly.Module, imports?: WebAssembly.Imports) {
    const real = new Real(module, imports);
    const { keep, ask, forget, memory } = real.exports as unknown as { keep?: Call; ask: Call; forget: Call; memory: WebAssembly.Memory };
    if (!keep) return real;
    let [holds, broken] = [false, false];
    const unlessBroken = (call: Call): Call => (...all) => { if (broken) throw new web.RuntimeError('unreachable'); return call(...all); };
    return { exports: {
      ...real.exports,
      keep: unlessBroken((...all) => {
        holds = new TextDecoder('latin1').decode(new Uint8Array(memory.buffer, all[4]!, all[5]!)).includes('18446744073709551615');
        return keep(...all);
      }),
      ask: unlessBroken((...all) => { broken = holds; return unlessBroken(ask)(...all); }),
      forget: unlessBroken(forget),
    } };
  } as unknown as typeof Real;
  // The loader of the checker asks whether it got one of these.
  web.Instance.prototype = Real.prototype;
}

/** A whole table with one name and one place for longer words. `block`: where these words stand in its memo file. Without it there are none. */
export function table(name = 'ANNA', block = ''): Uint8Array {
  const b = new Uint8Array(32 + 64 + 2 + 21 + 1);
  const v = new DataView(b.buffer);
  b.set([0x83, 99, 1, 1]);
  v.setUint32(4, 1, true);
  v.setUint16(8, 98, true);
  v.setUint16(10, 21, true);
  b.set(bytes('NAME\0\0\0\0\0\0\0C'), 32);
  b[48] = 10;
  b.set(bytes('NOTE\0\0\0\0\0\0\0M'), 64);
  b[80] = 10;
  b[96] = 13;
  b.set(bytes(` ${name.padEnd(10)}${block.padStart(10)}`), 98);
  b[119] = 26;
  return b;
}
/** Its memo file, with words in block 1. */
export function memo(): Uint8Array {
  const b = new Uint8Array(1024);
  b[0] = 2;
  b.set(bytes('pays on Friday\x1a\x1a'), 512);
  return b;
}
