// @vitest-environment node
import { expect, it } from 'vitest';
import { SERIES } from '../../../src/extras/versus/cards';
import { sideOf, type Measured, type Run, type Side } from '../../../src/extras/versus/run';
import { nextTurn, open, openRuns } from '../../../src/extras/versus/runs';

function box() {
  const all = new Map<string, string>();
  return { all, getItem: (n: string) => all.get(n) ?? null, setItem: (n: string, v: string) => void all.set(n, v), removeItem: (n: string) => void all.delete(n) };
}
const run = (n: number, more: Partial<Run> = {}): Run => ({ id: `run-${n}`, day: '2027-01-03', ...SERIES[n]!, touch: false, knew: true, left: [], ...more });
const done = {} as Side;

it('the next card is the first one of the list that nobody has begun, so none comes twice and none is left out', () => {
  expect(nextTurn([])).toEqual(SERIES[0]);
  expect(nextTurn([run(0, { left: ['form'] })])).toEqual(SERIES[1]);
  // Two runs of the first card, as two tabs once made them.
  expect(nextTurn([run(0), run(0, { id: 'other' })])).toEqual(SERIES[1]);
  expect(nextTurn([run(0), run(2)])).toEqual(SERIES[1]);
  expect(nextTurn(SERIES.map((_, n) => run(n)))).toBeUndefined();
});
it('a side that was begun is not open any more, with a result or without one', () => {
  const [first, second] = SERIES[0]!.first === 'hand' ? ['hand', 'form'] as const : ['form', 'hand'] as const;
  expect(open(run(0))).toBe(first);
  expect(open(run(0, { left: [first] }))).toBe(second);
  expect(open(run(0, { [first]: done }))).toBe(second);
  expect(open(run(0, { [first]: done, left: [second] }))).toBeUndefined();
});
it('a side that is over is kept with its files until the judge is done', () => {
  const store = box();
  const end = { counted: { seconds: 3, keys: 2, taps: 0, help: 0, stopped: true, helped: false, away: false }, typed: new Date(2027, 0, 3, 9), ended: new Date(2027, 0, 3, 10), files: [['A.DBF', Uint8Array.of(0, 127, 255)]] as [string, Uint8Array][] };
  openRuns(store).hold({ id: 'run-0', way: 'hand', end });
  const later = openRuns(store);
  expect(later.held()).toEqual({ id: 'run-0', way: 'hand', end });
  later.letGo();
  expect(later.held()).toBeUndefined();
  later.hold({ id: 'run-0', way: 'form', end: { ...end, files: undefined } });
  expect(later.held()!.end.files).toBeUndefined();
});
it('a run is written over by its later self, and what cannot be read is put aside', () => {
  const store = box();
  const runs = openRuns(store);
  runs.put(run(0, { left: ['hand'] })); runs.put(run(0, { hand: done }));
  expect(openRuns(store).all()).toEqual([run(0, { hand: done })]);
  store.setItem('1994:by-hand', '{broken');
  expect(openRuns(store).all()).toEqual([]);
  expect([...store.all.values()]).toContain('{broken');
});
it('only an entry that is in the file has a time until it was there', () => {
  const counted: Measured = { seconds: 3, until: 5, keys: 2, taps: 0, help: 0, stopped: false, helped: false, away: false };
  const there = { right: true, there: true, check: 'accepted', differs: [] };
  expect(sideOf(counted, there).until).toBe(5);
  expect(sideOf(counted, { ...there, right: false, there: false, check: 'refused: 0 new customers, not 1' })).not.toHaveProperty('until');
  expect(sideOf({ ...counted, stopped: true }, there)).not.toHaveProperty('until');
});
