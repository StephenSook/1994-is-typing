// The preview of an undo is not there at once. The page rings, asks again and says at last what became of it.
import type { UndoPreview } from '@1994/contract';
import { afterEach, expect, it, vi } from 'vitest';
import { ID, mine } from './open-page';
import { goneRow, LATER, phone, savedJob, table, timers } from './real-line';

const MINUTE = 60000;
const previewAt = (expectedHead: number): UndoPreview => ({ previewId: crypto.randomUUID(), targetJobId: ID, expectedHead, gone: [goneRow], laterJobs: 0, endsAt: LATER });
const no = (details: string, status = 409) => Object.assign(Error('no'), { code: `PT${status}`, details, status });
const see = (state: 'visible' | 'hidden') => { vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state); document.dispatchEvent(new Event('visibilitychange')); };
afterEach(() => vi.restoreAllMocks());

/** A shop with one entry, and what it says to each question. The last answer counts for all that follow. */
async function open(...answers: ((head: number) => unknown)[]) {
  const time = timers();
  const all = phone({ computer: true, clock: time });
  const page = all.open();
  /** While the time goes on the machine says every few seconds that it is there, as the real one does. */
  const clock = { ...time, async pass(ms: number) {
    for (let left = ms; left > 9000; left -= 9000) { await time.pass(9000); if (page.now.get().link === 'open') await page.hear({ t: 'here' } as never); }
    await time.pass(ms % 9000 || Math.min(ms, 9000));
  } };
  await page.hear(table([], 7));
  await page.save(mine());
  await clock.settle();
  await page.hear(table([savedJob(mine(), 7)], 7, 8));
  all.rings.length = 0;
  const heads: number[] = [];
  /** How many questions have no answer yet, at most. */
  const open = { now: 0, most: 0 };
  all.others.preview_undo = async ({ expected_head: head }) => {
    heads.push(head as number);
    open.most = Math.max(open.most, ++open.now);
    try {
      const answer = await answers[Math.min(heads.length, answers.length) - 1]!(head as number);
      if (answer instanceof Error) throw answer;
      return answer;
    } finally { open.now--; }
  };
  const ask = (signal?: AbortSignal) => {
    const end: { preview?: UndoPreview; error?: unknown } = {};
    void page.line.previewUndo(ID, signal).then((preview) => { end.preview = preview; }, (error: unknown) => { end.error = error; });
    return end;
  };
  return { ...all, page, clock, heads, open, ask };
}

it('rings without a number after the first "not yet" and shows the preview when it is there', async () => {
  const { ask, clock, heads, rings, page } = await open(() => null, () => null, previewAt);
  const end = ask();
  await clock.settle();
  expect([heads.length, rings]).toEqual([1, [undefined]]);
  await clock.pass(3999);
  expect([heads.length, end]).toEqual([2, {}]);
  await clock.pass(1);
  expect(end.preview).toMatchObject({ targetJobId: ID, expectedHead: 7 });
  await clock.pass(MINUTE);
  expect([heads, rings]).toEqual([[7, 7, 7], [undefined]]);
  page.line.close();
});

it('a preview that is there at once needs no ring', async () => {
  const { ask, clock, rings, page } = await open(previewAt);
  const end = ask();
  await clock.settle();
  expect(end.preview).toBeTruthy();
  expect(rings).toEqual([]);
  page.line.close();
});

it('stops after two minutes: 60 questions, 12 rings and its own kind of error', async () => {
  const { ask, clock, heads, rings, open: count, page } = await open(() => null);
  const end = ask();
  await clock.pass(2 * MINUTE - 1);
  expect(end).toEqual({});
  await clock.pass(1);
  expect(end.error).toMatchObject({ says: 'undoSlow' });
  await clock.pass(MINUTE);
  expect([heads.length, rings.length, count.most]).toEqual([60, 12, 1]);
  // A new tap goes on with the same question.
  ask();
  await clock.settle();
  expect(heads).toHaveLength(61);
  page.line.close();
});

it('asks two seconds after each answer, so a slow shop never has two questions', async () => {
  let give = (_: null) => {};
  const { ask, clock, heads, open: count, page } = await open(() => new Promise<null>((done) => { give = done; }));
  const end = ask();
  await clock.pass(30000);
  expect(heads).toHaveLength(1);
  give(null);
  await clock.pass(1999);
  expect(heads).toHaveLength(1);
  await clock.pass(1);
  expect([heads.length, count.most]).toEqual([2, 1]);
  // One that never answers does not hold the person longer.
  await clock.pass(2 * MINUTE);
  expect(end.error).toMatchObject({ says: 'undoSlow' });
  page.line.close();
});

it('a ring that fails, and one that says wait, never end the waiting', async () => {
  const { ask, clock, gate, rings, heads, page } = await open(...Array<() => null>(16).fill(() => null), previewAt);
  const says = [() => Promise.reject(new TypeError('Failed to fetch')), async () => new Response(null, { status: 500 }), async () => Response.json({ state: 'wait' }), async () => Response.json({ state: 'on' })];
  gate.wake = () => says[Math.min(rings.length, says.length) - 1]!();
  const end = ask();
  await clock.pass(32000);
  expect(end.preview).toBeTruthy();
  expect([rings.length, heads.length]).toEqual([4, 17]);
  page.line.close();
});

it('a book that moved in between is asked about with the head that the page knows by then', async () => {
  const { ask, clock, heads, page } = await open(() => null, () => no('book_moved'), previewAt);
  const end = ask();
  await clock.pass(2000);
  await page.hear(table([savedJob(mine(), 7)], 9, 9));
  await clock.pass(2000);
  expect(end.preview).toMatchObject({ expectedHead: 9 });
  expect(heads).toEqual([7, 7, 9]);
  page.line.close();
});

it('a preview of the book before is not shown over the new one', async () => {
  let give = () => {};
  const { ask, clock, heads, page } = await open((head) => new Promise((done) => { give = () => done(previewAt(head)); }), previewAt);
  const end = ask();
  await clock.settle();
  await page.hear(table([savedJob(mine(), 7)], 9, 9));
  give();
  await clock.pass(2000);
  expect(end.preview).toMatchObject({ expectedHead: 9 });
  expect(heads).toEqual([7, 9]);
  page.line.close();
});

it('a lost answer and a broken server count as "not yet"', async () => {
  const { ask, clock, page } = await open(() => null, () => Object.assign(Error('no'), { status: 0 }), () => no('', 503), previewAt);
  const end = ask();
  await clock.pass(6000);
  expect(end.preview).toBeTruthy();
  page.line.close();
});

it.each(['only_an_add', 'not_saved', 'changed_later', 'cannot_rebuild'])('the refusal %s ends it at once and says so', async (word) => {
  const { ask, clock, heads, page } = await open(() => null, () => no(word));
  const end = ask();
  await clock.pass(2000);
  expect(end.error).toMatchObject({ says: 'undoCannot' });
  await clock.pass(MINUTE);
  expect(heads).toHaveLength(2);
  page.line.close();
});

it('a word that nobody knows is a plain error, as before', async () => {
  const { ask, clock, heads, page } = await open(() => no('something_new'));
  const end = ask();
  await clock.pass(MINUTE);
  expect(end.error).toMatchObject({ status: 409, details: 'something_new' });
  expect(end.error).not.toHaveProperty('says');
  expect(heads).toHaveLength(1);
  page.line.close();
});

it('Keep it ends it at once, and an answer that comes later changes nothing', async () => {
  let give = () => {};
  const { ask, clock, heads, rings, page } = await open(() => null, (head) => new Promise((done) => { give = () => done(previewAt(head)); }));
  const person = new AbortController();
  const end = ask(person.signal);
  await clock.pass(2000);
  person.abort();
  await clock.settle();
  expect(end.error).toMatchObject({ name: 'AbortError' });
  const before = page.now.get();
  give();
  await clock.pass(3 * MINUTE);
  expect(end.preview).toBeUndefined();
  expect([heads.length, rings.length]).toEqual([2, 1]);
  expect(page.now.get().mine).toEqual(before.mine);
  page.line.close();
});

it('two taps wait for one answer, and one of them can still say no', async () => {
  const { ask, clock, heads, rings, page } = await open(() => null, () => null, previewAt);
  const person = new AbortController();
  const [first, second] = [ask(person.signal), ask()];
  await clock.pass(2000);
  expect([heads.length, rings.length]).toEqual([2, 1]);
  person.abort();
  await clock.pass(2000);
  expect(first.error).toMatchObject({ name: 'AbortError' });
  expect(second.preview).toBeTruthy();
  expect(heads).toHaveLength(3);
  page.line.close();
});

it('a page that nobody sees asks nothing, and asks at once when it is seen again', async () => {
  const { ask, clock, heads, rings, page } = await open(() => null);
  const end = ask();
  await clock.pass(3000);
  see('hidden');
  await clock.pass(5 * MINUTE);
  expect([heads.length, rings.length]).toEqual([2, 1]);
  see('visible');
  await clock.settle();
  expect([heads.length, end]).toEqual([3, {}]);
  await clock.pass(0);
  expect(rings).toHaveLength(2);
  // Two minutes of looking at it, and three seconds of them were before.
  await clock.pass(2 * MINUTE - 3001);
  expect(end).toEqual({});
  await clock.pass(1);
  expect(end.error).toMatchObject({ says: 'undoSlow' });
  page.line.close();
});

it('nobody who comes back after the preview has run out starts a new one', async () => {
  const { ask, clock, heads, page } = await open(() => null);
  const end = ask();
  await clock.pass(1000);
  see('hidden');
  await clock.pass(11 * MINUTE);
  see('visible');
  await clock.pass(0);
  expect(end.error).toMatchObject({ says: 'undoSlow' });
  expect(heads).toHaveLength(1);
  page.line.close();
});

it.each<[string, (o: Awaited<ReturnType<typeof open>>) => unknown]>([
  ['the shop says that it has ended', ({ others }) => { others.preview_undo = async () => { throw no('shop_ended', 410); }; }],
  ['the page goes away', ({ page }) => page.line.close()],
])('it ends when %s, and a late answer changes nothing', async (_, happens) => {
  const all = await open(() => null);
  const { ask, clock, page, rings } = all;
  const end = ask();
  await clock.settle();
  happens(all);
  await clock.pass(2000);
  expect(end.error).toBeTruthy();
  expect(end.error).not.toHaveProperty('says');
  const count = all.calls.filter(([name]) => name === 'preview_undo').length;
  const rung = rings.length;
  await clock.pass(MINUTE);
  expect(all.calls.filter(([name]) => name === 'preview_undo')).toHaveLength(count);
  expect(rings).toHaveLength(rung);
  if (_ === 'the shop says that it has ended') expect(page.now.get().link).toBe('ended');
  page.line.close();
});

it('when this person may see less than before the waiting goes on, and a preview that was asked for before is not shown', async () => {
  let give = () => {};
  const { ask, clock, heads, page } = await open((head) => new Promise((done) => { give = () => done(previewAt(head)); }), () => null);
  const end = ask();
  await clock.settle();
  await page.hear({ ...table([savedJob(mine(), 7)], 7, 9), rightsVersion: 2 } as never);
  give();
  await clock.pass(2000);
  expect([heads.length, end]).toEqual([2, {}]);
  page.line.close();
});

it('a page that is hidden before the first answer rings nobody, and goes on when somebody looks again', async () => {
  let answer: (v: null) => void = () => undefined;
  const { ask, clock, rings, heads, page } = await open(() => new Promise((done) => { answer = done; }), () => null, previewAt);
  const end = ask();
  await clock.settle();
  see('hidden');
  answer(null);
  await clock.pass(MINUTE);
  expect([heads.length, rings]).toEqual([1, []]);
  see('visible');
  await clock.settle();
  expect(rings).toEqual([undefined]);
  await clock.pass(2000);
  expect(end.preview).toBeTruthy();
  page.line.close();
});
