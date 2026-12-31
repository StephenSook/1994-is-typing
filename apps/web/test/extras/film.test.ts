import type { JobInSnapshot, JobState } from '@1994/contract';
import { expect, it } from 'vitest';
import { atRest, openNow, type Now } from '../../src/app/now';
import { film } from '../../src/extras/film';
import { lengthOf, shotAt, stopsOf } from '../../src/extras/tape';
import { initial, type Page } from '../../src/phone/page';
import type { Mine } from '../../src/session';

const SHOP = 'shop-one';
const entry = (id: string, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: 'Ann' }, send: { name: 'ANN' }, ...more });
const screen = (letter: number, frame = letter) => ({ rows: 25 as const, cols: 80 as const, frame, cells: new Uint8Array(2000).fill(letter), colours: new Uint8Array(2000), cursor: [0, 0] as [number, number], table: 'cp860' });
const job = (id: string, state: JobState, stateVersion: number): JobInSnapshot => ({ id, kind: 'add', state, stateVersion, ...(state === 'waiting' && { queuePosition: 0 }) });

function shop(more: Partial<Now> = {}, mine = [entry('a')]) {
  const store = openNow({ ...atRest(true, mine, 0), link: 'open', shopId: SHOP, ...more });
  let time = 1000;
  const stop = film(store, () => time);
  let page: Page = { ...initial(SHOP), needSnapshot: false, screen: screen(1) };
  const tell = (change: Partial<Page>, after = 100) => { time += after; page = { ...page, ...change }; store.set({ page }); };
  const state = (id: string, to: JobState, version: number, change: Partial<Page> = {}) => tell({ jobs: new Map(page.jobs).set(id, job(id, to, version)), ...change });
  const typed = (id = 'a') => {
    state(id, 'waiting', 1);
    state(id, 'typing', 2, { screen: screen(2) });
    tell({ boxes: new Map([[id, new Map([['name', 'started' as const]])]]), screen: screen(3) });
    tell({ screen: screen(4) });
    state(id, 'checking', 3);
    state(id, 'saved', 4, { screen: screen(9) });
  };
  return { store, stop, tell, state, typed, tapeOf: (id: string) => store.get().tapeOf?.(id) };
}

it('replay_holds_only_what_the_page_received', () => {
  const { typed, stop, tapeOf } = shop();
  typed();
  const tape = tapeOf('a')!;
  expect(tape.shots.map((s) => [s.at - tape.began, s.screen.cells[0], s.box, s.state])).toEqual([[0, 2, undefined, 'typing'], [100, 3, 'name', 'typing'], [200, 4, 'name', 'typing'], [300, 4, undefined, 'checking']]);
  expect([tape.whole, lengthOf(tape), stopsOf(tape)]).toEqual([true, 300, [200, 300]]);
  expect([shotAt(tape, 0), shotAt(tape, 199), shotAt(tape, 5000)].map((s) => s.screen.cells[0])).toEqual([2, 3, 4]);
  stop();
});

it('there is no replay before the entry is over, and none of an entry of somebody else or of the example', () => {
  const { state, stop, typed, tapeOf } = shop({}, [entry('a'), entry('b', { sample: true })]);
  state('a', 'waiting', 1);
  state('a', 'typing', 2, { screen: screen(2) });
  state('a', 'checking', 3, { screen: screen(3) });
  expect(tapeOf('a')).toBeUndefined();
  state('a', 'saved', 4);
  expect(tapeOf('a')).toBeDefined();
  typed('b');
  typed('stranger');
  expect([tapeOf('b'), tapeOf('stranger')]).toEqual([undefined, undefined]);
  stop();
});

it('replay_goes_with_the_guest_shop', () => {
  for (const end of [(s: ReturnType<typeof shop>) => s.store.set({ link: 'ended' }), (s: ReturnType<typeof shop>) => s.store.set({ shopId: 'shop-two' }), (s: ReturnType<typeof shop>) => s.stop()]) {
    const one = shop();
    one.typed();
    expect(one.tapeOf('a')).toBeDefined();
    end(one);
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

it('a part that this page missed is told, and a new try begins a new tape', () => {
  const one = shop();
  one.state('a', 'waiting', 1);
  one.state('a', 'typing', 2, { screen: screen(2) });
  one.tell({ needFullScreen: true });
  one.tell({ needFullScreen: false, screen: screen(5) });
  one.state('a', 'saved', 3);
  expect(one.tapeOf('a')).toMatchObject({ whole: false });
  // The power was cut, and the entry is typed from its first letter.
  one.state('a', 'typing', 5, { screen: screen(6) });
  expect(one.tapeOf('a')).toBeUndefined();
  one.tell({ screen: screen(7) });
  one.state('a', 'saved', 6);
  expect(one.tapeOf('a')!.whole).toBe(true);
  expect(one.tapeOf('a')!.shots.map((s) => s.screen.cells[0])).toEqual([6, 7]);
  one.stop();

  // This page came when the old program was in the middle of it.
  const late = shop({ page: null });
  late.state('a', 'typing', 2, { screen: screen(2) });
  late.tell({ screen: screen(3) });
  late.state('a', 'saved', 3);
  expect(late.tapeOf('a')!.whole).toBe(false);
  late.stop();
});
