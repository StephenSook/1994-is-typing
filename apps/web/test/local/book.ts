// The real starting book, the real checker, and a stand-in for the old program that writes a real record into the real file.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { loadChecker, type Checker } from '../../src/local/checker';
import type { Computer, Computers } from '../../src/local/computer';
import { Stop, type Plan } from '../../src/local/driver';
import { split } from '../../src/local/load';
import type { Files } from '../../src/local/pc.worker';
import { BOXES, map, readColumn } from '../../src/local/sccv';

const read = (name: string) => new Uint8Array(gunzipSync(readFileSync(resolve(import.meta.dirname, '../../src/local', name))));
export const { program, book } = split(read('sccv/sccv.pack'));
export const realChecker = async () => loadChecker(await WebAssembly.compile(read('checker/web_bg.wasm.pack')));

export const customers = (files: Files) => files.find(([name]) => name === map.file)![1];
const text = (words: string) => Uint8Array.from(words, (c) => c.charCodeAt(0));
/** Each column of the customer file: its name, its place in a record, its width and its kind. */
export function columns(dbf: Uint8Array) {
  const out: { name: string; at: number; width: number; kind: string }[] = [];
  for (let at = 32, place = 1; dbf[at] !== 13; at += 32) {
    out.push({ name: String.fromCharCode(...dbf.subarray(at, at + 11)).split('\0')[0]!, at: place, width: dbf[at + 16]!, kind: String.fromCharCode(dbf[at + 11]!) });
    place += dbf[at + 16]!;
  }
  return out;
}
export const shape = (dbf: Uint8Array) => { const v = new DataView(dbf.buffer, dbf.byteOffset); return { count: v.getUint32(4, true), start: v.getUint16(8, true), size: v.getUint16(10, true) }; };

/** The file with one more record, as the old program writes it. */
export function typed(files: Files, code: string, values: Record<string, string>): Files {
  const old = customers(files);
  const { count, start, size } = shape(old);
  const record = new Uint8Array(size).fill(32);
  for (const { name, at, width, kind } of columns(old)) {
    const word = name === 'CODCLI' ? code : name === 'DATCLI' ? '20261231' : values[name] ?? '';
    record.set(text(kind === 'N' ? word.padStart(width) : word), at);
  }
  const end = start + count * size;
  const now = new Uint8Array(end + size + 1);
  now.set(old.subarray(0, end));
  now.set(record, end);
  now[end + size] = 0x1a;
  new DataView(now.buffer).setUint32(4, count + 1, true);
  return files.map(([name, bytes]) => [name, name === map.file ? now : bytes]);
}

/** The same files with other words in some columns of one customer. */
export const edited = (files: Files, key: string, values: Record<string, string>): Files => files.map(([name, old]) => {
  if (name !== map.file) return [name, old];
  const { count, start, size } = shape(old);
  const now = old.slice();
  const [code] = columns(old);
  const at = Array.from({ length: count }, (_, i) => start + i * size).find((row) => String.fromCharCode(...old.subarray(row + code!.at, row + code!.at + code!.width)).trim() === key)!;
  for (const { name: column, at: from, width } of columns(old)) if (column in values) now.set(text(values[column]!.padEnd(width)), at + from);
  return [name, now];
});

/** Somebody else at the old computer. before = the program stands at its menu, and nothing of the entry was typed. after = the entry is in, and the file closed. */
export interface Person { before?(files: Files): Files; after?(files: Files): Files }

/** Shows what stands in the file, as the old program does. `typing` can hold it in the middle of an entry. */
export function oldComputers(checker: Checker, typing: (say: (key: string) => void) => Promise<void> = async () => undefined, person: Person = {}): Computers {
  return {
    make: (seen) => {
      let files: Files = [];
      let off = false;
      return {
        start: async (all) => { files = all; },
        async type(plan: Plan) {
          files = person.before?.(files) ?? files;
          seen.book(files);
          await typing((key) => seen.tell({ key, phase: 'started' }));
          if (off) throw new Error('off');
          const own = files.filter(([name]) => book.some(([n]) => n === name));
          if (checker.rows(own).some((r) => r.key === checker.decode(plan.code))) throw new Stop('stopped', 'the customer number is taken');
          const values = Object.fromEntries(BOXES.map((box, i) => [box.column, checker.decode(plan.boxes[i]!.want)]));
          if (values.NASCLI?.trim().length !== 8) values.NASCLI = '';
          values.CEPCLI = values.CEPCLI!.replace(/\D/g, '');
          const next = typed(own, checker.decode(plan.code), values);
          files = [...program, ...next];
          seen.tell({ step: 'checking' });
          files = person.after?.(files) ?? files;
        },
        async open(plan: Plan) {
          const row = checker.rows(files.filter(([name]) => book.some(([n]) => n === name))).find((r) => r.key === checker.decode(plan.code));
          return row && { code: checker.encode(row.key), boxes: BOXES.map((box) => checker.encode(readColumn(box, row.values[box.column]!))) };
        },
        files: async () => files, rest: async () => undefined, end() { off = true; },
      } satisfies Computer;
    },
    end: () => undefined,
  };
}
