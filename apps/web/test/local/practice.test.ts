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
import { waits } from './waits';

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
async function tab(name: string, { typing, change = (keep) => keep, take }: { typing?: () => Promise<void>; change?: (keep: Keep) => Keep; take?: boolean } = {}) {
  const keep = change(await openKeep(name));
  let page = initial('');
  const left = gate();
  const gone = vi.fn((_why?: string) => left.open());
  const job = (id: string): JobInSnapshot | undefined => page.jobs.get(id);
  const state = (id: string) => job(id)?.state;
  const { ends, heard } = waits(state);
  const practice = await runPractice({ keep, checker, computers: oldComputers(checker, typing), program, book }, {
    take, onGone: gone,
    onEvent(event: LiveEvent) { if (!page.shopId) page = initial(event.shopId); page = receive(page, event, 0); heard(); },
  });
  return { practice, keep, job, state, ends, page: () => page, gone, left: left.shut };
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
  const { practice, ends } = await tab(name);
  await practice.save(values('ANA'), ONE);
  await ends(ONE, 'saved');
  const { head, line } = await kept(name);
  expect(head!.sha).toBe(await bookSha(head!.files));
  expect(line).toMatchObject([{ view: { id: ONE, state: 'saved' } }]);
  expect(practice.stored().has(ONE)).toBe(true);
  practice.close();
});

/** A page that was closed while it typed this entry. */
async function closedWhileTyping(name: string) {
  const [begun, closed] = [gate(), gate()];
  const before = await tab(name, { typing: () => { begun.open(); return closed.shut; } });
  await before.practice.save(values('ANA'), ONE);
  await before.ends(ONE, 'typing');
  await begun.shut;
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
  await Promise.all([last.ends(ONE, 'saved'), last.ends(TWO, 'saved')]);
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
    await vi.waitFor(() => expect(one.question() ?? one.stored().has(ONE)).toBeTruthy(), { timeout: 4000 });
  }
  for (const one of [first, second]) { expect(one.state(ONE)).toBe('saved'); expect(one.practice.stored().has(ONE)).toBe(true); expect(one.page().needSnapshot).toBe(false); }
  // The tab that lost goes on from the book of the other one.
  await second.practice.save(values('BEA'), TWO);
  await second.ends(TWO, 'saved');
  const { head, line, questions } = await kept(name);
  expect(rowsOf(head!.files).map((r) => r.values.NOMCLI)).toEqual(['ANA', 'BEA']);
  expect(line.map((e) => [e.view.id, e.view.state])).toEqual([[ONE, 'saved'], [TWO, 'saved']]);
  expect(questions).toEqual([]);
  first.practice.close();
  second.practice.close();
});

it('a tab that is still typing keeps nothing while another tab asks about the same entry', async () => {
  const name = database();
  const [begun, slow] = [gate(), gate()];
  const typing = await tab(name, { typing: () => { begun.open(); return slow.shut; } });
  await typing.practice.save(values('ANA'), ONE);
  await typing.ends(ONE, 'typing');
  await begun.shut;
  const other = await tab(name);
  expect(other.job(ONE)).toMatchObject({ state: 'unsure', reason: 'computer_lost' });
  slow.open();
  await typing.ends(ONE, 'unsure');
  expect(typing.practice.stored().has(ONE)).toBe(false);
  expect(rowsOf((await kept(name)).head?.files ?? book)).toHaveLength(0);
  await other.practice.choose('last', other.practice.question()?.number ?? '');
  // The other tab had its own question by then or not. Each needs its answer.
  if (other.practice.question()) await other.practice.choose('last', other.practice.question()?.number ?? '');
  await other.ends(ONE, 'saved');
  await typing.practice.save(values('ANA'), ONE);
  await typing.ends(ONE, 'saved');
  expect(rowsOf((await kept(name)).head!.files)).toHaveLength(1);
  typing.practice.close();
  other.practice.close();
});

it.each(['the browser tells it', 'nobody tells it, and it goes on typing', 'it stands still for a question, and goes on after that', 'it stands still for a question, and the browser tells it'] as const)('the book is taken over in another tab in the middle of an entry: %s', async (how) => {
  const name = database();
  const [begun, asleep] = [gate(), gate()];
  const old = await tab(name, { typing: () => { begun.open(); return asleep.shut; } });
  await old.practice.save(values('ANA'), ONE);
  await old.ends(ONE, 'typing');
  await begun.shut;
  const asked = how.startsWith('it stands still');
  if (asked) { old.practice.hold(true); expect(old.page().paused).toBe(true); }
  const other = await tab(name, { take: true });
  expect(other.job(ONE)).toMatchObject({ state: 'unsure', reason: 'computer_lost' });
  // The question stood in the old tab. In the new one nothing stands still.
  expect(other.page().paused).toBe(false);
  if (how.endsWith('the browser tells it')) old.practice.taken();
  if (asked) old.practice.hold(false);
  asleep.open();
  await old.left;
  expect(old.gone.mock.calls).toEqual([['open_elsewhere']]);
  expect(['typing', 'checking']).toContain(old.state(ONE));
  expect(rowsOf((await kept(name)).head?.files ?? book)).toHaveLength(0);
  await other.practice.choose('last', other.practice.question()!.number);
  await other.ends(ONE, 'saved');
  // The first tab takes it back in the same way.
  const back = await tab(name, { take: true });
  expect(back.practice.stored().has(ONE)).toBe(true);
  await expect(other.practice.save(values('BEA'), TWO)).rejects.toMatchObject({ why: 'open_elsewhere' });
  await other.left;
  await back.practice.save(values('BEA'), TWO);
  await back.ends(TWO, 'saved');
  expect(rowsOf((await kept(name)).head!.files).map((r) => r.values.NOMCLI)).toEqual(['ANA', 'BEA']);
  back.practice.close();
});

it('the book is taken over while this tab still opens it: it says so, and not that it is broken', async () => {
  const name = database();
  const left = await tab(name, { typing: () => new Promise(() => undefined) });
  await left.practice.save(values('ANA'), ONE);
  await left.ends(ONE, 'typing');
  left.practice.close();
  let other: Awaited<ReturnType<typeof tab>> | undefined;
  // Ana was being typed, so the opening asks about her first. That is where the other tab comes.
  const change = (keep: Keep): Keep => ({ ...keep, async ask(...all) { other = await tab(name, { take: true }); return keep.ask(...all); } });
  await expect(tab(name, { change })).rejects.toMatchObject({ why: 'open_elsewhere' });
  expect(other!.job(ONE)).toMatchObject({ state: 'unsure' });
  other!.practice.close();
});

it('a number that another tab has saved is answered with that entry, and not typed again', async () => {
  const name = database();
  const second = await tab(name);
  const first = await tab(name);
  await first.practice.save(values('ANA'), ONE);
  await first.ends(ONE, 'saved');
  expect(await second.practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await second.ends(ONE, 'saved');
  await expect(second.practice.save(values('BEA'), ONE)).rejects.toThrow(/different body/);
  expect(rowsOf((await kept(name)).head!.files)).toHaveLength(1);
  first.practice.close();
  second.practice.close();
});

it('a browser that fills up before the first letter says so, and the next entry goes on', async () => {
  const name = database();
  let room = false;
  const change = (keep: Keep): Keep => ({ ...keep, put: (e) => (!room && e.view.id === ONE && e.view.state !== 'waiting' ? full() : keep.put(e)) });
  const { practice, state, ends, job } = await tab(name, { change });
  await practice.save(values('ANA'), ONE);
  await practice.save(values('BEA'), TWO);
  await ends(ONE, 'set_aside');
  expect(job(ONE)).toMatchObject({ reason: 'storage_full' });
  await ends(TWO, 'saved');
  expect(state(ONE)).toBe('set_aside');
  // The same number goes on when there is room, so a reload in between cannot make two of it.
  room = true;
  expect(await practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await ends(ONE, 'saved');
  practice.close();
  const later = await tab(name);
  await new Promise((done) => setTimeout(done, 30));
  expect(rowsOf(later.practice.files()).map((r) => r.values.NOMCLI)).toEqual(['BEA', 'ANA']);
  later.practice.close();
});

it.each(['by itself', 'look', 'save'] as const)('somebody deletes the data of this site under an open page: nothing is Saved any more (%s)', async (how) => {
  const name = database();
  // A browser can also close the database without a word to this page.
  const { practice, ends, gone, left } = await tab(name, { change: (keep) => (how === 'by itself' ? keep : { ...keep, lost: () => undefined }) });
  await practice.save(values('ANA'), ONE);
  await ends(ONE, 'saved');
  await new Promise((done, fail) => { const ask = indexedDB.deleteDatabase(name); ask.onsuccess = done; ask.onerror = fail; ask.onblocked = fail; });
  if (how === 'look') await practice.check();
  if (how === 'save') await expect(practice.save(values('BEA'), TWO)).rejects.toMatchObject({ why: 'open_elsewhere' });
  await left;
  expect(gone.mock.calls).toEqual([[undefined]]);
});
it('a page that closes by itself does not say that its book is gone', async () => {
  const { practice, gone } = await tab(database());
  practice.close();
  await practice.check();
  expect(gone).not.toHaveBeenCalled();
});

/** Another tab throws the book away and begins a new one. */
const newBook = async (name: string) => { const keep = await openKeep(name); await keep.clear(); keep.close(); return tab(name); };
it.each(['look', 'save', 'typing'] as const)('a tab whose book was thrown away finds that out, and writes nothing into the next book: %s', async (how) => {
  const name = database();
  const [begun, slow] = [gate(), gate()];
  const old = await tab(name, { typing: () => { begun.open(); return how === 'typing' ? slow.shut : Promise.resolve(); } });
  if (how !== 'look') await old.practice.save(values('ANA'), ONE);
  if (how === 'save') await old.ends(ONE, 'saved');
  if (how === 'typing') { await old.ends(ONE, 'typing'); await begun.shut; }
  const next = await newBook(name);
  expect(next.practice.shopId).not.toBe(old.practice.shopId);
  expect(old.gone).not.toHaveBeenCalled();
  if (how === 'look') await old.practice.check();
  if (how === 'save') await expect(old.practice.save(values('BEA'), TWO)).rejects.toMatchObject({ why: 'open_elsewhere' });
  slow.open();
  await old.left;
  expect(old.gone.mock.calls).toEqual([['open_elsewhere']]);
  expect(await kept(name)).toEqual({ head: undefined, line: [], questions: [] });
  await next.practice.check();
  expect(next.gone).not.toHaveBeenCalled();
  next.practice.close();
});
