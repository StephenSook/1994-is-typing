// An entry that was given up, a storage that fails once, and a copy that is closed in the middle, with the real steps, store and checker.
import type { LiveEvent } from '@1994/contract';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Checker } from '../../src/local/checker';
import type { Computers } from '../../src/local/computer';
import { Stop } from '../../src/local/driver';
import { KeepError, openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { initial, receive } from '../../src/phone/store';
import { book, customers, edited, oldComputers, program, realChecker, shape, typed, type Person } from './book';
import { play } from './model';
import { waits } from './waits';

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });
beforeEach(() => { vi.spyOn(console, 'warn').mockReturnValue(undefined); });
const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const ANA = { name: 'Sample, Ana', postcode: '13010000', state: 'SP', group: 'N' };
const BEA = { ...ANA, name: 'Sample, Bea' };
const few = (ms = 80) => new Promise((done) => { setTimeout(done, ms); });
const often = (files: Files, who: string) => checker.rows(files).filter((r) => r.values.NOMCLI === who).length;
const anaByHand = (files: Files) => typed(files, '23', { NOMCLI: 'SAMPLE, ANA', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' });
const phone = (files: Files) => edited(files, '5', { TELCLI: '(0019)555-0199' });
const once = (work: (files: Files) => Files) => { let left = 1; return (files: Files) => (left-- > 0 ? work(files) : files); };
let n = 0;
async function tab(name: string, { person, typing, change = (k: Keep) => k, pcs = (own: Computers) => own }: { person?: Person; typing?: () => Promise<void>; change?: (k: Keep) => Keep; pcs?: (own: Computers) => Computers } = {}) {
  let page = initial('');
  const state = (id: string) => page.jobs.get(id)?.state;
  const { until, heard } = waits(state);
  const practice = await runPractice({ keep: change(await openKeep(name)), checker, computers: pcs(oldComputers(checker, typing, person)), program, book }, {
    dark: 0, retry: 5, onEvent(e: LiveEvent) { if (!page.shopId) page = initial(e.shopId); page = receive(page, e, 0); heard(); },
  });
  return { practice, state, until, page: () => page, ends: (id: string, s: string) => vi.waitFor(() => expect(state(id)).toBe(s), { timeout: 4000 }) };
}
const db = () => `given up ${Date.now()} ${n++}`;

it.each(['set_aside', 'control: still waiting'])('the entry was given up, a person types it by hand, "Keep it", then "Try again": %s', async (how) => {
  let desk: ((f: Files) => Files) | undefined;
  let stops = how === 'set_aside' ? 2 : 0;
  const pcs = (own: Computers): Computers => ({ ...own, cut: async () => { const d = await own.cut(); return d && desk ? desk(d) : d; } });
  const { practice, ends, state } = await tab(db(), { typing: async () => { if (stops-- > 0) throw new Stop('stopped', 'x'); }, pcs });
  if (how === 'set_aside') { await practice.save(ANA, ONE); await ends(ONE, 'set_aside'); }
  await practice.cut();        // a computer stands there
  desk = anaByHand;            // the person types Ana there by hand
  await practice.cut();
  desk = undefined;
  expect(practice.question()?.usable).toBe(true);
  if (how !== 'set_aside') await practice.save(ANA, ONE); // waits behind the question
  await practice.choose('found', practice.question()!.number);
  await few();
  await practice.save(ANA, ONE); // "Try again", and nobody said "It is not there"
  await few(400);
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  practice.close();
});

it('the same in the model', async () => {
  expect(await play(checker, [{ at: 'typing', does: 'stop' }, { at: 'typing', does: 'stop' }, { at: 'plug', does: 'ours', nth: 2 }], ['cut', 'cut', 'found', 'again'])).toEqual([]);
});

it('without any plug: the next entry is saved, the person types Ana at that computer, one more entry comes', async () => {
  let stops = 2; let at = 0; const CY = '33333333-3333-4333-8333-333333333333';
  const byHand = (f: Files) => (++at === 4 ? typed(f, '24', { NOMCLI: 'SAMPLE, ANA', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' }) : f);
  const { practice, ends, state } = await tab(db(), { typing: async () => { if (stops-- > 0) throw new Stop('stopped', 'x'); }, person: { before: byHand } });
  await practice.save(ANA, ONE); await ends(ONE, 'set_aside');
  await practice.save(BEA, TWO); await ends(TWO, 'saved');
  await practice.save({ ...ANA, name: 'Sample, Cy' }, CY); await ends(CY, 'unsure');
  await practice.choose('found', practice.question()!.number); await ends(CY, 'saved');
  await practice.save(ANA, ONE); await few(400);
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  practice.close();
});

it('a save that the browser could not keep once, and then could, behind a question: the page hears that it waits', async () => {
  let shut = false;
  const change = (k: Keep): Keep => ({ ...k, put: async (e) => { if (shut && e.view.id === TWO) { shut = false; throw new KeepError('closed'); } return k.put(e); } });
  const { practice, ends, state } = await tab(db(), { person: { before: once(phone) }, change });
  await practice.save(ANA, ONE); await ends(ONE, 'unsure');
  shut = true;
  await expect(practice.save(BEA, TWO)).rejects.toMatchObject({ why: 'closed' });
  await practice.save(BEA, TWO);
  await few();
  expect(state(TWO)).toBe('waiting');
  practice.close();
});

it('the copy is closed between two old computers: no new one starts', async () => {
  let closed = false; let after = 0; let close: () => void = () => undefined; let arm = false;
  const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc,
    start: async (f, d) => { if (closed) after++; await pc.start(f, d); },
    last: async () => { const d = await pc.last(); if (arm) setTimeout(() => { closed = true; close(); }, 0); return d; } }; } });
  const crypt = crypto.subtle.digest.bind(crypto.subtle);
  const { practice } = await tab(db(), { pcs });
  close = practice.close; arm = true;
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (a, b) => { await few(5); return crypt(a, b); });
  await practice.save(ANA, ONE);
  await few(300);
  vi.restoreAllMocks();
  expect([closed, after]).toEqual([true, 0]);
});

it('the old computer dies while it stands idle, then an entry: it ends', async () => {
  let dead = false;
  const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); let mine = false; const gone = () => { if (mine && dead) throw new Stop('stopped', 'the old computer was switched off'); }; return { ...pc,
    start: async (f, d) => { mine = !dead; await pc.start(f, d); }, type: async (p) => { gone(); await pc.type(p); }, last: async () => { gone(); return pc.last(); } }; } });
  const { practice, ends, until, state } = await tab(db(), { pcs });
  dead = true;
  await practice.save(ANA, ONE);
  await until(ONE, 'saved or unsure', () => ['saved', 'unsure'].includes(state(ONE)!));
  if (practice.question()) await practice.choose('last', practice.question()!.number);
  await ends(ONE, 'saved');
  expect(often(practice.files(), 'SAMPLE, ANA')).toBe(1);
  practice.close();
});

it.each(['while it stands there', 'by the next entry'])('nobody can read the disk of a computer that stood there without an entry: a person is asked (%s)', async (how) => {
  let gone = false;
  const pcs = (own: Computers): Computers => ({ ...own, cut: async () => { const d = await own.cut(); return gone ? undefined : d; }, make: (seen) => { const pc = own.make(seen); return { ...pc, last: async () => { const d = await pc.last(); if (gone) throw new Error('the disk cannot be read'); return d; } }; } });
  const { practice, ends, until, state } = await tab(db(), { pcs });
  gone = true;
  if (how === 'by the next entry') await practice.save({ ...ANA, name: 'Sample, Ana' }, ONE); else await practice.cut();
  await until(ONE, 'a question', () => !!practice.question());
  gone = false;
  expect(practice.question()).toMatchObject({ files: undefined, usable: false });
  await practice.choose('last', practice.question()!.number);
  if (!state(ONE)) await practice.save(ANA, ONE);
  await ends(ONE, 'saved');
  expect(often(practice.files(), 'SAMPLE, ANA')).toBe(1);
  practice.close();
});

it('nobody can read the disk of a computer that makes room for the book that was found: a person is asked', async () => {
  const name = db();
  const one = await tab(name, { person: { before: once(phone) } });
  await one.practice.save(ANA, ONE); await one.ends(ONE, 'unsure');
  one.practice.close();
  let gone = false;
  const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, last: async () => { const d = await pc.last(); if (gone) { gone = false; throw new Error('the disk cannot be read'); } return d; } }; } });
  const { practice, until } = await tab(name, { pcs }); // a computer with the last good book stands there
  const first = practice.question()!.number;
  gone = true;
  await practice.choose('found', first);
  await until(ONE, 'another question', () => !!practice.question() && practice.question()!.number !== first);
  expect(practice.question()).toMatchObject({ id: undefined, files: undefined });
  practice.close();
});

it('an entry that was given up is looked up too, and one that is not in the book that was found keeps its state', async () => {
  let stops = 4; let desk: ((f: Files) => Files) | undefined;
  const pcs = (own: Computers): Computers => ({ ...own, cut: async () => { const d = await own.cut(); return d && desk ? desk(d) : d; } });
  const { practice, ends, state } = await tab(db(), { typing: async () => { if (stops-- > 0) throw new Stop('stopped', 'x'); }, pcs });
  await practice.save(ANA, ONE); await ends(ONE, 'set_aside');
  await practice.save(BEA, TWO); await ends(TWO, 'set_aside');
  await practice.cut(); desk = anaByHand; await practice.cut(); desk = undefined;
  await practice.choose('found', practice.question()!.number);
  expect([state(ONE), state(TWO)]).toEqual(['unsure', 'set_aside']);
  practice.close();
});

it('a book with a broken file cannot be kept: from it no entry could be saved any more', async () => {
  const torn = (files: Files): Files => files.map(([name, b]) => [name, name === 'CVBPECAS.DBF' ? Uint8Array.from([...b, 7]) : b]);
  const { practice, ends } = await tab(db(), { person: { before: once(torn) } });
  await practice.save(ANA, ONE); await ends(ONE, 'unsure');
  expect(practice.question()).toMatchObject({ usable: false });
  await practice.choose('last', practice.question()!.number);
  await ends(ONE, 'saved');
  practice.close();
});

it.each(['the same page', 'the page was opened again'])('the browser could not write the entry down once, the person types it by hand, "Keep it", then "Try again": %s', async (where) => {
  const name = db();
  let shut = true; let desk = false;
  const change = (k: Keep): Keep => ({ ...k, put: async (e) => { if (shut) { shut = false; throw new KeepError('closed'); } return k.put(e); } });
  const byHand = (f: Files) => (desk ? (desk = false, anaByHand(f)) : f);
  let now = await tab(name, { change, person: { before: byHand } });
  await expect(now.practice.save(ANA, ONE)).rejects.toMatchObject({ why: 'closed' }); // the page says: set aside
  desk = true;
  await now.practice.save(BEA, TWO); await now.ends(TWO, 'unsure');
  // The phone keeps what nobody took, and says it together with the answer.
  await now.practice.choose('found', now.practice.question()!.number, [{ id: ONE, values: ANA }]); await now.ends(TWO, 'saved');
  if (where !== 'the same page') { now.practice.close(); now = await tab(name); }
  await now.practice.save(ANA, ONE); await few(400);
  expect([now.state(ONE), often(now.practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  now.practice.close();
});

it('an entry that was typed under a number before, and then a person types it by hand under another one, "Keep it", "Try again"', async () => {
  // First the plug: the entry is asked about under number 23. "Put it back". Then it is given up, and number 23 goes to another customer.
  let desk: ((f: Files) => Files) | undefined; let stops = 0; let own!: Computers;
  const after = once(phone);
  const pcs = (real: Computers): Computers => (own = { ...real, cut: async () => { const d = await real.cut(); return d && desk ? desk(d) : d; } });
  const { practice, ends, state } = await tab(db(), { typing: async () => { if (stops-- > 0) throw new Stop('stopped', 'x'); }, person: { after }, pcs });
  expect(own).toBeDefined();
  await practice.save(ANA, ONE); await ends(ONE, 'unsure');
  stops = 2;
  await practice.choose('last', practice.question()!.number); await ends(ONE, 'set_aside');
  await practice.cut();
  desk = (f) => typed(typed(f, '23', { NOMCLI: 'SAMPLE, CY', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' }), '24', { NOMCLI: 'SAMPLE, ANA', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' });
  await practice.cut();
  desk = undefined;
  await practice.choose('found', practice.question()!.number); await few();
  await practice.save(ANA, ONE); await few(400);
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 1]);
  practice.close();
});

/** Somebody at the desk deletes the newest customer. */
const newestGone = (files: Files) => files.map(([name, old]): Files[number] => {
  if (old !== customers(files)) return [name, old];
  const { start, count, size } = shape(old);
  const now = old.slice(); now[start + (count - 1) * size] = 0x2a;
  return [name, now];
});
const THREE = '33333333-3333-4333-8333-333333333333';
const reason = (page: ReturnType<typeof initial>, id: string) => page.jobs.get(id)?.reason;

/** Waits for the question, however slow this computer is, and goes on with the book as it was found. An answer and a tap have done their work when they come back. */
const takeFound = async (practice: Awaited<ReturnType<typeof tab>>['practice']) => {
  await vi.waitFor(() => expect(practice.question()).toBeDefined(), { timeout: 15000 });
  await practice.choose('found', practice.question()!.number);
};

/** The first customer is saved. The second one is typed, in doubt, and then somebody at the desk takes it out of the book again. */
async function secondGone(first: typeof ANA, desk: (files: Files) => Files = (files) => files) {
  let at = 0;
  const person = {
    after: (files: Files) => (++at === 2 ? phone(files) : files),
    before: (files: Files) => (at === 2 && shape(customers(files)).count === 24 ? (at++, desk(newestGone(files))) : files),
  };
  const all = await tab(db(), { person });
  const { practice } = all;
  await practice.save(first, ONE); await all.ends(ONE, 'saved'); await practice.save(ANA, TWO);
  await takeFound(practice);
  await practice.save(BEA, THREE);
  await takeFound(practice); await all.ends(THREE, 'saved');
  return all;
}
it('a second customer with the same words is not in the book: the saved record of the first one does not stop it', async () => {
  const { practice, state, ends } = await secondGone(ANA);
  // The page sends it again by itself: nobody looked, so nothing is typed.
  await practice.save(ANA, TWO);
  expect([state(ONE), state(TWO), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['saved', 'unsure', 1]);
  await practice.save(ANA, TWO, true); await ends(TWO, 'saved');
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['saved', 2]);
  practice.close();
});
it('a saved record that was made into this customer at the desk is not the one that was saved: it counts', async () => {
  const { practice, state, page } = await secondGone({ ...ANA, name: 'Sample, Cy' }, (files) => edited(files, '23', { NOMCLI: 'SAMPLE, ANA' }));
  await practice.save(ANA, TWO, true);
  expect([reason(page(), ONE), state(TWO), reason(page(), TWO), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['row_changed', 'unsure', 'same_words', 1]);
  practice.close();
});

it('a second customer with the same words that is in the book: its own record still counts, and it is not typed twice', async () => {
  let at = 0;
  const { practice, state, page, ends } = await tab(db(), { person: { after: (files) => (++at === 2 ? phone(files) : files) } });
  await practice.save(ANA, ONE); await ends(ONE, 'saved'); await practice.save(ANA, TWO);
  await takeFound(practice);
  await practice.save(ANA, TWO, true);
  expect([state(TWO), reason(page(), TWO), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['unsure', 'same_words', 2]);
  practice.close();
});

it('"the same words are in the book" goes when the book is replaced by one without them', async () => {
  let at = 0;
  const { practice, page, state, ends } = await tab(db(), { person: { after: (files) => (++at === 1 ? phone(files) : files), before: (files) => (at === 1 ? (at++, newestGone(files)) : files) } });
  await practice.save(ANA, ONE);
  await takeFound(practice);
  await practice.save(ANA, ONE, true);
  expect(reason(page(), ONE)).toBe('same_words');
  await practice.save(BEA, TWO);
  await takeFound(practice);
  expect([often(practice.files(), 'SAMPLE, ANA'), reason(page(), ONE)]).toEqual([0, 'may_be_there']);
  await practice.save(ANA, ONE, true); await ends(ONE, 'saved');
  expect([state(ONE), often(practice.files(), 'SAMPLE, ANA')]).toEqual(['saved', 1]);
  practice.close();
});

it('one record is the proof of one entry: the first customer is deleted at the desk, and the next one with the same words gets its number', async () => {
  let at = 0;
  const name = db();
  const person = { after: (files: Files) => (++at === 2 ? phone(files) : files), before: (files: Files) => (at === 1 ? (at++, phone(newestGone(files))) : files) };
  const first = await tab(name, { person });
  await first.practice.save(ANA, ONE); await first.ends(ONE, 'saved');
  await first.practice.save(ANA, TWO); await takeFound(first.practice); await first.ends(TWO, 'saved');
  const told = ({ page, practice }: typeof first) => [often(practice.files(), 'SAMPLE, ANA'), [...practice.stored()], page().jobs.get(ONE)?.state, reason(page(), ONE), page().jobs.get(TWO)?.state];
  expect(told(first)).toEqual([1, [TWO], 'undone', 'row_gone', 'saved']);
  first.practice.close();
  const again = await tab(name);
  expect(told(again)).toEqual([1, [TWO], 'undone', 'row_gone', 'saved']);
  again.practice.close();
});
