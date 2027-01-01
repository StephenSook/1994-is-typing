// The one recorded save behind the drawing on /proof: what was asked, the old screen, the bytes in the file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Numbers, REPO } from './numbers.ts';

interface Row { row: number; cells: string; colours: string }
interface FlowEvent {
  seq: number; t: string; full?: boolean; cells?: string; colours?: string; changed?: Row[];
  file?: string; at?: number; hex?: string;
  receipt?: { rowsBefore: number; rowsAfter: number; fields: { key: string; /** not there for the number, which nobody sends */ asked?: string; shown: string; found: string }[] };
}
export interface Picture { cells: Uint8Array; colours: Uint8Array }
export interface Box { row: number; col: number; length: number }

const COLS = 80;
const bytes = (data: string) => new Uint8Array(Buffer.from(data, 'base64'));
const json = <T>(file: string) => JSON.parse(readFileSync(join(REPO, file), 'utf8')) as T;

export function readSave({ picture }: Numbers) {
  const events = json<{ value: FlowEvent[] }>(picture.file).value;
  const lineOf = (words: string) => Number(/"seq": (\d+)/.exec(words)?.[1]);

  // The screen, put together the way a page does it, up to the moment the saved record stands open again.
  const last = lineOf(picture.screen.text);
  const screen: Picture = { cells: new Uint8Array(), colours: new Uint8Array() };
  for (const e of events) {
    if (e.t !== 'screen' || e.seq > last) continue;
    if (e.full) { screen.cells = bytes(e.cells!); screen.colours = bytes(e.colours!); }
    for (const c of e.changed ?? []) { screen.cells.set(bytes(c.cells), c.row * COLS); screen.colours.set(bytes(c.colours), c.row * COLS); }
  }

  const receipt = events.at(-1)!.receipt!;
  const form = json<{ fields: { key: string; label: string; box: { at: [number, number, number] } }[] }>('programs/sccv/form.json').fields;
  const field = (key: string) => {
    const f = form.find((x) => x.key === key)!;
    const r = receipt.fields.find((x) => x.key === key)!;
    return { ...r, label: f.label, at: f.box.at };
  };
  const marked = field(picture.box);

  const change = events.find((e) => e.seq === lineOf(picture.bytes.text))!;
  const raw = Buffer.from(change.hex!, 'hex');
  const from = raw.indexOf(marked.found, 0, 'latin1');
  if (from < 0) throw new Error(`${marked.found} is not in the bytes of ${change.file}`);
  const [row, col] = marked.at;
  return {
    screen, receipt, marked,
    fields: picture.form.map(field),
    box: { row, col, length: marked.shown.length } satisfies Box,
    file: change.file!, at: change.at! + from,
    bytes: [...raw.subarray(from, from + marked.found.length)],
  };
}
export type Save = ReturnType<typeof readSave>;
