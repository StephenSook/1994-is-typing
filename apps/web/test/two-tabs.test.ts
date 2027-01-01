// Two tabs of one browser share its store and nothing else, and a tab can be stopped between any two of its writes.
import { expect, it } from 'vitest';
import { openSession, type Mine, type Store } from '../src/session';
import { storeOn } from './map-store';

const entry = (id: string, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: id }, send: { name: id }, ...more });
const shop = (shopId: string) => ({ shopId, guestCredential: 'x', endsAt: '2099-01-01T00:00:00Z' });
const ids = (all: readonly Mine[]) => all.map((e) => e.id);

/** Two sessions on one store. What the test puts into `between` is done by the second tab after the first one has read, and before its next write arrives. */
function twoTabs(all = new Map<string, string>()) {
  const gap: { between?: () => void } = {};
  const reach = () => { const run = gap.between; gap.between = undefined; run?.(); };
  const slow: Partial<Store> = { setItem: (n, v) => { reach(); all.set(n, v); }, removeItem: (n) => { reach(); all.delete(n); } };
  return { all, gap, a: openSession(() => storeOn(all, slow)), b: openSession(() => storeOn(all)) };
}

it.each<[string, 'mine' | 'waiting', (s: ReturnType<typeof openSession>, e: Mine) => unknown]>([
  ['remembers', 'mine', (s, e) => s.remember(e)],
  ['lets wait', 'waiting', (s, e) => s.wait(e)],
])('what one tab %s while the other one does the same is not lost', (_, list, keep) => {
  const { gap, a, b } = twoTabs();
  keep(a, entry('before'));
  gap.between = () => keep(b, entry('from b'));
  expect(keep(a, entry('from a'))).toBe(true);
  for (const tab of [a, b]) expect(ids(tab[list]()).sort()).toEqual(['before', 'from a', 'from b']);
});

it.each<[string, (s: ReturnType<typeof openSession>) => unknown]>([
  ['marks an entry', (s) => s.mark('old', { tried: true })],
  ['takes one out of the line', (s) => s.sent('old')],
  ['throws one away', (s) => s.drop('old')],
  ['leaves the shops before', (s) => s.leaveOldShops('now')],
  ['joins a shop', (s) => s.join(shop('theirs'))],
])('an entry that is written while another tab %s stays', (_, does) => {
  const { gap, a, b } = twoTabs();
  for (const e of [entry('gone', { shopId: 'then', taken: true }), entry('old')]) { a.remember(e); a.wait(e); }
  let done = false;
  gap.between = () => { b.remember(entry('new')); b.wait(entry('new')); done = true; };
  does(a);
  expect(done).toBe(true);
  expect([ids(b.mine()).includes('new'), ids(b.waiting()).includes('new')]).toEqual([true, true]);
});

it('two tabs that each open the line to another shop both write it down', () => {
  const { gap, a, b } = twoTabs();
  gap.between = () => b.keepOutbox('b');
  a.keepOutbox('a');
  expect(a.outboxes().sort()).toEqual(['a', 'b']);
});

it('two tabs that are the first ones in the same moment are one phone', () => {
  const all = new Map<string, string>();
  let b!: ReturnType<typeof openSession>;
  let once = true;
  const a = openSession(() => storeOn(all, { setItem(n, v) { if (n === '1994:device' && once) { once = false; b = openSession(() => storeOn(all)); } all.set(n, v); } }));
  expect(b.deviceId).toBe(a.deviceId);
  expect(openSession(() => storeOn(all)).deviceId).toBe(a.deviceId);
});

/** A browser as an earlier version of the page left it. The newest is first in one list, and last in the other. */
const before = () => new Map<string, string>([
  ['1994:device', '"phone"'], ['1994:shop', JSON.stringify(shop('now'))], ['1994:outboxes', '["then","now"]'],
  ['1994:mine', JSON.stringify([entry('3', { shopId: 'now', tried: true }), entry('2', { shopId: 'then' }), entry('1', { shopId: 'now', taken: true })])],
  ['1994:waiting', JSON.stringify([entry('2', { shopId: 'then' }), entry('0')])],
]);
const all4 = (s: ReturnType<typeof openSession>) => [s.mine(), s.waiting(), s.outboxes(), s.unsent()];

it('the entries that an earlier version kept are all there, in their order, and nothing is taken out of the old form', () => {
  const all = before();
  const [mine, waiting] = ['mine', 'waiting'].map((list) => JSON.parse(all.get(`1994:${list}`)!) as Mine[]);
  const s = openSession(() => storeOn(all));
  expect([s.deviceId, s.shop()?.shopId]).toEqual(['phone', 'now']);
  expect(all4(s)).toEqual([mine, waiting, ['then', 'now'], { never: 2, unknown: 1, refused: 0 }]);
  // Another tab may write in them at this very moment.
  expect(all).toEqual(before());
  // What is written from now on comes before them, and what goes stays away.
  s.remember(entry('4'));
  s.drop('2');
  const again = openSession(() => storeOn(all));
  expect([ids(again.mine()), ids(again.waiting())]).toEqual([['4', '3', '1'], ['0']]);
});

it('a page that is closed at any moment of that change loses nothing', () => {
  const whole = all4(openSession(() => storeOn(before())));
  let stopped = 0;
  for (let stop = 1; stop < 40; stop++) {
    const all = before();
    let n = 0;
    const alive = () => { if (++n >= stop) throw Error('This page is gone'); };
    try {
      const s = openSession(() => storeOn(all, { setItem: (k, v) => { alive(); all.set(k, v); }, removeItem: (k) => { alive(); all.delete(k); } }));
      // Each one gets its own place when something becomes known of it.
      for (const id of ['0', '1', '2', '3']) { s.mark(id, {}); if (n >= stop) break; }
    } catch { /* It was closed. */ }
    if (n >= stop) stopped++;
    expect(all4(openSession(() => storeOn(all))), `closed at write ${stop}`).toEqual(whole);
  }
  expect(stopped).toBeGreaterThan(6);
});

it.each([['nothing more fits', 0], ['only a little more fits', 2]])('a full browser still shows the entries of the earlier version, and lets go of the one that is thrown away: %s', (_, room) => {
  const all = before();
  const whole = all4(openSession(() => storeOn(before())));
  let left = room;
  let full = true;
  const store = storeOn(all, { setItem(n, v) {
    if (full && n !== '1994:try' && v.length > (all.get(n)?.length ?? 0) && left-- <= 0) throw new DOMException('no room', 'QuotaExceededError');
    all.set(n, v);
  } });
  const s = openSession(() => store);
  expect(all4(s)).toEqual(whole);
  expect(s.drop('2')).toBe(true);
  expect([ids(s.mine()), ids(s.waiting())]).toEqual([['3', '1'], ['0']]);
  expect([...all.values()].join()).not.toContain('"name":"2"');
  // There is room again.
  full = false;
  expect([ids(openSession(() => store).mine()), all.has('1994:mine')]).toEqual([['3', '1'], true]);
});

it('a tab with the earlier version, open since before, can still write its list, and nothing of it is lost', () => {
  const { all, a } = twoTabs(before());
  all.set('1994:mine', JSON.stringify([entry('late'), ...JSON.parse(all.get('1994:mine')!) as Mine[]]));
  expect(ids(a.mine()).sort()).toEqual(['1', '2', '3', 'late']);
  expect(a.mark('late', { tried: true })).toBe(true);
  expect(ids(openSession(() => storeOn(all)).mine()).sort()).toEqual(['1', '2', '3', 'late']);
  expect(a.mine().find((e) => e.id === 'late')?.tried).toBe(true);
});

it('the practice copy and the shop keep two lists', () => {
  const { a } = twoTabs();
  a.remember(entry('shop'));
  a.practice().remember(entry('practice'));
  expect([ids(a.mine()), ids(a.practice().mine())]).toEqual([['shop'], ['practice']]);
});
