// When the shop is asked about an entry, and how often: docs/plan/CONTRACT.md, rules 9, 10 and 13. The clock goes only when a test says so.
import type { JobInSnapshot } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { asker, type Said } from '../../src/app/asker';
import { LetGo } from '../../src/app/now';
import { initial, type Page } from '../../src/phone/page';
import { timers } from './real-line';

const job = (id: string, state = 'typing') => ({ id, kind: 'add', state, stateVersion: 2 }) as JobInSnapshot;
const known = (...jobs: JobInSnapshot[]): Page => ({
  ...initial('s'), live: true, jobs: new Map(jobs.map((j) => [j.id, j])), book: new Map(jobs.map((j) => [j.id, { version: j.stateVersion, state: j.state }])), asks: new Set(jobs.map((j) => j.id)),
});
const good = (id: string): Said => ({ job: job(id) as never, good: true });

function open({ page = known(job('a')), drawn = [...page.book.keys()], ask }: { page?: Page; drawn?: string[]; ask?: (id: string) => Promise<Said> } = {}) {
  const clock = timers();
  const state = { page, drawn, awake: true, age: undefined as number | undefined, going: new Set<string>(), taken: new Set<string>() };
  /** The page takes a good answer, so the entry needs no question any more. */
  const takes = async (id: string) => { const { [id]: _, ...asks } = Object.fromEntries([...state.page.asks].map((one) => [one, one])); state.page = { ...state.page, asks: new Set(Object.values(asks)) }; return good(id); };
  const asked = vi.fn(ask ?? takes);
  const silent = vi.fn();
  const one = asker({
    steady: clock.now, later: clock.later, page: () => state.page, drawn: () => state.drawn, awake: () => state.awake, onItsWay: (id) => state.going.has(id),
    taken: (id) => state.taken.has(id), ask: asked, rightAge: () => state.age, onSilent: silent,
  });
  return { clock, state, asked, silent, one, takes };
}
const dead = async (): Promise<Said> => { throw Error('no network'); };

it('a question that got no answer is asked again after a while, each time after twice as long, and at most half a minute apart', async () => {
  const { clock, asked, one, takes } = open({ ask: dead });
  one.pump();
  await clock.settle();
  expect(asked).toHaveBeenCalledTimes(1);
  await clock.pass(500);
  expect(asked).toHaveBeenCalledTimes(2);
  await clock.pass(900);
  expect(asked).toHaveBeenCalledTimes(2);
  await clock.pass(100);
  expect(asked).toHaveBeenCalledTimes(3);
  await clock.pass(600000);
  const many = asked.mock.calls.length;
  expect(many).toBeGreaterThan(20);
  expect(many).toBeLessThanOrEqual(3 + 5 + 20);
  // Until there is one.
  asked.mockImplementation(takes);
  await clock.pass(30000);
  expect(asked).toHaveBeenCalledTimes(many + 1);
  await clock.pass(25000);
  expect(asked).toHaveBeenCalledTimes(many + 1);
});

it('a database that stays behind what the line said is asked with growing waits too, and not in a circle', async () => {
  const { clock, asked, one, silent } = open({ ask: async (id) => ({ job: job(id) as never, good: false }) });
  one.pump();
  await clock.settle();
  // The first late answer is asked again at once. After the second one it waits.
  expect(asked).toHaveBeenCalledTimes(2);
  await clock.pass(10000);
  expect(asked.mock.calls.length).toBeGreaterThan(4);
  expect(asked.mock.calls.length).toBeLessThanOrEqual(7);
  // It did answer, so nobody says that it does not.
  expect(silent).not.toHaveBeenCalled();
});

it('an answer that something else crossed is asked for again at once', async () => {
  let n = 0;
  const { clock, asked, one, takes } = open();
  asked.mockImplementation(async (id) => (n++ ? takes(id) : { job: job(id) as never, good: false }));
  await one.want('a');
  await clock.settle();
  expect(asked).toHaveBeenCalledTimes(2);
});

it('after the third question without an answer the entry says so, until one comes, and a tap does not wait', async () => {
  const { clock, one, asked, silent, takes } = open({ ask: dead });
  one.pump();
  await clock.pass(500);
  expect(silent).not.toHaveBeenCalled();
  await clock.pass(1000);
  expect(silent.mock.calls.map(([ids]) => [...ids])).toEqual([['a']]);
  asked.mockImplementation(takes);
  await one.want('a', true);
  await clock.settle();
  expect(silent.mock.calls.map(([ids]) => [...ids])).toEqual([['a'], []]);
});

it('three questions at once, one for each entry, and only for what somebody sees', async () => {
  const all = ['a', 'b', 'c', 'd', 'e'];
  const ends = new Map<string, () => void>();
  const { clock, asked, one, state } = open({ page: known(...all.map((id) => job(id))), drawn: ['d', 'a', 'b', 'c'], ask: (id) => new Promise((done) => { ends.set(id, () => done(good(id))); }) });
  one.pump();
  one.pump();
  await clock.settle();
  expect(asked.mock.calls.map(([id]) => id)).toEqual(['d', 'a', 'b']);
  state.page = { ...state.page, asks: new Set(['a', 'b', 'c', 'e']) };
  ends.get('d')!();
  await clock.settle();
  expect(asked.mock.calls.map(([id]) => id)).toEqual(['d', 'a', 'b', 'c']);
  // What somebody waits for goes also when nobody sees it.
  state.page = { ...state.page, asks: new Set(['b', 'c', 'e']) };
  void one.want('e');
  ends.get('a')!();
  await clock.settle();
  expect(asked.mock.calls.at(-1)).toEqual(['e']);
});

it('nobody is there: nothing is asked, and no wait goes on', async () => {
  const { clock, asked, one, state } = open({ ask: dead });
  one.pump();
  await clock.pass(500);
  expect(asked).toHaveBeenCalledTimes(2);
  state.awake = false;
  one.pump();
  await clock.pass(60000);
  expect(asked).toHaveBeenCalledTimes(2);
  state.awake = true;
  one.pump();
  await clock.pass(900);
  expect(asked).toHaveBeenCalledTimes(2);
  await clock.pass(100);
  expect(asked).toHaveBeenCalledTimes(3);
});

it('an entry on its way to the shop is not asked about, and one that the shop took once is, also when no word of it is known', async () => {
  const { clock, asked, one, state } = open({ page: known(job('a')), drawn: ['a', 'never', 'taken'] });
  state.going.add('a');
  state.taken.add('taken');
  asked.mockImplementation(async (id) => { state.taken.delete(id); return { job: null, good: true }; });
  one.pump();
  await clock.settle();
  expect(asked.mock.calls[0]).toEqual(['taken']);
  expect(asked.mock.calls.flat()).not.toContain('a');
  expect(asked.mock.calls.flat()).not.toContain('never');
});

it('the right to see the values is asked about after 15 seconds, with an entry that the shop has, that is seen and need not wait', async () => {
  const page = { ...known(job('a', 'refused'), job('b', 'refused'), job('c', 'refused')), asks: new Set<string>() };
  const { clock, asked, one, state } = open({ page, drawn: ['stranger', 'b', 'c'] });
  state.age = 14000;
  one.pump();
  await clock.settle();
  expect(asked).not.toHaveBeenCalled();
  state.age = 15000;
  state.going.add('b');
  asked.mockImplementation(async (id) => { state.age = 0; return good(id); });
  one.pump();
  await clock.settle();
  expect(asked.mock.calls).toEqual([['c']]);
});

it('what waited when the page let go of the shop ends, and nothing of it is asked in the next one', async () => {
  const { clock, one, asked, state } = open({ ask: () => new Promise(() => undefined) });
  const wait = expect(one.want('a')).rejects.toThrow(LetGo);
  await clock.settle();
  one.drop();
  await wait;
  state.page = initial('next');
  one.pump();
  await clock.pass(60000);
  expect(asked).toHaveBeenCalledTimes(1);
  one.close();
  await expect(one.want('a')).rejects.toThrow(LetGo);
});
