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

/** The day that the old program writes into it. */
export const DAY = { start: '20261231', end: '20261231' };

/** The file with one more record, as the old program writes it. */
export function typed(files: Files, code: string, values: Record<string, string>): Files {
  const old = customers(files);
  const { count, start, size } = shape(old);
  const record = new Uint8Array(size).fill(32);
  for (const { name, at, width, kind } of columns(old)) {
    const word = name === 'CODCLI' ? code : name === 'DATCLI' ? DAY.start : values[name] ?? '';
    record.set(text(kind === 'N' ? word.padStart(width) : word), at);
  }
  const end = start + count * size;
  const now = new Uint8Array(end + size + 1);
  now.set(old.subarray(0, end));
  now.set(record, end);
  now[end + size] = 0x1a;
  now.set([2, 4, 6].map((at) => Number(DAY.start.slice(at, at + 2))), 1);
  new DataView(now.buffer).setUint32(4, count + 1, true);
  return files.map(([name, bytes]) => [name, name === map.file ? now : name === INDEX ? listed(bytes, code, count + 1) : bytes]);
}

const INDEX = 'CVICLI1.NTX';
/** The program's own list of customer numbers, with one more. It has one page here: how many, where each is, and then each as page, record and number. */
function listed(old: Uint8Array, code: string, record: number) {
  const now = old.slice();
  const page = new DataView(now.buffer, 1024);
  const key = text(code.trim().padStart(5, '0'));
  const count = page.getUint16(0, true);
  const place = (i: number) => page.getUint16(2 + 2 * i, true);
  const before = (i: number) => String.fromCharCode(...now.subarray(1024 + place(i) + 8, 1024 + place(i) + 13)) < String.fromCharCode(...key);
  let at = 0;
  while (at < count && before(at)) at++;
  const free = place(count + 1);
  for (let i = count; i >= at; i--) page.setUint16(2 + 2 * (i + 1), place(i), true);
  page.setUint16(2 + 2 * at, free, true);
  page.setUint32(free, 0, true);
  page.setUint32(free + 4, record, true);
  now.set(key, 1024 + free + 8);
  page.setUint16(0, count + 1, true);
  return now;
}

/** The day of the last change in the head of the parts file, as the program writes it when somebody works with the parts. */
export const parts = (files: Files): Files => files.map(([name, old]) => { if (name !== 'CVBPECAS.DBF') return [name, old]; const now = old.slice(); now[3] = 7; return [name, now]; });

/** The same files with other words in some columns of one customer. A deleted record with the same number stays as it is. */
export const edited = (files: Files, key: string, values: Record<string, string>): Files => files.map(([name, old]) => {
  if (name !== map.file) return [name, old];
  const { count, start, size } = shape(old);
  const now = old.slice();
  const [code] = columns(old);
  const at = Array.from({ length: count }, (_, i) => start + i * size).find((row) => old[row] !== 0x2a && String.fromCharCode(...old.subarray(row + code!.at, row + code!.at + code!.width)).trim() === key)!;
  for (const { name: column, at: from, width } of columns(old)) if (column in values) now.set(text(values[column]!.padEnd(width)), at + from);
  return [name, now];
});

/** Somebody else at the old computer. before = the program stands at its menu, and nothing of the entry was typed. after = the entry is in, and the file closed. */
export interface Person { before?(files: Files): Files; after?(files: Files): Files }

/** Shows what stands in the file, as the old program does. `typing` can hold it in the middle of an entry. */
export function oldComputers(checker: Checker, typing: (say: (key: string) => void) => Promise<void> = async () => undefined, person: Person = {}): Computers {
  let now: { files: Files; off: boolean; end: (why: Error) => void } | undefined;
  const pull = () => { if (!now || now.off) return undefined; now.off = true; now.end(new Stop('stopped', 'off')); return now.files; };
  return {
    make: (seen) => {
      const pc = { files: [] as Files, off: false, end: (_why: Error): void => undefined };
      let given: Files = [];
      const alive = () => { if (pc.off) throw new Stop('stopped', 'off'); };
      return {
        start: async (all) => { pc.files = given = all; now = pc; },
        type: (plan: Plan) => new Promise<void>((done, fail) => { pc.end = fail; void (async () => {
          alive();
          pc.files = person.before?.(pc.files) ?? pc.files;
          if (pc.files.length !== given.length || pc.files.some(([name, bytes], i) => name !== given[i]![0] || Buffer.compare(bytes, given[i]![1]))) throw new Stop('touched', 'somebody worked at the old computer');
          await typing((key) => seen.tell({ key, phase: 'started' }));
          alive();
          const own = pc.files.filter(([name]) => book.some(([n]) => n === name));
          if (checker.rows(own).some((r) => r.key === checker.decode(plan.code))) throw new Stop('stopped', 'the customer number is taken');
          const values = Object.fromEntries(BOXES.map((box, i) => [box.column, checker.decode(plan.boxes[i]!.want)]));
          // The screen has 14/03/61 and the file 19610314. Without all of its digits the box is empty in the file.
          const [day, month, year] = values.NASCLI!.trim().split('/');
          values.NASCLI = values.NASCLI!.trim().length === 8 ? `19${year}${month}${day}` : '';
          values.CEPCLI = values.CEPCLI!.replace(/\D/g, '');
          pc.files = [...program, ...typed(own, checker.decode(plan.code), values)];
          seen.tell({ step: 'checking' });
          pc.files = person.after?.(pc.files) ?? pc.files;
        })().then(done, fail); }),
        async open(plan: Plan) {
          alive();
          const row = checker.rows(pc.files.filter(([name]) => book.some(([n]) => n === name))).find((r) => r.key === checker.decode(plan.code));
          return row && { code: checker.encode(row.key), boxes: BOXES.map((box) => checker.encode(readColumn(box, row.values[box.column]!))) };
        },
        files: async () => { alive(); return pc.files; },
        last: async () => { alive(); pc.off = true; return pc.files; },
        days: async () => { alive(); return DAY; },
        rest: async () => undefined, end() { pc.off = true; },
      } satisfies Computer;
    },
    cut: async () => pull(),
    hold: () => undefined,
    end: () => { pull(); },
  };
}
