// Two tabs, a page that closes, and a browser without room. The old program is a stand-in that writes one row; the book, the checker and the
// browser's database code are the real ones.
import type { JobInSnapshot, LiveEvent } from '@1994/contract';
import { beforeAll, expect, it, vi } from 'vitest';
import { bookSha, type Checker } from '../../src/local/checker';
import { KeepError, openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { initial, receive } from '../../src/phone/store';
import { book, oldComputers, program, realChecker } from './book';

const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const values = (name: string) => ({ name, postcode: '13010000', state: 'SP', group: 'N' });

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });
/** The customers that came after the 22 of the starting book. */
const rowsOf = (files: Files) => checker.rows(files).slice(22);

let n = 0;
const database = () => `practice ${n++}`;
/** One tab. Its page hears the messages through the real store. */
async function tab(name: string, { typing, change = (keep) => keep }: { typing?: () => Promise<void>; change?: (keep: Keep) => Keep } = {}) {
  const keep = change(await openKeep(name));
  let page = initial('');
  const gone = vi.fn();
  const practice = await runPractice({ keep, checker, computers: oldComputers(checker, typing), program, book }, {
    onGone: gone,
    onEvent(event: LiveEvent) { if (!page.shopId) page = initial(event.shopId); page = receive(page, event, 0); },
  });
  const job = (id: string): JobInSnapshot | undefined => page.jobs.get(id);
  return { practice, keep, job, state: (id: string) => job(id)?.state, page: () => page, gone };
}
const kept = async (name: string) => {
  const keep = await openKeep(name);
  await keep.shop({ shopId: 'nobody', deviceId: 'nobody' }); // gives the number of the book that is there
  const all = await keep.load();
  keep.close();
  return all;
};
const gate = () => { let open!: () => void; const shut = new Promise<void>((done) => { open = done; }); return { shut, open }; };
const full = async () => { throw new KeepError('full'); };

it('the stand-in types one entry, and it is kept with its receipt', async () => {
  const name = database();
  const { practice, state } = await tab(name);
  await practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(state(ONE)).toBe('saved'));
  const { head, line } = await kept(name);
  expect(head!.sha).toBe(await bookSha(head!.files));
  expect(line).toMatchObject([{ view: { id: ONE, state: 'saved' } }]);
  expect(practice.stored().has(ONE)).toBe(true);
  practice.close();
});

/** A page that was closed while it typed this entry. */
async function closedWhileTyping(name: string) {
  const closed = gate();
  const before = await tab(name, { typing: () => closed.shut });
  await before.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(before.state(ONE)).toBe('typing'));
  before.practice.close();
  closed.open();
}

it('a page that was closed while it typed: nobody can see that computer any more, so nothing is typed until a person taps', async () => {
  const name = database();
  await closedWhileTyping(name);
  for (let times = 0; times < 2; times++) {
    const later = await tab(name);
    await later.practice.save(values('BEA'), TWO);
    await new Promise((done) => setTimeout(done, 30));
    expect(later.job(ONE)).toMatchObject({ state: 'unsure', reason: 'computer_lost' });
    expect(later.state(TWO)).toBe('waiting');
    expect(later.practice.question()).toMatchObject({ id: ONE, files: undefined, usable: false });
    expect(rowsOf(later.practice.files())).toEqual([]);
    later.practice.close();
  }
  const last = await tab(name);
  // The page sends an entry again by itself when it was closed too early. That is no tap, so it changes nothing.
  expect(await last.practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await new Promise((done) => setTimeout(done, 30));
  expect(last.state(ONE)).toBe('unsure');
  await last.practice.choose('last', last.practice.question()?.number ?? '');
  await vi.waitFor(() => expect([last.state(ONE), last.state(TWO)]).toEqual(['saved', 'saved']));
  expect(rowsOf((await kept(name)).head!.files).map((r) => r.values.NOMCLI)).toEqual(['ANA', 'BEA']);
  last.practice.close();
});

it('two tabs that find the same entry in doubt keep one record and one receipt', async () => {
  const name = database();
  await closedWhileTyping(name);
  // Both read the book before either of them asks.
  const [both, reads] = [gate(), vi.fn()];
  const change = (keep: Keep): Keep => ({ ...keep, load: async () => { const all = await keep.load(); reads(); if (reads.mock.calls.length === 2) both.open(); await both.shut; return all; } });
  const [second, first] = await Promise.all([tab(name, { change }), tab(name, { change })]);
  // Each of them asked, so there are two answers. A tap in either tab goes on with the next one.
  for (let tap = 0; tap < 8 && !(first.practice.stored().has(ONE) && second.practice.stored().has(ONE)); tap++) {
    const one = [first, second][tap % 2]!.practice;
    await one.choose('last', one.question()?.number ?? '');
    await one.save(values('ANA'), ONE);
    await new Promise((done) => setTimeout(done, 60));
  }
  for (const one of [first, second]) { expect(one.state(ONE)).toBe('saved'); expect(one.practice.stored().has(ONE)).toBe(true); expect(one.page().needSnapshot).toBe(false); }
  // The tab that lost goes on from the book of the other one.
  await second.practice.save(values('BEA'), TWO);
  await vi.waitFor(() => expect(second.state(TWO)).toBe('saved'));
  const { head, line, questions } = await kept(name);
  expect(rowsOf(head!.files).map((r) => r.values.NOMCLI)).toEqual(['ANA', 'BEA']);
  expect(line.map((e) => [e.view.id, e.view.state])).toEqual([[ONE, 'saved'], [TWO, 'saved']]);
  expect(questions).toEqual([]);
  first.practice.close();
  second.practice.close();
});

it('a tab that is still typing keeps nothing while another tab asks about the same entry', async () => {
  const name = database();
  const slow = gate();
  const typing = await tab(name, { typing: () => slow.shut });
  await typing.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(typing.state(ONE)).toBe('typing'));
  const other = await tab(name);
  expect(other.job(ONE)).toMatchObject({ state: 'unsure', reason: 'computer_lost' });
  slow.open();
  await vi.waitFor(() => expect(typing.state(ONE)).toBe('unsure'));
  expect(typing.practice.stored().has(ONE)).toBe(false);
  expect(rowsOf((await kept(name)).head?.files ?? book)).toHaveLength(0);
  await other.practice.choose('last', other.practice.question()?.number ?? '');
  // The other tab had its own question by then or not. Each needs its answer.
  if (other.practice.question()) await other.practice.choose('last', other.practice.question()?.number ?? '');
  await vi.waitFor(() => expect(other.state(ONE)).toBe('saved'));
  await typing.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(typing.state(ONE)).toBe('saved'));
  expect(rowsOf((await kept(name)).head!.files)).toHaveLength(1);
  typing.practice.close();
  other.practice.close();
});

it('a number that another tab has saved is answered with that entry, and not typed again', async () => {
  const name = database();
  const second = await tab(name);
  const first = await tab(name);
  await first.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(first.state(ONE)).toBe('saved'));
  expect(await second.practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await vi.waitFor(() => expect(second.state(ONE)).toBe('saved'));
  await expect(second.practice.save(values('BEA'), ONE)).rejects.toThrow(/different body/);
  expect(rowsOf((await kept(name)).head!.files)).toHaveLength(1);
  first.practice.close();
  second.practice.close();
});

it('a browser that fills up before the first letter says so, and the next entry goes on', async () => {
  const name = database();
  let room = false;
  const change = (keep: Keep): Keep => ({ ...keep, put: (e) => (!room && e.view.id === ONE && e.view.state !== 'waiting' ? full() : keep.put(e)) });
  const { practice, state, job } = await tab(name, { change });
  await practice.save(values('ANA'), ONE);
  await practice.save(values('BEA'), TWO);
  await vi.waitFor(() => expect(job(ONE)).toMatchObject({ state: 'set_aside', reason: 'storage_full' }));
  await vi.waitFor(() => expect(state(TWO)).toBe('saved'));
  expect(state(ONE)).toBe('set_aside');
  // The same number goes on when there is room, so a reload in between cannot make two of it.
  room = true;
  expect(await practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await vi.waitFor(() => expect(state(ONE)).toBe('saved'));
  practice.close();
  const later = await tab(name);
  await new Promise((done) => setTimeout(done, 30));
  expect(rowsOf(later.practice.files()).map((r) => r.values.NOMCLI)).toEqual(['BEA', 'ANA']);
  later.practice.close();
});

/** Another tab throws the book away and begins a new one. */
const newBook = async (name: string) => { const keep = await openKeep(name); await keep.clear(); keep.close(); return tab(name); };
it.each(['look', 'save', 'typing'] as const)('a tab whose book was thrown away finds that out, and writes nothing into the next book: %s', async (how) => {
  const name = database();
  const slow = gate();
  const old = await tab(name, { typing: () => (how === 'typing' ? slow.shut : Promise.resolve()) });
  if (how !== 'look') await old.practice.save(values('ANA'), ONE);
  if (how === 'save') await vi.waitFor(() => expect(old.state(ONE)).toBe('saved'));
  if (how === 'typing') await vi.waitFor(() => expect(old.state(ONE)).toBe('typing'));
  const next = await newBook(name);
  expect(next.practice.shopId).not.toBe(old.practice.shopId);
  expect(old.gone).not.toHaveBeenCalled();
  if (how === 'look') await old.practice.check();
  if (how === 'save') await expect(old.practice.save(values('BEA'), TWO)).rejects.toMatchObject({ why: 'open_elsewhere' });
  slow.open();
  await vi.waitFor(() => expect(old.gone).toHaveBeenCalledOnce());
  expect(await kept(name)).toEqual({ head: undefined, line: [], questions: [] });
  await next.practice.check();
  expect(next.gone).not.toHaveBeenCalled();
  next.practice.close();
});
