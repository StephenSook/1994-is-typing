import type { JobInSnapshot, JobState } from '@1994/contract';
import { expect, it } from 'vitest';
import { atRest, openNow, type Now } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { asText } from '../../src/extras/covered';
import { film } from '../../src/extras/film';
import { indexAt, lengthOf, pictureAt, stopsOf, type Tape } from '../../src/extras/tape';
import { initial, type Page } from '../../src/phone/page';
import type { Mine } from '../../src/session';
import { box, inBox, screen, type Seen } from './old-screen';

const SHOP = 'shop-one';
const entry = (id: string, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: 'Ann' }, send: { name: 'ANN' }, ...more });
const job = (id: string, state: JobState, stateVersion: number): JobInSnapshot => ({ id, kind: 'add', state, stateVersion, ...(state === 'waiting' && { queuePosition: 0 }) });
const form = (boxes: Record<string, string> = {}) => screen('form-open', boxes);

function shop(more: Partial<Now> = {}, mine = [entry('a')], budget?: number) {
  const store = openNow({ ...atRest(true, mine, 0), link: 'open', shopId: SHOP, ...more });
  let time = 1000;
  // The clock on the wall is set back by an hour in the middle of everything. Only the other one counts time.
  const stop = film(store, customer, { runs: () => time, wall: () => 50_000_000 - (time > 1350 ? 3_600_000 : 0) + time }, budget);
  let page: Page = { ...initial(SHOP), needSnapshot: false, screen: screen('main-menu') };
  const tell = (change: Partial<Page>, after = 100) => { time += after; page = { ...page, ...change }; store.set({ page }); };
  const state = (id: string, to: JobState, version: number, change: Partial<Page> = {}) => tell({ jobs: new Map(page.jobs).set(id, job(id, to, version)), ...change });
  const see = (picture: Seen, more: Partial<Page> = {}) => tell({ screen: picture, ...more });
  const typing = (id: string, key: string) => ({ boxes: new Map([[id, new Map([[key, 'started' as const]])]]) });
  /** One whole entry, as the machine tells it. */
  const typed = (id = 'a', name = 'ANN') => {
    state(id, 'waiting', 1);
    state(id, 'typing', 2);
    see(form());
    see(form({ name: name[0]! }), typing(id, 'name'));
    see(form({ name }));
    state(id, 'checking', 3);
    state(id, 'saved', 4, { screen: screen('main-menu') });
  };
  return { store, stop, tell, state, see, typing, typed, tapeOf: (id: string) => store.get().tapeOf?.(id) };
}
const pictures = (tape: Tape) => tape.shots.map((_, i) => pictureAt(tape, i));
const names = (tape: Tape | undefined) => tape && pictures(tape).map((p) => inBox(p, 'name'));

it('replay_holds_only_what_the_page_received', () => {
  const { typed, stop, tapeOf } = shop();
  typed();
  const tape = tapeOf('a')!;
  expect(names(tape)).toEqual(['', 'A', 'ANN', 'ANN']);
  expect(tape.shots.map((s) => [s.at, s.box, s.state])).toEqual([[0, undefined, 'typing'], [100, 'name', 'typing'], [200, 'name', 'typing'], [300, undefined, 'checking']]);
  expect([tape.whole, tape.typed, lengthOf(tape), stopsOf(tape)]).toEqual([true, 300, 300, [200, 300]]);
  expect([0, 199, 5000].map((ms) => inBox(pictureAt(tape, indexAt(tape, ms)), 'name'))).toEqual(['', 'A', 'ANN']);
  stop();
});

it('there is no replay before the entry is over, and none of an entry of somebody else or of the example', () => {
  const { state, see, stop, typed, tapeOf } = shop({}, [entry('a'), entry('b', { sample: true })]);
  state('a', 'waiting', 1);
  state('a', 'typing', 2);
  see(form());
  see(form({ name: 'A' }));
  state('a', 'checking', 3);
  expect(tapeOf('a')).toBeUndefined();
  state('a', 'saved', 4);
  expect(tapeOf('a')).toBeDefined();
  typed('b');
  typed('stranger');
  expect([tapeOf('b'), tapeOf('stranger')]).toEqual([undefined, undefined]);
  stop();
});

it('what this person may not see is covered before it is kept, over its whole width and without the cursor', () => {
  const { state, see, typing, stop, tapeOf } = shop();
  const secret = { code: '  924', group: 'N' };
  state('a', 'typing', 2);
  see(form(secret));
  see({ ...form({ ...secret, name: 'ANN' }), cursor: [box('code')[0], box('code')[1] + 3] }, typing('a', 'name'));
  const before = tapeOf('a');
  // Only the hidden box changes now. Even that something happened there is not told by the picture.
  see({ ...form({ code: '  925', group: 'S', name: 'ANN' }), cursor: [box('code')[0], box('code')[1] + 4] });
  state('a', 'checking', 3);
  state('a', 'saved', 4);
  const tape = tapeOf('a')!;
  expect(before).toBeUndefined();
  expect(tape.shots).toHaveLength(3);
  for (const picture of pictures(tape)) {
    expect([inBox(picture, 'code'), inBox(picture, 'group')]).toEqual(['*****', '*']);
    expect(asText(picture)).not.toMatch(/92\d/);
  }
  expect(pictures(tape)[1]!.cursor).toEqual([box('code')[0], box('code')[1]]);
  const everything = JSON.stringify([tape.first, tape.shots], (_, v: unknown) => (v instanceof Uint8Array ? String.fromCharCode(...v) : v));
  expect(everything).not.toMatch(/92[45]/);
  stop();
});

it('a picture that cannot be covered for sure is not kept, and the replay says that a part is missing', () => {
  const { state, see, stop, tapeOf } = shop();
  state('a', 'typing', 2);
  see(form());
  // The form is half painted: the number stands there, and its label does not.
  const torn = form({ code: '  924', name: 'AN' });
  torn.cells.fill(32, box('code')[0] * 80, box('code')[0] * 80 + box('code')[1]);
  see(torn);
  see(form({ name: 'ANN' }));
  state('a', 'checking', 3);
  state('a', 'saved', 4);
  const tape = tapeOf('a')!;
  expect(names(tape)).toEqual(['', 'ANN', 'ANN']);
  expect([tape.whole, tape.typed]).toEqual([false, undefined]);
  stop();
});

it('after the typing the program goes on to other screens, and the replay ends there without a hole', () => {
  const { state, see, stop, tapeOf } = shop();
  state('a', 'typing', 2);
  see(form());
  see(form({ name: 'ANN' }));
  state('a', 'checking', 3);
  see(screen('main-menu'));
  see(form({ name: 'SOMEBODY ELSE' }));
  state('a', 'saved', 4);
  const tape = tapeOf('a')!;
  expect(names(tape)).toEqual(['', 'ANN', 'ANN']);
  expect([tape.whole, tape.typed]).toEqual([true, 200]);
  stop();
});

it('a replay never begins with the record of the customer before', () => {
  const two = shop({}, [entry('b'), entry('a')]);
  const old = form({ name: 'BEA', code: '  923' });
  two.see(old);
  two.state('b', 'typing', 2);
  // The program still has the record before open, and paints it once more while it goes back to its menu.
  two.see({ ...old });
  two.see(form({ name: 'BEA', address: 'HER STREET' }));
  two.see(screen('main-menu'));
  two.see(form());
  two.see(form({ name: 'ANN' }));
  two.state('b', 'checking', 3);
  two.state('b', 'saved', 4);
  const tape = two.tapeOf('b')!;
  expect(names(tape)).toEqual(['', 'ANN', 'ANN']);
  expect(tape.whole).toBe(true);
  two.stop();

  // An empty form that stood there before this entry began is not of this entry either.
  const same = shop();
  const empty = form();
  same.see(empty);
  same.state('a', 'typing', 2);
  same.see(form({ name: 'ANN' }));
  same.state('a', 'saved', 3);
  expect(same.tapeOf('a')).toBeUndefined();
  same.stop();
});

it('replay_goes_with_the_guest_shop and with the right to see the old screen', () => {
  type Shop = ReturnType<typeof shop>;
  const ends: ((s: Shop) => void)[] = [(s) => s.store.set({ link: 'ended' }), (s) => s.store.set({ shopId: 'shop-two' }), (s) => s.store.set({ sees: false }), (s) => s.stop()];
  for (const end of ends) {
    const one = shop();
    one.typed();
    expect(one.tapeOf('a')).toBeDefined();
    end(one);
    expect(one.tapeOf('a')).toBeUndefined();
    // It is thrown away, and not only hidden.
    one.store.set({ link: 'open', shopId: SHOP, sees: true });
    expect(one.tapeOf('a')).toBeUndefined();
    one.stop();
  }
});

it('a page that may not see the old screen keeps nothing of it', () => {
  const { typed, stop, tapeOf } = shop({ sees: false });
  typed();
  expect(tapeOf('a')).toBeUndefined();
  stop();
});

it('a try that did not work is never shown as the one that did', () => {
  // The entry waits again, and this page misses the whole next try.
  const back = shop();
  back.state('a', 'typing', 2);
  back.see(form());
  back.see(form({ name: 'AN' }));
  back.state('a', 'waiting', 3);
  back.state('a', 'saved', 6);
  expect(back.tapeOf('a')).toBeUndefined();
  back.stop();

  // It did not even hear that it waited. The number of the state has gone up by more than one try can.
  const unheard = shop();
  unheard.state('a', 'typing', 2);
  unheard.see(form());
  unheard.see(form({ name: 'AN' }));
  unheard.state('a', 'saved', 7);
  expect(unheard.tapeOf('a')).toBeUndefined();
  unheard.stop();

  // Seen again from its first letter: only the new try is there.
  const again = shop();
  again.state('a', 'typing', 2);
  again.see(form());
  again.see(form({ name: 'OLD' }));
  again.state('a', 'waiting', 3);
  again.state('a', 'typing', 4);
  again.see(form());
  again.see(form({ name: 'NEW' }));
  again.state('a', 'checking', 5);
  again.state('a', 'saved', 6);
  expect(names(again.tapeOf('a'))).toEqual(['', 'NEW', 'NEW']);
  again.stop();

  // What failed can be typed again. What was saved and then taken back keeps its replay.
  const failed = shop();
  failed.state('a', 'typing', 2);
  failed.see(form());
  failed.see(form({ name: 'AN' }));
  failed.state('a', 'refused', 3);
  expect(failed.tapeOf('a')).toBeDefined();
  failed.state('a', 'saved', 7);
  expect(failed.tapeOf('a')).toBeUndefined();
  failed.stop();
  const undone = shop();
  undone.typed();
  undone.state('a', 'undone', 5);
  expect(undone.tapeOf('a')).toBeDefined();
  undone.stop();
});

it('a part that this page missed is told, and then no time is given for the typing', () => {
  for (const hole of ['needFullScreen', 'needSnapshot'] as const) {
    const one = shop();
    one.state('a', 'typing', 2);
    one.see(form());
    one.tell({ [hole]: true });
    one.tell({ [hole]: false, screen: form({ name: 'ANN' }) }, 60_000);
    one.state('a', 'checking', 3);
    one.state('a', 'saved', 4);
    expect(one.tapeOf('a')).toMatchObject({ whole: false, typed: undefined });
    one.stop();
  }
  // The step to checking was missed, so nobody knows when the typing ended. The pictures are all there.
  const jump = shop();
  jump.state('a', 'typing', 2);
  jump.see(form());
  jump.see(form({ name: 'ANN' }));
  jump.state('a', 'saved', 4);
  expect(jump.tapeOf('a')!.typed).toBeUndefined();
  jump.stop();
  // This page came when the old program was in the middle of it, or only for the check at the end.
  for (const first of ['typing', 'checking'] as const) {
    const late = shop();
    late.state('a', first, first === 'typing' ? 2 : 3);
    late.see(form({ name: 'AN' }));
    late.see(form({ name: 'ANN' }));
    late.state('a', 'saved', 4);
    expect(late.tapeOf('a')).toBeUndefined();
    late.stop();
  }
});

it('all recordings together stay under one limit, and the oldest goes first', () => {
  const all = ['a', 'b', 'c'].map((id) => entry(id));
  const roomy = shop({}, all);
  for (const { id } of all) roomy.typed(id);
  expect(all.map(({ id }) => !!roomy.tapeOf(id))).toEqual([true, true, true]);
  roomy.stop();

  // Room for two of them.
  const tight = shop({}, all, 14_000);
  for (const { id } of all) tight.typed(id);
  expect(all.map(({ id }) => !!tight.tapeOf(id))).toEqual([false, true, true]);
  expect(names(tight.tapeOf('c'))).toEqual(['', 'A', 'ANN', 'ANN']);
  tight.stop();

  // One that is too long by itself keeps its beginning and says so.
  const long = shop({}, [entry('a')], 8_000);
  long.state('a', 'typing', 2);
  long.see(form());
  for (let i = 1; i <= 40; i++) long.see(form({ name: 'N'.repeat(i % 30) }));
  long.state('a', 'checking', 3);
  long.state('a', 'saved', 4);
  const tape = long.tapeOf('a')!;
  expect(tape.shots.length).toBeGreaterThan(2);
  expect(tape.shots.length).toBeLessThan(12);
  expect([tape.whole, tape.typed]).toEqual([false, undefined]);
  long.stop();
});
