// @vitest-environment node
// Any order of add, change, undo and restore, against a very simple shop that keeps every copy whole.
import type { Vals } from '@1994/contract';
import { expect, it } from 'vitest';
import { compare, type Moment } from '../../src/desk/history/moments';
import { form } from './facts';

/** Always the same numbers for the same seed, so a failure can be looked at again. */
const dice = (seed: number) => (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
interface Row { is: string; values: Vals }
type Book = ReadonlyMap<string, Row>;

/** `keys`: how often the page heard what the shop calls a record. `own`: how often a change was sent from here. */
function story(seed: number, keys: number, own: number, desk = 0) {
  const roll = dice(seed);
  const often = (percent: number) => roll(100) < percent;
  const books: Book[] = [new Map([['1', { is: 'old 1', values: { name: 'OLD', state: 'PE' } }], ['2', { is: 'old 2', values: { name: 'OLD', state: 'PE' } }]])];
  const moments: Moment[] = [];
  for (let rev = 1; rev <= 8; rev++) {
    const book = new Map(books[rev - 1]);
    const rows = [...book];
    const base = { rev, jobId: `job ${rev}`, device: 'Phone', own: true, hidden: false, values: {} };
    const adds = rows.filter(([, r]) => r.is.startsWith('job'));
    // Somebody types in the old program itself. The page hears that, and not what it was.
    if (desk && often(desk) && rows.length) {
      const [key, row] = rows[roll(rows.length)]!;
      if (often(70)) book.set(key, { ...row, values: { ...row.values, name: ['CID', 'DAN'][roll(2)]! } }); else book.delete(key);
      moments.push({ ...base, kind: 'desk', own: false });
      books.push(book);
      continue;
    }
    const kind = (['add', 'edit', 'edit', 'undo', 'restore'] as const)[roll(5)]!;
    // Few words, so that two records are often the same letter by letter.
    const word = () => ({ name: ['OLD', 'ANN', 'BEA'][roll(3)]!, state: ['PE', 'SP'][roll(2)]! });
    if (kind === 'edit') {
      const [key, row] = rows[roll(rows.length)]!;
      const values = word();
      if (desk && often(60)) values.name = row.values.name!;
      if (values.name === row.values.name && values.state === row.values.state) values.name = `${values.name} B`;
      const sent = often(own);
      // A receipt names only the boxes that were sent.
      const told = desk ? Object.fromEntries(Object.entries(values).filter(([k, v]) => row.values[k] !== v)) : values;
      moments.push({ ...base, kind, values: told, ...((sent || often(keys)) && { key }), ...(sent && { row: { key, was: row.values } }) });
      book.set(key, { ...row, values });
    } else if (kind === 'undo' && adds.length) {
      const [key, row] = adds[roll(adds.length)]!;
      moments.push({ ...base, kind, of: row.is });
      book.delete(key);
    } else if (kind === 'restore' && rev > 1) {
      const of = roll(rev);
      moments.push({ ...base, kind, of: String(of) });
      book.clear();
      for (const [key, row] of books[of]!) book.set(key, row);
    } else {
      // The old program gives the first free place again.
      const key = String([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((n) => !book.has(String(n))));
      const values = word();
      moments.push({ ...base, kind: 'add', values, ...(often(keys) && { key }) });
      book.set(key, { is: `job ${rev}`, values });
    }
    books.push(book);
  }
  return { books, moments };
}

const said = (what: string, before: Vals | undefined, after: Vals | undefined) => JSON.stringify([what, ...['name', 'state'].map((k) => [before?.[k], after?.[k]]).filter(([x, y]) => x !== y)]);
function truth(a: Book, b: Book) {
  const byName = (book: Book) => new Map([...book.values()].map((r) => [r.is, r.values]));
  const [x, y] = [byName(a), byName(b)];
  return [...new Set([...x.keys(), ...y.keys()])].map((is) => said(!x.has(is) ? 'new' : !y.has(is) ? 'gone' : 'changed', x.get(is), y.get(is))).filter((s) => s !== '["changed"]').sort();
}
function check(keys: number, own: number, desk = 0) {
  let [clear, all] = [0, 0];
  for (let seed = 1; seed <= 400; seed++) {
    const { books, moments } = story(seed, keys, own, desk);
    for (let a = 0; a <= 8; a++) for (let b = a + 1; b <= 8; b++) {
      const found = compare(moments, a, b, form);
      all++;
      if (found.unclear.length || found.unknown.length) { expect(found.entries).toEqual([]); continue; }
      clear++;
      const at = `seed ${seed}, copy ${a} and ${b}: ${JSON.stringify(moments)}`;
      const real = truth(books[a]!, books[b]!);
      // The word above a difference is one that this very entry had in one of the two copies.
      for (const e of found.entries) {
        const words = [books[a]!, books[b]!].flatMap((book) => [...book].filter(([key, r]) => r.is === e.id || `row:${key}` === e.id).flatMap(([, r]) => Object.values(r.values)));
        if (e.title && !e.id.startsWith('job:')) expect(words, `${at} ${e.id}`).toContain(e.title);
      }
      if (found.entries.some((e) => e.boxes.some((x) => x.before === null || x.after === null))) {
        // A word that is not known is said to be so. The number of records and every word that is shown must be right.
        expect(found.entries.length, at).toBe(real.length);
        for (const e of found.entries) for (const x of e.boxes) {
          const [p, q] = [x.before, x.after];
          expect([...books[a]!.values()].some((r) => typeof p !== 'string' || r.values[x.key] === p) && [...books[b]!.values()].some((r) => typeof q !== 'string' || r.values[x.key] === q), at).toBe(true);
        }
      } else {
        const side = (e: (typeof found.entries)[number], s: 'before' | 'after') => Object.fromEntries(e.boxes.map((x) => [x.key, x[s] ?? undefined])) as Vals;
        expect(found.entries.map((e) => said(e.what, side(e, 'before'), side(e, 'after'))).sort(), at).toEqual(real);
      }
    }
  }
  return clear / all;
}

it('with every name known, every comparison is told, and is the same as in the simple shop', () => { expect(check(100, 100)).toBe(1); });
it('with some names unknown, what is told is still right, and the rest says that it cannot tell', () => {
  const part = check(50, 60);
  expect(part).toBeGreaterThan(0.3);
  expect(part).toBeLessThan(1);
});
it('with no name known, what is told is still right', () => { expect(check(0, 50)).toBeGreaterThan(0.2); });
it('with somebody at the old program in between, nothing old is shown as if it stood there', () => {
  const part = check(100, 30, 20);
  expect(part).toBeGreaterThan(0.2);
  expect(part).toBeLessThan(1);
});
