// Two things at once in the practice copy, with the real steps, store and checker. The letters are those of the review that found each fault.
import type { LiveEvent } from '@1994/contract';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Checker } from '../../src/local/checker';
import type { Computers } from '../../src/local/computer';
import { KeepError, openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { map } from '../../src/local/sccv';
import { initial, receive } from '../../src/phone/store';
import { book, customers, edited, shape, oldComputers, program, realChecker, type Person } from './book';
import { waits } from './waits';

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });
beforeEach(() => { vi.spyOn(console, 'warn').mockReturnValue(undefined); });
const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const ANA = { name: 'Sample, Ana', postcode: '13010000', state: 'SP', group: 'N' };
const BEA = { ...ANA, name: 'Sample, Bea' };
const PHONE = '(0019)555-0199';
const phone = (files: Files) => edited(files, '5', { TELCLI: PHONE });
const phone6 = (files: Files) => edited(files, '6', { TELCLI: PHONE });
const once = (work: (files: Files) => Files) => { let left = 1; return (files: Files) => (left-- > 0 ? work(files) : files); };
const few = (ms = 80) => new Promise((done) => { setTimeout(done, ms); });
let n = 0;
async function tab(name: string, { person, change = (k: Keep) => k, pcs = (own: Computers) => own }: { person?: Person; change?: (k: Keep) => Keep; pcs?: (own: Computers) => Computers } = {}) {
  let page = initial('');
  const state = (id: string) => page.jobs.get(id)?.state;
  const { until, heard } = waits(state);
  const practice = await runPractice({ keep: change(await openKeep(name)), checker, computers: pcs(oldComputers(checker, undefined, person)), program, book }, {
    dark: 0, onEvent(e: LiveEvent) { if (!page.shopId) page = initial(e.shopId); page = receive(page, e, 0); heard(); },
  });
  return { practice, state, until, job: (id: string) => page.jobs.get(id), page: () => page, ends: (id: string, s: string) => vi.waitFor(() => expect(state(id)).toBe(s), { timeout: 4000 }) };
}
const kept = async (name: string) => { const k = await openKeep(name); await k.shop({ shopId: 'x', deviceId: 'x' }); const all = await k.load(); k.close(); return all; };
const phoneOf = (files: Files, key: string) => checker.rows(files).find((r) => r.key === key)!.values.TELCLI;
const often = (files: Files, who: string) => checker.rows(files).filter((r) => r.values.NOMCLI === who).length;
const db = () => `review ${Date.now()} ${n++}`;

/** Every start of a computer can be held, as on a slow phone. */
function slowStarts() {
  let gate: Promise<void> | undefined; let open: () => void = () => undefined; let waiting = 0;
  return {
    hold() { gate = new Promise((d) => { open = () => { gate = undefined; d(); }; }); }, go: () => open(), waiting: () => waiting,
    pcs: (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, start: async (f, d) => { if (gate) { waiting++; await gate; } await pc.start(f, d); } }; } }),
  };
}

it.each([false, true])('H1 the answer "Keep it" while the computer starts after the plug (slow start: %s)', async (slow) => {
  const s = slowStarts();
  const { practice, ends, state } = await tab(db(), { person: { before: once(phone) }, pcs: s.pcs });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  if (slow) s.hold();
  const back = practice.cut();
  if (slow) await vi.waitFor(() => expect(s.waiting()).toBe(1)); else await back;
  // The start and the answer go one after the other, so the answer may wait for the start.
  const answer = practice.choose('found', practice.question()!.number);
  await few(150); // long enough for an answer that does not wait
  s.go();
  await answer;
  expect(phoneOf(practice.files(), '5')).toBe(PHONE); // the person kept the work of the desk
  await back;
  await vi.waitFor(() => expect(state(ONE) === 'saved' || !!practice.question()).toBe(true), { timeout: 4000 });
  expect(practice.question()).toBeUndefined();
  expect([state(ONE), phoneOf(practice.files(), '5')]).toEqual(['saved', PHONE]);
  practice.close();
});

it('"It is not there" was said about the book before: with the files that were found a person has to look again', async () => {
  const { practice, ends, state } = await tab(db(), { person: { after: once(phone) } });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  await Promise.all([practice.choose('found', practice.question()!.number), practice.save(ANA, ONE, true)]);
  await few(300);
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  // And now a person says so of this book. It is there with the very same words, so the copy asks once more and types nothing.
  await practice.save(ANA, ONE, true);
  await few(300);
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  practice.close();
});

it.each(['alone', 'save just before', 'save just after'])('H2 "Keep it" and the same entry sent once more: %s', async (how) => {
  const name = db();
  const { practice, ends, state } = await tab(name, { person: { after: once(phone) } });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  const work = how === 'alone' ? [practice.choose('found', practice.question()?.number ?? '')] : how === 'save just before' ? [practice.save(ANA, ONE), practice.choose('found', practice.question()?.number ?? '')] : [practice.choose('found', practice.question()?.number ?? ''), practice.save(ANA, ONE)];
  await Promise.allSettled(work);
  await few();
  await practice.save(ANA, ONE);
  await few(200);
  expect([state(ONE), often((await kept(name)).head!.files, 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  practice.close();
});

it.each([[0, 'last'], [0, 'found'], [60, 'last']] as const)('H3 two taps, %i ms apart, on "%s", with a second question behind', async (gap, answer) => {
  const name = db();
  let desk: ((f: Files) => Files) | undefined;
  const pcs = (own: Computers): Computers => ({ ...own, cut: async () => { const d = await own.cut(); return d && desk ? desk(d) : d; } });
  const { practice, ends } = await tab(name, { person: { before: once(phone) }, pcs });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  await practice.cut();      // a computer stands there again
  desk = phone6;             // somebody works at it
  await practice.cut();      // its disk is kept as a second question
  desk = undefined;
  expect((await kept(name)).questions).toHaveLength(2);
  const { number } = practice.question()!; // both taps are for what the person saw
  const a = practice.choose(answer, number);
  if (gap) await few(gap);
  const b = practice.choose(answer, number);
  await Promise.allSettled([a, b]);
  await few(200); // long enough for an answer that takes both
  await vi.waitFor(async () => expect((await kept(name)).questions.length, 'the second question was never shown apart, and its book is gone').toBe(1), { timeout: 4000 });
  practice.close();
});

it.each(['last', 'found'] as const)('two taps at once on one question: %s', async (answer) => {
  const name = db();
  const { practice, state, until } = await tab(name, { person: { before: once(phone) } });
  await practice.save(ANA, ONE);
  await until(ONE, 'a question', () => !!practice.question());
  expect(practice.question()!.usable).toBe(true);
  await Promise.allSettled([practice.choose(answer, practice.question()?.number ?? ''), practice.choose(answer, practice.question()?.number ?? '')]);
  await vi.waitFor(() => expect(state(ONE)).toBe('saved'), { timeout: 4000 });
  await few();
  const all = await kept(name);
  expect([state(ONE), often(all.head!.files, 'SAMPLE, ANA'), all.questions.length, practice.stored().has(ONE)]).toEqual(['saved', 1, 0, true]);
  practice.close();
});

it('two quick saves of one new entry', async () => {
  const name = db();
  const { practice, state } = await tab(name);
  await Promise.all([practice.save(ANA, ONE), practice.save(ANA, ONE), practice.save(BEA, TWO)]);
  await vi.waitFor(() => expect([state(ONE), state(TWO)]).toEqual(['saved', 'saved']), { timeout: 4000 });
  await few(); // a third one would be typed now
  const all = await kept(name);
  expect([state(ONE), state(TWO), often(all.head!.files, 'SAMPLE, ANA'), often(all.head!.files, 'SAMPLE, BEA')]).toEqual(['saved', 'saved', 1, 1]);
  practice.close();
});

it('M a question that the browser had no room for: "Put it back" needs no room', async () => {
  const change = (keep: Keep): Keep => ({ ...keep, ask: () => Promise.reject(new KeepError('full')) });
  const { practice, ends } = await tab(db(), { person: { before: once(phone) }, change });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  await practice.choose('last', practice.question()?.number ?? '');
  await ends(ONE, 'saved');
  practice.close();
});

it('M "Put it back" when the browser has no room for the entry either: the question goes, and the line goes on', async () => {
  const name = db();
  let room = false;
  const change = (keep: Keep): Keep => ({ ...keep, choose: async (...all) => { if (!room && all[3]?.length) { room = true; throw new KeepError('full'); } return keep.choose(...all); } });
  const { practice, ends } = await tab(name, { person: { before: once(phone) }, change });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  await practice.choose('last', practice.question()!.number);
  expect([room, practice.question(), (await kept(name)).questions]).toEqual([true, undefined, []]);
  await ends(ONE, 'saved');
  expect(phoneOf(practice.files(), '5')).not.toBe(PHONE);
  practice.close();
});

it.each([['with the very same words', phone, 'unsure', 1], ['and the desk gave that customer another name', (f: Files) => edited(f, '23', { NOMCLI: 'SOMEBODY ELSE' }), 'saved', 1]] as const)('P1 an entry that may be there, %s: a page that sends it again types nothing, and a person who says that it is not there is believed only when it is not', async (_, work, end, times) => {
  const { practice, ends, job } = await tab(db(), { person: { after: once(work) } });
  await practice.save(ANA, ONE);
  await ends(ONE, 'unsure');
  await practice.choose('found', practice.question()?.number ?? '');
  const was = often(practice.files(), 'SAMPLE, ANA');
  for (let i = 0; i < 5; i++) await practice.save(ANA, ONE);
  await few();
  expect([job(ONE)!.state, often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', was]); // nobody looked
  await practice.save(ANA, ONE, true);
  // On a slow computer typing takes longer. That nothing is typed needs a moment to be seen.
  if (end === 'saved') await ends(ONE, end); else await few(400);
  expect([job(ONE)!.state, often(practice.files(), 'SAMPLE, ANA')]).toEqual([end, times]);
  practice.close();
});

// ---------- leads of two other readers ----------
/** The desk deletes the last customer, as the old program marks it. */
const lastGone = (files: Files): Files => files.map(([f, b]) => { if (f !== map.file) return [f, b]; const now = b.slice(); const s = shape(b); now[s.start + (s.count - 1) * s.size] = 0x2a; return [f, now]; });
const when = (count: number, work: (f: Files) => Files) => { let left = 1; return (f: Files) => (shape(customers(f)).count === count && left-- > 0 ? work(f) : f); };

it.each([['gone', lastGone], ['under another name', (f: Files) => edited(f, '23', { NOMCLI: 'SOMEBODY ELSE' })]] as const)('L5 (Grok 1) the kept book has the row of a saved entry %s, and the entry is still called saved', async (_, work) => {
  const name = db();
  const { practice, ends, state } = await tab(name, { person: { before: when(23, work) } });
  await practice.save(ANA, ONE); await ends(ONE, 'saved');
  await practice.save(BEA, TWO); await ends(TWO, 'unsure');
  await practice.choose('found', practice.question()?.number ?? ''); await ends(TWO, 'saved');
  const all = await kept(name);
  expect(often(all.head!.files, 'SAMPLE, ANA')).toBe(0);
  expect([state(ONE), practice.stored().has(ONE)]).not.toEqual(['saved', true]);
  practice.close();
});

it.each([[false, 'found', 'last'], [false, 'last', 'found'], [true, 'found', 'last'], [true, 'last', 'found']] as const)('L3 (Gemini 3) both answers at once (the browser had no room before: %s): %s, then %s', async (noRoom, a, b) => {
  const name = db();
  let room = !noRoom;
  const change = (keep: Keep): Keep => ({ ...keep, ask: async (...all) => { if (!room) throw new KeepError('full'); return keep.ask(...all); } });
  const { practice, ends, state } = await tab(name, { person: { before: once(phone) }, change });
  await practice.save(ANA, ONE); await ends(ONE, 'unsure');
  room = true;
  await Promise.allSettled([practice.choose(a, practice.question()?.number ?? ''), practice.choose(b, practice.question()?.number ?? '')]);
  await ends(ONE, 'saved');
  await few();
  const all = await kept(name);
  const q = practice.question();
  expect([state(ONE), often(all.head!.files, 'SAMPLE, ANA'), all.questions.length, q]).toEqual(['saved', 1, 0, undefined]);
  practice.close();
});

it.each([false, true])('L4 (Gemini 4) the computer after an answer does not start (%s), and an entry came meanwhile', async (broken) => {
  let arm = false; let hit = 0; let no: (e: Error) => void = () => undefined;
  const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, start: async (f, d) => { if (arm) { arm = false; hit++; await new Promise((done, fail) => { no = broken ? fail : done as never; }); } await pc.start(f, d); } }; } });
  vi.spyOn(console, 'error').mockReturnValue(undefined);
  const { practice, ends, state } = await tab(db(), { person: { after: once(phone) }, pcs });
  await practice.save(ANA, ONE); await ends(ONE, 'unsure');
  arm = true;
  await practice.choose('found', practice.question()?.number ?? '');
  await vi.waitFor(() => expect(hit).toBe(1));
  const second = practice.save(BEA, TWO); // it waits for its turn, and the page says so
  expect(state(TWO)).toBe('waiting');
  no(new Error('the program did not start'));
  await second;
  await ends(TWO, 'saved');
  practice.close();
});

it('L6a (Grok 2) a second tab opens while the first one saves: a question about a saved entry', async () => {
  const name = db();
  let let2: () => void = () => undefined; const until = new Promise<void>((d) => { let2 = d; });
  let typing: () => void = () => undefined; const go = new Promise<void>((d) => { typing = d; });
  const slow = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, type: async (p) => { await go; await pc.type(p); } }; } });
  const first = await tab(name, { pcs: slow });
  await first.practice.save(ANA, ONE); await first.ends(ONE, 'typing'); await few();
  const second = tab(name, { change: (keep) => ({ ...keep, ask: async (...a) => { let2(); await vi.waitFor(async () => expect(first.state(ONE)).toBe('saved'), { timeout: 4000 }); return keep.ask(...a); } }) });
  await until; typing();
  const two = await second;
  await two.practice.save(BEA, TWO); await two.ends(TWO, 'saved');
  first.practice.close(); two.practice.close();
  const third = await tab(name);
  await vi.waitFor(() => expect(third.state(TWO)).toBe('saved'), { timeout: 4000 });
  expect([third.state(ONE), third.state(TWO)]).toEqual(['saved', 'saved']);
  expect(third.practice.question()?.id).not.toBe(ONE); // never a question about a saved entry
  third.practice.close();
});

it('L6b (Grok 3) the second tab asks first, and the first one has a good disk: is anything of the desk lost?', async () => {
  const name = db();
  let typing: () => void = () => undefined; const go = new Promise<void>((d) => { typing = d; });
  const slow = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, type: async (p) => { await go; await pc.type(p); } }; } });
  const first = await tab(name, { pcs: slow });
  await first.practice.save(ANA, ONE); await first.ends(ONE, 'typing'); await few();
  const two = await tab(name);
  typing(); await vi.waitFor(() => expect(first.practice.question()).toBeDefined(), { timeout: 4000 });
  await first.practice.choose('last', first.practice.question()?.number ?? ''); await first.ends(ONE, 'saved');
  expect(often((await kept(name)).head!.files, 'SAMPLE, ANA')).toBe(1);
  first.practice.close(); two.practice.close();
});
