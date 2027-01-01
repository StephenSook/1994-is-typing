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

/** `own`: how often a change was sent from here. `desk`: how often somebody types in the old program itself. `secret`: how often a box is kept from this person. */
function story(seed: number, own: number, desk = 0, secret = 0) {
  const roll = dice(seed);
  const often = (percent: number) => roll(100) < percent;
  const books: Book[] = [new Map([['1', { is: 'row 1', values: { name: 'OLD', state: 'PE' } }], ['2', { is: 'row 2', values: { name: 'OLD', state: 'PE' } }]])];
  const moments: Moment[] = [];
  const kept = ({ state, ...rest }: Vals): Pick<Moment, 'values' | 'hidden'> => (state !== undefined && often(secret) ? { values: rest, hidden: true } : { values: { ...rest, ...(state !== undefined && { state }) }, hidden: false });
  for (let rev = 1; rev <= 8; rev++) {
    const book = new Map(books[rev - 1]);
    const rows = [...book];
    const base = { rev, jobId: `job ${rev}`, device: 'Phone', hidden: false, values: {} };
    const adds = rows.filter(([, r]) => r.is.startsWith('add'));
    // Somebody types in the old program itself. The page hears that, and not what it was.
    if (desk && often(desk) && rows.length) {
      const [key, row] = rows[roll(rows.length)]!;
      if (often(70)) book.set(key, { ...row, values: { ...row.values, name: ['CID', 'DAN'][roll(2)]! } }); else book.delete(key);
      moments.push({ ...base, kind: 'desk' });
      books.push(book);
      continue;
    }
    const kind = (['add', 'edit', 'edit', 'undo', 'restore'] as const)[roll(5)]!;
    // Few words, so that two records are often the same letter by letter.
    const word = () => ({ name: ['OLD', 'ANN', 'BEA'][roll(3)]!, state: ['PE', 'SP'][roll(2)]! });
    if (kind === 'edit' && rows.length) {
      const [key, row] = rows[roll(rows.length)]!;
      const values = word();
      if (desk && often(60)) values.name = row.values.name!;
      if (values.name === row.values.name && values.state === row.values.state) values.name = `${values.name} B`;
      // A receipt names only the boxes that were sent.
      const told = desk ? Object.fromEntries(Object.entries(values).filter(([k, v]) => row.values[k] !== v)) : values;
      moments.push({ ...base, kind, key, ...kept(told), ...(often(own) && !secret && { was: row.values }) });
      book.set(key, { ...row, values });
    } else if (kind === 'undo' && adds.length) {
      const [key] = adds[roll(adds.length)]!;
      moments.push({ ...base, kind, key });
      book.delete(key);
    } else if (kind === 'restore' && rev > 1) {
      const of = roll(rev);
      moments.push({ ...base, kind, of });
      book.clear();
      for (const [key, row] of books[of]!) book.set(key, row);
    } else {
      // The old program gives the first free place again.
      const key = String([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].find((n) => !book.has(String(n))));
      const values = word();
      moments.push({ ...base, kind: 'add', key, ...kept(values) });
      book.set(key, { is: `add ${rev}`, values });
    }
    books.push(book);
  }
  // The page lists the newest first.
  return { books, moments: moments.reverse() };
}

const KEYS = ['name', 'state'];
/** What is told of two copies has to be true in the simple shop, and nothing that is different there may be missing. */
function check(own: number, desk = 0, secret = 0) {
  let [clear, all, sure, told] = [0, 0, 0, 0];
  for (let seed = 1; seed <= 400; seed++) {
    const { books, moments } = story(seed, own, desk, secret);
    for (let a = 0; a <= 8; a++) for (let b = a + 1; b <= 8; b++) {
      const found = compare(moments, a, b, form);
      const at = `seed ${seed}, copy ${a} and ${b}: ${JSON.stringify(moments)}`;
      all++;
      if (found.unclear.length || found.unknown.length) { expect(found.entries).toEqual([]); continue; }
      clear++;
      // Nobody can know the name of a record from before. So it is found by where it stands.
      const at1 = (name: string) => (book: Book) => [...book].find(([key, r]) => r.is === name || `row ${key}` === name)?.[1];
      const seen = new Set<string>();
      for (const e of found.entries) {
        told++;
        const name = e.id.replace(/^(new|gone) /, '');
        const [x, y] = [books[a]!, books[b]!].map(at1(name));
        for (const r of [x, y]) if (r) seen.add(r.is);
        if (e.title) expect([x, y].flatMap((r) => Object.values(r?.values ?? {})), at).toContain(e.title);
        if (e.what === 'unsure') continue;
        sure++;
        if (e.what === 'changed') {
          expect(x?.is, at).toBe(y?.is);
          expect(e.boxes, at).toEqual(KEYS.filter((k) => x!.values[k] !== y!.values[k]).map((key) => ({ key, before: x!.values[key], after: y!.values[key] })));
          expect(e.boxes.length, at).toBeGreaterThan(0);
        } else {
          const side = e.what === 'new' ? 'after' : 'before';
          for (const box of e.boxes) expect((e.what === 'new' ? y : x)?.values[box.key], at).toBe(box[side]);
          if (!e.hidden && !desk) expect(e.boxes.length, at).toBe(2);
        }
      }
      const rows = (book: Book) => new Map([...book.values()].map((r) => [r.is, JSON.stringify(r.values)]));
      const [p, q] = [rows(books[a]!), rows(books[b]!)];
      for (const is of new Set([...p.keys(), ...q.keys()])) if (p.get(is) !== q.get(is)) expect(seen.has(is), `${at} misses ${is}`).toBe(true);
    }
  }
  return { clear: clear / all, sure: sure / told };
}

it('with every change sent from here, every comparison is told and sure, and is the same as in the simple shop', () => { expect(check(100)).toEqual({ clear: 1, sure: 1 }); });
it('with changes that others sent, what is told is still right, and the rest says that it cannot tell', () => {
  const part = check(30);
  expect(part.clear).toBe(1);
  expect(part.sure).toBeGreaterThan(0.5);
});
it('with boxes that this person may not see, nothing is called changed that can be the same', () => {
  const part = check(100, 0, 50);
  expect(part.sure).toBeGreaterThan(0.3);
  expect(part.sure).toBeLessThan(1);
});
it('with somebody at the old program in between, nothing old is shown as if it stood there', () => {
  const part = check(30, 20);
  expect(part.clear).toBeGreaterThan(0.2);
  expect(part.clear).toBeLessThan(1);
});
