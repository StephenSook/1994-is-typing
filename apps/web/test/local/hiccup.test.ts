// The storage of the browser fails for a moment or is closed while the copy runs, and the number of one customer goes to another one.
// With the real steps, store and checker.
import type { LiveEvent, ReceiptView } from '@1994/contract';
import { afterEach, expect, it, vi } from 'vitest';
import { openKeep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { initial, receive } from '../../src/phone/store';
import { book, customers, edited, oldComputers, program, realChecker, shape, type Person } from './book';

const ANA = { name: 'ANA', postcode: '13010000', state: 'SP', group: 'N' };
const BEA = { ...ANA, name: 'BEA' };
const CY = { ...ANA, name: 'CY' };
const [A, B, C] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'] as const;
const SLOW = { timeout: 15000 };
const phone = (f: Files) => edited(f, '5', { TELCLI: '(0019)555-0199' });
/** Somebody at the desk deletes the newest customer. */
const newestGone = (f: Files) => f.map(([name, old]): Files[number] => {
  if (old !== customers(f)) return [name, old];
  const { start, count, size } = shape(old);
  const now = old.slice(); now[start + (count - 1) * size] = 0x2a;
  return [name, now];
});
afterEach(() => { vi.restoreAllMocks(); });

let n = 0;
const db = () => `hiccup ${Date.now()} ${n++}`;
async function tab(name: string, person: Person = {}, typing?: () => Promise<void>, older = false) {
  const checker = await realChecker();
  let page = initial('');
  let gone = 0;
  const dbs: IDBDatabase[] = [];
  const open = indexedDB.open.bind(indexedDB);
  const spy = vi.spyOn(indexedDB, 'open').mockImplementation((...a) => { const q = open(...a); q.addEventListener('success', () => dbs.push(q.result)); return q; });
  const real = await openKeep(name);
  spy.mockRestore();
  // An older version of the page kept no record with its entries.
  const keep = older ? { ...real, load: async () => { const kept = await real.load(); return { ...kept, line: kept.line.map(({ row: _, ...e }) => e) }; } } : real;
  const practice = await runPractice({ keep, checker, computers: oldComputers(checker, typing, person), program, book }, {
    dark: 0, retry: 1, onGone() { gone++; }, onEvent(e: LiveEvent) { if (!page.shopId) page = { ...initial(e.shopId), local: () => true }; page = receive(page, e, 0); },
  });
  const job = (id: string) => page.jobs.get(id);
  const names = () => checker.rows(practice.files()).filter((r) => +r.key > 22).map((r) => [r.key, r.values.NOMCLI!.trim()]);
  return {
    practice, job, names, db: dbs.at(-1)!, gone: () => gone,
    often: (who: string) => checker.rows(practice.files()).filter((r) => r.values.NOMCLI!.trim() === who).length,
    /** What the page says of an entry: how it stands, why, and the number on its receipt. */
    says: (id: string) => [job(id)?.state, job(id)?.reason, (job(id)?.receipt as ReceiptView | undefined)?.changedRowKey],
    ends: (id: string, state: string) => vi.waitFor(() => expect(job(id)?.state).toBe(state), SLOW),
    async found() { await vi.waitFor(() => expect(practice.question()).toBeDefined(), SLOW); await practice.choose('found', practice.question()!.number); },
  };
}

it.each(['AbortError', 'UnknownError', 'QuotaExceededError', 'InvalidStateError'])('one %s of the storage while it looks: what was saved is saved when the copy is opened again', async (why) => {
  const name = db();
  const t = await tab(name);
  await t.practice.save(ANA, A); await t.ends(A, 'saved');
  const broken = vi.spyOn(t.db, 'transaction').mockImplementationOnce(() => { throw new DOMException('x', why); });
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  await t.practice.check();
  expect(broken).toHaveBeenCalled();
  t.practice.close();
  const again = await tab(name);
  await again.ends(A, 'saved');
  expect(again.often('ANA')).toBe(1);
  again.practice.close();
});

it('the browser closes the database while an entry is typed: it is not sure, a person is asked, and the answer types it once', async () => {
  const name = db();
  let hold = false;
  const t = await tab(name, {}, async () => { if (hold) await new Promise(() => undefined); });
  await t.practice.save(ANA, A); await t.ends(A, 'saved');
  hold = true;
  void t.practice.save(BEA, B).catch(() => 0); await t.ends(B, 'typing');
  t.db.close(); t.db.onclose?.(new Event('close'));
  await vi.waitFor(() => expect(t.gone()).toBe(1), SLOW);

  const again = await tab(name);
  await again.ends(B, 'unsure');
  // The page sends it again by itself. Nobody looked at the old computer, so nothing is typed.
  await again.practice.save(BEA, B);
  expect([again.job(A)?.state, again.job(B)?.state, again.often('BEA')]).toEqual(['saved', 'unsure', 0]);
  expect(again.practice.question()).toMatchObject({ id: B });
  await again.practice.choose('last', again.practice.question()!.number);
  await again.ends(B, 'saved');
  expect([again.job(A)?.state, again.often('ANA'), again.often('BEA'), again.practice.question()]).toEqual(['saved', 1, 1, undefined]);
  again.practice.close();
});

it('both customers with the same words are in the book, the second in doubt: "It is not there" does not type it a second time', async () => {
  let at = 0;
  const t = await tab(db(), { after: (f) => (++at === 2 ? phone(f) : f) });
  await t.practice.save(ANA, A); await t.ends(A, 'saved');
  await t.practice.save(ANA, B); await t.found();
  await t.practice.save(ANA, B, true);
  expect([t.often('ANA'), ...t.says(B)]).toEqual([2, 'unsure', 'same_words', undefined]);
  t.practice.close();
});

it('three customers with the same words: each has its own record', async () => {
  const t = await tab(db());
  for (const id of [A, B, C]) await t.practice.save(ANA, id);
  await t.ends(C, 'saved');
  expect([t.says(A), t.says(B), t.says(C), t.often('ANA')]).toEqual([['saved', undefined, '23'], ['saved', undefined, '24'], ['saved', undefined, '25'], 3]);
  t.practice.close();
});

/** The first customer is saved as number 23. Before the second one is typed somebody deletes it, so the second one gets 23. Before the third one
 *  somebody puts the old file with the first customer back, and a person keeps that book. */
async function putBack(second: typeof ANA) {
  const name = db();
  let at = 0;
  let old: Files | undefined;
  const t = await tab(name, { before(f) { at++; if (at === 2) { old = f; return newestGone(f); } return at === 4 ? old! : f; } });
  await t.practice.save(ANA, A); await t.ends(A, 'saved');
  await t.practice.save(second, B); await t.found(); await t.ends(B, 'saved');
  expect([t.says(A), t.says(B), t.names()]).toEqual([['undone', 'row_gone', undefined], ['saved', undefined, '23'], [['23', second.name]]]);
  await t.practice.save(CY, C); await t.found(); await t.ends(C, 'saved');
  return { t, name };
}
it.each([
  ['other words: the first one is saved, the second one is not there', BEA, ['saved', undefined, '23'], ['undone', 'row_gone', undefined], [A, C]],
  ['the same words: one record, so only the newest is saved', ANA, ['undone', 'row_gone', undefined], ['saved', undefined, '23'], [B, C]],
] as const)('the old file with the first customer comes back after its number went to another one, %s', async (_, second, first, next, stored) => {
  const { t, name } = await putBack(second);
  const all = [first, next, ['saved', undefined, '24'], [['23', 'ANA'], ['24', 'CY']], stored];
  const told = (x: typeof t) => [x.says(A), x.says(B), x.says(C), x.names(), [...x.practice.stored()]];
  expect(told(t)).toEqual(all);
  t.practice.close();
  const again = await tab(name);
  expect(told(again)).toEqual(all);
  again.practice.close();
});

it('entries of an older version, which have only a receipt: the second customer with the same words is deleted, and the record of the first one is not its proof', async () => {
  const name = db();
  const t = await tab(name);
  await t.practice.save(ANA, A); await t.practice.save(ANA, B); await t.ends(B, 'saved');
  t.practice.close();
  const again = await tab(name, { before: (f) => (shape(customers(f)).count === 24 ? newestGone(f) : f) }, undefined, true);
  expect([again.says(A), again.says(B)]).toEqual([['saved', undefined, '23'], ['saved', undefined, '24']]);
  await again.practice.save(CY, C); await again.found(); await vi.waitFor(() => expect(again.practice.question()).toBeUndefined(), SLOW);
  expect([again.says(A), again.says(B), again.often('ANA')]).toEqual([['saved', undefined, '23'], ['undone', 'row_gone', undefined], 1]);
  again.practice.close();
});

it('the record of the second customer, which has the number of the deleted first one, is changed at the desk: only the second one was changed', async () => {
  let at = 0;
  const t = await tab(db(), { before(f) { at++; return at === 2 ? newestGone(f) : at === 4 ? edited(f, '23', { TELCLI: '(0019)555-0199' }) : f; } });
  await t.practice.save(ANA, A); await t.ends(A, 'saved');
  await t.practice.save(BEA, B); await t.found(); await t.ends(B, 'saved');
  await t.practice.save(CY, C); await t.found(); await t.ends(C, 'saved');
  expect([t.says(A), t.says(B), t.names()]).toEqual([['undone', 'row_gone', undefined], ['undone', 'row_changed', undefined], [['23', 'BEA'], ['24', 'CY']]]);
  t.practice.close();
});
