// Stands in for the old program in tests. It starts from real screens of SCCV and puts the typed letters into its boxes,
// so that a test can type any name. It proves the page, not the program.
import { readFileSync } from 'node:fs';
import type { Form } from '@1994/contract';

const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const real = read('../../../apps/web/test/look/frames/sccv.json') as { table: string; screens: { step: string; cursor: [number, number]; cells: string; colours: string }[] };
const { high } = (read('../../../apps/web/src/look/crt/letters.json') as { tables: Record<string, { high: string }> }).tables.cp860!;

export interface Picture { cells: Uint8Array; colours: Uint8Array; cursor: [number, number] }
const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
export function screen(step: string): Picture {
  const found = real.screens.find((s) => s.step === step);
  if (!found) throw Error(`No real screen is called ${step}`);
  return { cells: bytes(found.cells), colours: bytes(found.colours), cursor: [...found.cursor] };
}
export const TABLE = real.table;

export const byteOf = (letter: string): number => {
  const code = letter.codePointAt(0)!;
  return code < 127 ? code : [...high].indexOf(letter) + 128;
};
export const hex = (text: string) => [...text].map((c) => byteOf(c).toString(16).padStart(2, '0')).join('');

export type Field = Form['fields'][number];
/** What stands in the box after these letters: the old program puts its own marks between them. */
export function inBox({ box }: Field, sent: string): string {
  if (!box.mask) return sent;
  const letters = [...sent.replace(/[^\p{L}\p{N}]/gu, '')];
  return [...box.mask].map((m) => (/[9A]/.test(m) ? letters.shift() ?? ' ' : m)).join('');
}

/** The form of the real program, as it lies in programs/. */
export const customer = read('../../../programs/sccv/form.json') as Form;

/** The picture with the first n letters of a value in its box, and the cursor behind them. */
export function write(on: Picture, field: Field, text: string, n = text.length): Picture {
  const [row, col, length] = field.box.at;
  const cells = on.cells.slice();
  const cut = [...text].slice(0, n);
  cut.slice(0, length).forEach((c, i) => { cells[row * 80 + col + i] = byteOf(c); });
  return { cells, colours: on.colours, cursor: [row, Math.min(79, col + cut.length)] };
}

/** Writes words in the line of messages at the bottom, as the old program does. */
export function say(on: Picture, words: string): Picture {
  const cells = on.cells.slice();
  const [row, col] = [23, 14];
  for (let c = col; c < 76; c++) cells[row * 80 + c] = 32;
  [...words].forEach((c, i) => { cells[row * 80 + col + i] = byteOf(c); });
  return { ...on, cells };
}
