// What waited before the practice copy opened, and a question that was open from the start. The real line of the page, session, copy and database.
import { open as question } from '../../src/desk/history/asked';
import { expect, it, vi } from 'vitest';
import { atRest, mayLeave, openNow, type Now } from '../../src/app/now';
import { openPracticeLine } from '../../src/app/practiceLine';
import { customer as form } from '../../src/app/programs/sccv';
import type { Computers } from '../../src/local/computer';
import { KeepError, openKeep, type Keep } from '../../src/local/keep';
import { runPractice, type Practice } from '../../src/local/practice';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { openSession } from '../../src/session';
import { loadWords } from '../../src/words';
import { book, edited, oldComputers, program, realChecker, typed } from '../local/book';

const few = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
let n = 0;
interface Given { name?: string; pcs: Computers; change?: (keep: Keep) => Keep; waiting?: string[]; onError?: (error: unknown) => void }
async function start({ name = `opening ${n++}`, pcs, change = (k) => k, waiting = [], onError }: Given) {
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  const checker = await realChecker();
  let practice!: Practice;
  const open = (async (options: object) => (practice = await runPractice({ keep: change(await openKeep(name)), checker, computers: pcs, program, book }, { dark: 0, ...options } as Parameters<typeof runPractice>[1]))) as never;
  const kept = new Map<string, string>();
  const session = openSession(() => ({ lasting: true, get length() { return kept.size; }, key: (i: number) => [...kept.keys()][i] ?? null, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => void kept.delete(k) }), Date.now).practice();
  const ids = waiting.map((who) => {
    const values = { name: who, postcode: '13010000', state: 'SP', group: 'N' };
    // The page sends every box, the empty ones too. Else the receipt tells of boxes that nobody sent, and it proves nothing.
    const send = { ...Object.fromEntries(form.fields.filter((f) => f.key !== form.rowKey.box && f.fixed === undefined).map((f) => [f.key, ''])), ...values };
    const e = { id: crypto.randomUUID(), kind: 'add' as const, formId: 'customer', formVersion: 1, values, send };
    session.remember(e); session.wait(e);
    return e.id;
  });
  const now = openNow({ ...atRest(true, session.mine(), 0), phone: { mode: 'practice' } } as Now);
  const seen: Now[] = [];
  now.subscribe(() => { seen.push(now.get()); });
  const line = openPracticeLine({ session, now, form, open, onError });
  return { name, line, now, seen, session, ids, practice: () => practice, checker };
}

it('two entries wait: the plug can be pulled and the page can leave while the first is typed, and both go in by their order', async () => {
  const checker = await realChecker();
  let typing = 0; let go: () => void = () => undefined; const held = new Promise<void>((d) => { go = d; });
  let cuts = 0;
  const own = oldComputers(checker, async () => { if (typing++ === 0) await held; });
  const { line, practice, now } = await start({ pcs: { ...own, cut: () => { cuts++; return own.cut(); } }, waiting: ['SAMPLE, ANA', 'SAMPLE, BEA'] });
  await vi.waitFor(() => expect(typing).toBe(1));
  const opened = await Promise.race([line, few(1000)]);
  expect(opened, 'the page has its line while the first is typed').toBeDefined();
  const { cut, close } = await line;
  const done = cut(question(now.get(), 'cut', 'now')!);
  await vi.waitFor(() => expect(cuts).toBe(1));
  go(); await done;
  await vi.waitFor(() => expect(now.get().stored?.size).toBe(2), { timeout: 4000 });
  const rows = practice().records();
  expect(rows.slice(-2).map((r) => r.values.name)).toEqual(['SAMPLE, ANA', 'SAMPLE, BEA']);
  close();
});

it('an entry that waited and cannot be sent is heard of, and the next one goes in', async () => {
  const errors: unknown[] = [];
  let left = 1;
  const strange = new Error('something that nobody expected');
  const { line, ids, now } = await start({
    pcs: oldComputers(await realChecker()), waiting: ['SAMPLE, ANA', 'SAMPLE, BEA'], onError: (error) => errors.push(error),
    change: (k) => ({ ...k, put: async (e) => { if (left-- > 0) throw strange; return k.put(e); } }),
  });
  const { close } = await line;
  await vi.waitFor(() => expect(now.get().stored).toEqual(new Set([ids[1]])), { timeout: 4000 });
  expect(errors).toEqual([strange]);
  expect(now.get().failed.has(ids[0]!)).toBe(true);
  close();
});

it('a question that was open from the start can be seen at once, also when its entry fell out of the list of this phone', async () => {
  const checker = await realChecker();
  let left = 1;
  const pcs = () => oldComputers(checker, undefined, { after: (f) => (left-- > 0 ? edited(f, '5', { TELCLI: '(0019)555-0199' }) : f) });
  const first = await start({ pcs: pcs(), waiting: ['SAMPLE, ANA'] });
  await vi.waitFor(() => expect(first.practice()?.question()).toBeDefined(), { timeout: 4000 });
  (await first.line).close();
  const second = await start({ name: first.name, pcs: pcs() });
  const { close } = await second.line;
  const at = second.seen.find((s) => s.practice === 'open' && s.question)!;
  expect(at.mine.map((m) => m.id)).toEqual(first.ids);
  expect(at.question!.up(at, undefined, false)).toBe(first.ids[0]);
  close();
});

it.each([['the storage is closed', true], ['the book takes it', false]])('"Try again" on an entry of which nobody knows, and %s: it stops being unknown only when the book has it', async (_, shut) => {
  const { line, ids: [id], now } = await start({
    pcs: oldComputers(await realChecker()), waiting: ['SAMPLE, ANA'], onError: () => undefined,
    change: (k) => { let puts = 0; return { ...k, put: async (e) => { if (puts++ === 0) throw new Error('nobody knows'); if (shut) throw new KeepError('closed'); return k.put(e); } }; },
  });
  const { ask, close } = await line;
  await vi.waitFor(() => expect(now.get().failed.get(id!)).toBe('unknown'));
  await ask!(id!);
  expect(now.get().failed.has(id!)).toBe(shut);
  close();
});

it.each([['full', 'set_aside'], ['closed', 'set_aside'], ['nobody knows', 'unknown']] as const)('the storage does not take an entry (%s): the page says so, and does not wait for an answer that never comes', async (why, key) => {
  const words = await loadWords('en');
  const { line, ids: [id], now, seen } = await start({
    pcs: oldComputers(await realChecker()), waiting: ['SAMPLE, ANA'], onError: () => undefined,
    change: (k) => ({ ...k, put: async () => { throw why === 'nobody knows' ? new Error(why) : new KeepError(why); } }),
  });
  const { close } = await line;
  // The page heard that it waits, and then that it is not in the line.
  await vi.waitFor(() => expect(seen.some((at) => at.page?.jobs.has(id!))).toBe(true));
  await vi.waitFor(() => expect(statusOf(now.get(), id!, words, sccv).key).toBe(key));
  expect(now.get().page!.jobs.has(id!)).toBe(false);
  close();
});

it('an entry that the book never took, and a person types it by hand: "Keep it" looks for what this phone still has', async () => {
  let left = 1; let puts = 0;
  const byHand = (f: Parameters<typeof typed>[0]) => (left-- > 0 ? typed(f, '23', { NOMCLI: 'SAMPLE, ANA', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' }) : f);
  const { line, ids, now, practice } = await start({
    pcs: oldComputers(await realChecker(), undefined, { before: byHand }), waiting: ['SAMPLE, ANA', 'SAMPLE, BEA'], onError: () => undefined,
    change: (k) => ({ ...k, put: async (e) => { if (puts++ === 0) throw new KeepError('closed'); return k.put(e); } }),
  });
  const { ask, choose, close } = await line;
  await vi.waitFor(() => expect(practice().question()).toBeDefined(), { timeout: 4000 });
  await choose!('found', practice().question()!.number);
  await vi.waitFor(() => expect(now.get().stored).toEqual(new Set([ids[1]])), { timeout: 4000 });
  await ask!(ids[0]!);
  await few(300);
  expect(practice().records().filter((r) => r.values.name === 'SAMPLE, ANA')).toHaveLength(1);
  close();
});

it('an entry of which nobody can tell stays on the list, however many come after it, and goes when it is settled', async () => {
  let left = 1;
  const { line, ids, now, practice, session } = await start({
    pcs: oldComputers(await realChecker(), undefined, { after: (f) => (left-- > 0 ? edited(f, '5', { TELCLI: '(0019)555-0199' }) : f) }), waiting: ['SAMPLE, ANA'],
  });
  const { choose, close } = await line;
  const others = (n: number) => { for (let i = 0; i < n; i++) session.remember({ ...session.mine().find((m) => m.id === ids[0])!, id: crypto.randomUUID(), noted: 'there' }, (e) => mayLeave(now.get(), e)); };
  const there = () => session.mine().some((m) => m.id === ids[0]);
  await vi.waitFor(() => expect(practice().question()).toBeDefined(), { timeout: 4000 });
  others(13);
  expect([there(), session.mine().length]).toEqual([true, 13]);
  await choose!('last', practice().question()!.number);
  await vi.waitFor(() => expect(now.get().stored?.size).toBe(1), { timeout: 4000 });
  others(1);
  expect([there(), session.mine().length]).toEqual([false, 12]);
  close();
});
