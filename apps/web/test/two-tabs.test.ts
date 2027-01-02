// Two tabs of one browser share its store and nothing else. Only one of them works, and it can be stopped between any two of its writes.
import { expect, it } from 'vitest';
import { openSession, type Mine } from '../src/session';
import { storeOn } from './map-store';
import { notTaken } from './not-taken';

const entry = (id: string, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: id }, send: { name: id }, ...more });
const shop = (shopId: string) => ({ shopId, guestCredential: 'x', endsAt: '2099-01-01T00:00:00Z' });
const ids = (all: readonly Mine[]) => all.map((e) => e.id);

/** Two tabs on one store. Only the one that works may write. */
function twoTabs() {
  const all = new Map<string, string>();
  let works = 'a';
  const tab = (name: string) => openSession(() => storeOn(all), Date.now, undefined, '1994', { over: false, may: () => works === name });
  return { all, a: tab('a'), b: tab('b'), turn: (to: string) => { works = to; } };
}

it.each<[string, (s: ReturnType<typeof openSession>) => unknown]>([
  ['remember', (s) => s.remember(entry('new'))],
  ['let wait', (s) => s.wait(entry('new'))],
  ['mark an entry', (s) => s.mark('old', { tried: true })],
  ['know something of it', (s) => s.know('old', { tried: true })],
  ['take one out of the line', (s) => s.sent('old')],
  ['throw one away', (s) => s.drop('old')],
  ['leave the shops before', (s) => s.leaveOldShops('now', () => true)],
  ['join a shop', (s) => s.join(shop('theirs'))],
  ['keep a shop', (s) => s.keepShop(shop('theirs'))],
  ['forget the shop', (s) => s.forgetShop('now')],
  ['keep a line', (s) => s.keepOutbox('theirs')],
  ['keep a setting', (s) => s.keepSetting('sound', 'on')],
  ['empty the book', (s) => s.empty()],
])('a quiet tab cannot %s', (_, does) => {
  const { all, a, b, turn } = twoTabs();
  a.keepShop(shop('now'));
  for (const e of [entry('gone', { shopId: 'then', taken: true }), entry('old')]) { a.remember(e); a.wait(e); }
  const before = new Map(all);
  does(b);
  expect(all).toEqual(before);
  expect(b.mine()).toEqual(a.mine());
  // The same call does something in the tab that works.
  turn('b');
  does(b);
  expect(all).not.toEqual(before);
});

it('what a tab could not write down is over as soon as another one works', () => {
  let full = false;
  const all = new Map<string, string>();
  const s = openSession(() => storeOn(all, { setItem(n, v) { if (full) throw new DOMException('no room', 'QuotaExceededError'); all.set(n, v); } }));
  s.remember(entry('1'));
  full = true;
  s.know('1', { taken: true });
  expect(s.mine()[0]!.taken).toBe(true);
  s.quiet();
  expect(s.mine()[0]!.taken).toBeUndefined();
});

it('a doubt that had no room stays until the shop answers, also when another tab worked in between', () => {
  let full = false;
  const all = new Map<string, string>();
  const s = openSession(() => storeOn(all, { setItem(n, v) { if (full) throw new DOMException('no room', 'QuotaExceededError'); all.set(n, v); } }));
  s.remember(entry('1', { shopId: 'now', taken: true, heard: { version: 4, state: 'saved', on: { at: 5 } } }));
  full = true;
  s.know('1', { gone: true, tried: true, had: true, heard: undefined });
  s.quiet();
  expect(s.mine()[0]).toMatchObject({ gone: true, tried: true });
  expect(s.mine()[0]!.heard).toBeUndefined();
  s.know('1', { taken: true, gone: undefined, had: undefined });
  expect(s.mine()[0]!.gone).toBeUndefined();
});

it('a page that is closed in the middle of a second invitation gives an entry without a shop to neither', () => {
  const all = new Map<string, string>();
  let writes = Infinity;
  const open = () => openSession(() => storeOn(all, { setItem(n, v) { if (writes-- > 0) all.set(n, v); } }));
  const first = open();
  first.join(shop('theirs'));
  first.remember(entry('1'));
  first.wait(entry('1'));
  writes = 1;
  first.join(shop('others'));
  writes = Infinity;
  const next = open();
  expect(next.joined()).toBe('theirs');
  for (const e of [...next.waiting(), ...next.mine()]) expect(['theirs', 'others'], 'nobody wrote it for them').not.toContain(e.shopId);
});

it('two tabs that are the first ones in the same moment are one phone', () => {
  const all = new Map<string, string>();
  let b!: ReturnType<typeof openSession>;
  let once = true;
  const a = openSession(() => storeOn(all, { setItem(n, v) { if (n === '1994:device' && once) { once = false; b = openSession(() => storeOn(all)); } all.set(n, v); } }));
  const id = a.deviceId;
  expect(b.deviceId).toBe(id);
  expect(openSession(() => storeOn(all)).deviceId).toBe(id);
});

/** A browser as an earlier version of the page left it. The newest is first in one list, and last in the other. */
const before = () => new Map<string, string>([
  ['1994:device', '"phone"'], ['1994:shop', JSON.stringify(shop('now'))], ['1994:outboxes', '["then","now"]'],
  ['1994:mine', JSON.stringify([entry('3', { shopId: 'now', tried: true }), entry('2', { shopId: 'then' }), entry('1', { shopId: 'now', taken: true })])],
  ['1994:waiting', JSON.stringify([entry('2', { shopId: 'then' }), entry('0')])],
]);
const all4 = (s: ReturnType<typeof openSession>) => [s.mine(), s.waiting(), s.outboxes(), notTaken(s.entries())];

it('the entries that an earlier version kept are all there, in their order, and reading them writes nothing', () => {
  const all = before();
  const [mine, waiting] = ['mine', 'waiting'].map((list) => JSON.parse(all.get(`1994:${list}`)!) as Mine[]);
  const s = openSession(() => storeOn(all));
  expect([s.deviceId, s.shop()?.shopId]).toEqual(['phone', 'now']);
  expect(all4(s)).toEqual([mine, waiting, ['then', 'now'], { never: 2, unknown: 1, refused: 0 }]);
  expect(all).toEqual(before());
  // What is written from now on comes before them, and what goes stays away.
  s.remember(entry('4'));
  s.drop('2');
  const again = openSession(() => storeOn(all));
  expect([ids(again.mine()), ids(again.waiting())]).toEqual([['4', '3', '1'], ['0']]);
});

it('a page that is closed between any two of its writes loses no entry', () => {
  const lists = (all: Map<string, string>) => { const s = openSession(() => storeOn(all)); return [ids(s.mine()), ids(s.waiting()), s.outboxes()]; };
  const whole = lists(before());
  let stopped = 0;
  for (let stop = 1; stop < 40; stop++) {
    const all = before();
    let n = 0;
    const alive = () => { if (++n >= stop) throw Error('This page is gone'); };
    try {
      const s = openSession(() => storeOn(all, { setItem: (k, v) => { alive(); all.set(k, v); }, removeItem: (k) => { alive(); all.delete(k); } }));
      for (const id of ['0', '1', '2', '3']) { s.mark(id, { noted: 'there' }); if (n >= stop) break; }
    } catch { /* It was closed. */ }
    if (n >= stop) stopped++;
    expect(lists(all), `closed at write ${stop}`).toEqual(whole);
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

it('the practice copy and the shop keep two lists', () => {
  const { a } = twoTabs();
  a.remember(entry('shop'));
  a.practice().remember(entry('practice'));
  expect([ids(a.mine()), ids(a.practice().mine())]).toEqual([['shop'], ['practice']]);
});
