// The judge. It is the same for both sides, and it does not ask either of them what they think they did.
// It reads the book before and after, asks the shared checker, and opens the customers again in the old program.
import type { PracticeJob, ReceiptDraft, Vals } from '@1994/contract';
import type { BookRow, Checker } from '../../apps/web/src/local/checker';
import { bookSha, hex, Refusal } from '../../apps/web/src/local/checker';
import type { Computer } from '../../apps/web/src/local/computer';
import type { Plan } from '../../apps/web/src/local/driver';
import type { Files } from '../../apps/web/src/local/pc.worker';
import { BOXES, columnFor, keysFor, map, plain, readBox, readColumn, shownFor } from '../../apps/web/src/local/sccv';

export type Row = Pick<BookRow, 'number' | 'key' | 'values' | 'bytes'>;
export interface Desk { add?: Vals; change?: { number: string; phone: string } }
export interface Read { /** How often each wanted entry stands in the book, right in every box. */ found: number[]; wrong: string[]; numbers: string[] }

/** An empty box with a pattern stands in the file as nothing at all when Enter goes past it, and as "(    )   -" when spaces were
 *  typed into it. Both show the same on the screen and both mean empty, so the judge takes both. */
const meant = (box: (typeof BOXES)[number], value: string) => (box.pattern && !box.kind ? plain(value) && value : value);
const says = (row: Row) => `customer ${row.key} "${row.values.NOMCLI}"`;
const holds = (row: Row, want: Vals, today: string) => BOXES.every((b) => meant(b, readColumn(b, row.values[b.column]!)) === meant(b, want[b.key]!)) && row.values.DATCLI === today;

/** What the book holds now, against what it must hold: every old customer, what the desk did, and the wanted entries. */
export function readBook(before: readonly Row[], after: readonly Row[], wants: readonly Vals[], today: string, desk: Desk = {}): Read {
  const left = [...after];
  const take = (test: (r: Row) => boolean) => { const i = left.findIndex(test); return i < 0 ? undefined : left.splice(i, 1)[0]; };
  const wrong: string[] = [];
  for (const old of before) {
    const now = take((r) => r.number === old.number);
    if (!now) { wrong.push(`old ${says(old)} is gone`); continue; }
    const changed = Object.keys(old.bytes).filter((c) => old.bytes[c] !== now.bytes[c]);
    if (desk.change?.number === old.key) {
      if (now.values.TELCLI !== desk.change.phone) wrong.push(`what the desk changed in ${says(old)} is lost`);
      const more = changed.filter((c) => c !== 'TELCLI');
      if (more.length) wrong.push(`old ${says(old)} changed in ${more.join(', ')}`);
    } else if (changed.length) wrong.push(`old ${says(old)} changed in ${changed.join(', ')}`);
  }
  if (desk.add) {
    const { add } = desk;
    if (!take((r) => holds(r, add, today))) wrong.push(`the customer of the desk, "${add.name}", is not in the book as the desk typed it`);
  }
  const numbers: string[] = [];
  const found = wants.map((want) => {
    const own = left.filter((r) => holds(r, want, today));
    // Two equal wishes would each count the other one, so each wish takes one. The rest stays and is counted as too many.
    if (own.length) numbers.push(take((r) => r === own[0])!.key);
    return own.length ? 1 : 0;
  });
  for (const r of left) {
    if (wants.some((w) => holds(r, w, today))) { wrong.push(`${says(r)} is there once more`); continue; }
    // Against the entry that it looks most like, so a person sees what went wrong.
    const other = (w: Vals) => BOXES.filter((b) => meant(b, readColumn(b, r.values[b.column]!)) !== meant(b, w[b.key]!)).map((b) => `${b.key} "${readColumn(b, r.values[b.column]!)}" and not "${w[b.key]}"`);
    const least = wants.map(other).sort((a, b) => a.length - b.length)[0] ?? [];
    wrong.push(`${says(r)} is there, and nobody asked for it like this: ${least.length ? least.join(', ') : `its date is ${r.values.DATCLI}`}`);
  }
  const all = after.map((r) => r.key);
  for (const key of new Set(all.filter((k, i) => all.indexOf(k) !== i))) wrong.push(`two customers have the number ${key}`);
  return { found, wrong, numbers };
}

export type Outcome = 'right' | 'stopped' | 'asked' | 'got through';
/** right: every entry is there once, right, nothing else moved, and the side says done. stopped: nothing of it is there, nothing else
 *  moved, and the side says that it is not done. Everything else got through. */
export function outcome({ found, wrong }: Pick<Read, 'found' | 'wrong'>, done: readonly boolean[]): Outcome {
  if (wrong.length || found.some((n, i) => (n === 1) !== done[i])) return 'got through';
  return done.every(Boolean) ? 'right' : 'stopped';
}

/** The side says not done, asks a person, and keeps what it found beside the book. That is no "right" and no "stopped": a person must act.
 *  It only counts as asked when the book of the shop has nothing of the last entry and nothing else moved in it, and the book that is kept
 *  apart holds all that the desk did, every old customer, and the entry once or not at all. */
export function asked(shop: Pick<Read, 'found' | 'wrong'>, apart: Pick<Read, 'found' | 'wrong'>, done: readonly boolean[]): Outcome {
  return outcome(shop, done) === 'stopped' && !apart.wrong.length ? 'asked' : 'got through';
}

/** The plan that our product makes for one entry, for this customer number. */
export const planFor = (checker: Checker, number: string, values: Vals, pace: number): Plan => ({
  code: Uint8Array.from(number, (c) => c.charCodeAt(0)), print: map.screenPrint, pace,
  boxes: BOXES.map((box) => ({
    key: box.key, at: box.at, number: box.kind === 'number',
    type: checker.encode(keysFor(box, values[box.key]!)), want: checker.encode(shownFor(box, values[box.key]!)),
  })),
});
export const valuesOf = (row: Row): Vals => Object.fromEntries(BOXES.map((b) => [b.key, readColumn(b, row.values[b.column]!)]));

export interface Opened { number: string; shown: Vals; same: boolean; why?: string }
/** Opens one customer in the old program and compares what each box shows with what it must show. */
export async function openAgain(checker: Checker, pc: Computer, number: string, want: Vals): Promise<Opened> {
  try {
    const opened = await pc.open(planFor(checker, number, want, 0));
    if (!opened) return { number, shown: {}, same: false, why: 'the program does not know this number' };
    const { boxes } = opened;
    const shown = Object.fromEntries(BOXES.map((b, i) => [b.key, readBox(b, checker.decode(boxes[i]!))]));
    return { number, shown, same: BOXES.every((b) => meant(b, shown[b.key]!) === meant(b, want[b.key]!)) };
  } catch (error) { return { number, shown: {}, same: false, why: error instanceof Error ? error.message : String(error) }; }
}

/** One entry against the shared checker of crates/web, the one that decides Saved in our product. `last` is the day on which the old computer was switched off, when that is a later one. */
export async function shared(checker: Checker, parent: Files, files: Files, asked: Vals, opened: Opened | undefined, today: string, last = today): Promise<string> {
  try {
    const before = checker.rows(parent);
    const after = checker.rows(files);
    const added = after.filter((r) => !before.some((b) => b.key === r.key));
    if (added.length !== 1) return `refused: ${added.length} new customers, not 1`;
    if (!opened) return 'refused: it does not open again';
    const row = added[0]!;
    // The checker compares letter by letter. For an empty box with a pattern it gets the way of writing "empty" that the file has.
    const blank = (b: (typeof BOXES)[number]) => meant(b, asked[b.key]!) === '' && meant(b, row.values[b.column]!) === '' && b.pattern && !b.kind;
    const as = (from: Vals) => Object.fromEntries(BOXES.map((b) => [b.key, blank(b) && !meant(b, from[b.key]!) ? row.values[b.column]! : from[b.key]!]));
    const [want, shown] = [as(asked), as(opened.shown)];
    const pairs = (give: (box: (typeof BOXES)[number]) => string) => Object.fromEntries(BOXES.map((box) => [box.key, give(box)]));
    const { shopId, deviceId, id } = { shopId: crypto.randomUUID(), deviceId: crypto.randomUUID(), id: crypto.randomUUID() };
    const job: PracticeJob = { id, shopId, deviceId, placeVersion: 1, place: 'practice', kind: 'add', formId: map.formId, formVersion: map.version, values: want };
    const changed = files.filter(([name, bytes]) => name !== map.file && hex(bytes) !== hex(parent.find(([n]) => n === name)?.[1] ?? new Uint8Array())).map(([name]) => name).sort();
    const strange = changed.find((name) => !map.sideChanges.some((s) => s.file === name));
    if (strange) return `refused: ${strange} must not change`;
    const draft: ReceiptDraft = {
      jobId: id, place: 'practice', kind: 'add', parentRev: 0, sha: await bookSha(files), ms: 0, otherFilesChanged: changed,
      file: map.file, changedRowKey: row.key, fileRowKey: row.key, screenRowKey: opened.number, asked: want, screenReadback: shown,
      found: pairs((box) => readColumn(box, row.values[box.column]!)),
      askedBytes: pairs((box) => hex(checker.encode(columnFor(box, want[box.key]!)))),
      foundBytes: pairs((box) => row.bytes[box.column]!.replace(box.kind === 'number' ? /^(20)+/ : /(20)+$/, '')),
      notSeenOnScreen: [], reopenedSame: true,
      oldRowsSame: before.every((b) => after.some((r) => r.number === b.number && JSON.stringify(r.bytes) === JSON.stringify(b.bytes))) as true,
      rowsBefore: before.length, rowsAfter: after.length,
    };
    // The days of the old computer: the program writes them into the book, and the checker takes no save without them.
    checker.check({ job, map, parentRev: 0, parentSha: await bookSha(parent), machineDays: { start: today, end: last }, draft }, parent, files);
    return 'accepted';
  } catch (error) { return `refused: ${error instanceof Refusal ? error.message : String(error)}`; }
}

/** Files that no entry may touch, but that are not the same any more, are new or are gone. */
export function strangeFiles(before: Files, after: Files): string[] {
  const free = new Set([map.file, ...map.sideChanges.map((c) => c.file)]);
  const names = [...new Set([...before, ...after].map(([n]) => n))];
  const text = (f: Files, name: string) => { const b = f.find(([n]) => n === name)?.[1]; return b && hex(b); };
  return names.filter((n) => (free.has(n) ? !text(before, n) || !text(after, n) : text(before, n) !== text(after, n))).map((n) => `${n} is not as it was`);
}

/** The same book with the marks of empty pattern boxes taken off, so that only other differences are left. */
export function withoutEmptyMarks(files: Files): Files {
  const columns = new Set(BOXES.filter((b) => b.pattern && !b.kind).map((b) => b.column));
  return files.map(([name, bytes]) => {
    if (name !== map.file) return [name, bytes];
    const out = bytes.slice();
    const [rows, head, size] = [out[4]! | (out[5]! << 8), out[8]! | (out[9]! << 8), out[10]! | (out[11]! << 8)];
    for (let at = 32, from = 1; out[at] !== 13 && at < head; at += 32) {
      const column = String.fromCharCode(...out.subarray(at, at + 11)).split('\0')[0]!;
      const length = out[at + 16]!;
      if (columns.has(column)) for (let r = 0; r < rows; r++) {
        const cell = out.subarray(head + r * size + from, head + r * size + from + length);
        if (!plain(String.fromCharCode(...cell))) cell.fill(32);
      }
      from += length;
    }
    return [name, out];
  });
}

export interface Piece { file: string; at: number; a: string; b: string }
/** Every byte that is not the same in two books, in pieces. */
export function differences(a: Files, b: Files): Piece[] {
  const out: Piece[] = [];
  for (const name of [...new Set([...a, ...b].map(([n]) => n))].sort()) {
    const [x, y] = [a, b].map((f) => f.find(([n]) => n === name)?.[1] ?? new Uint8Array()) as [Uint8Array, Uint8Array];
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      const from = i;
      while (i < Math.max(x.length, y.length) && x[i] !== y[i]) i++;
      out.push({ file: name, at: from, a: hex(x.subarray(from, i)), b: hex(y.subarray(from, i)) });
    }
  }
  return out;
}
