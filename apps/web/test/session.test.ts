import { expect, it } from 'vitest';
import { addresses, openSession, type Mine, type Store } from '../src/session';
import { storeOn } from './map-store';
import { unsentOf } from '../src/phone/left';

const box = () => storeOn(new Map());
const shop = { shopId: '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', guestCredential: 'x'.repeat(24), endsAt: '2027-01-05T18:00:00Z' };
const entry = (id: string): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: 'a' }, send: { name: 'A' } });

it('without all three addresses there is no old computer', () => {
  const env = { VITE_BACKEND_URL: 'https://a.example/', VITE_BACKEND_KEY: 'k', VITE_GATE_URL: '/gate' };
  expect(addresses(env, 'https://page.example/x')).toEqual({ url: 'https://a.example', key: 'k', gate: 'https://page.example/gate' });
  for (const name of Object.keys(env)) expect(addresses({ ...env, [name]: ' ' }, 'https://page.example')).toBeNull();
  expect(addresses({}, 'https://page.example')).toBeNull();
});

it('a reload keeps the phone, the shop and the example', () => {
  const store = box();
  const first = openSession(() => store, () => 0);
  first.keepShop(shop);
  first.keepSample('job-1');
  const again = openSession(() => store, () => 0);
  expect(again.deviceId).toBe(first.deviceId);
  expect(again.shop()).toEqual(shop);
  expect(again.sample()).toBe('job-1');
});

it('a shop past its end is not opened again', () => {
  const store = box();
  openSession(() => store).keepShop(shop);
  expect(openSession(() => store, () => Date.parse(shop.endsAt) - 1).shop()).not.toBeNull();
  expect(openSession(() => store, () => Date.parse(shop.endsAt)).shop()).toBeNull();
  // The date here can be wrong. So it is still there for whoever asks the shop, and it counts again when the shop is there.
  const late = openSession(() => store, () => Date.parse(shop.endsAt));
  expect(late.shop(true)).toEqual(shop);
  late.keepShop(shop);
  expect(late.shop()).toEqual(shop);
});

it('an entry without a shop waits on the phone, and the same tap is kept once', () => {
  const store = box();
  const s = openSession(() => store);
  expect(s.wait(entry('a'))).toBe(true);
  s.wait(entry('b'));
  s.wait(entry('a'));
  expect(openSession(() => store).waiting().map((e) => e.id)).toEqual(['b', 'a']);
  s.sent('b');
  expect(s.waiting().map((e) => e.id)).toEqual(['a']);
});

it('a full phone does not promise to keep the entry', () => {
  const store = box();
  const s = openSession(() => store);
  store.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  expect(s.wait(entry('a'))).toBe(false);
});

it('a window that keeps nothing still shows the page and its shop until it is closed', () => {
  const s = openSession(() => { throw new DOMException('no', 'SecurityError'); }, () => 0);
  expect(s.keepShop(shop)).toBe(true);
  expect(s.shop()).toEqual(shop);
});

it('an invitation moves the browser to the other shop, and what the first one never took goes nowhere', () => {
  const store = box();
  const s = openSession(() => store, () => 0);
  s.keepShop(shop);
  for (const e of [{ ...entry('taken'), shopId: shop.shopId, taken: true }, { ...entry('stuck'), shopId: shop.shopId }, entry('early')]) s.remember(e);
  s.wait(entry('early'));
  const other = { ...shop, shopId: '6c1f4d2f-8b55-4e1c-8b66-1e7d2f3b0f12' };
  expect(s.joined()).toBeNull();
  expect(s.join(other)).toBe(true);
  const after = openSession(() => store, () => 0);
  expect([after.shop(), after.joined()]).toEqual([other, other.shopId]);
  expect(after.mine()).toEqual([{ ...entry('early'), shopId: shop.shopId, left: true }, { ...entry('stuck'), shopId: shop.shopId, left: true }, { ...entry('taken'), shopId: shop.shopId, taken: true, left: true }]);
  expect(after.waiting().every((e) => e.shopId === shop.shopId)).toBe(true);
  expect(after.sample(), 'no example in the book of somebody else').toBeTruthy();
  // The next copy of this visitor's own is no joined shop.
  after.keepShop({ ...shop, shopId: 'own' });
  expect(after.joined()).toBeNull();
});

it('an entry from before any shop is marked too when the browser joins one', () => {
  const store = box();
  const s = openSession(() => store, () => 0);
  s.remember(entry('early'));
  s.join(shop);
  expect(s.mine()[0]).toMatchObject({ left: true });
  expect(s.mine()[0]!.shopId).not.toBe(shop.shopId);
  expect(s.mine()[0]!.shopId).toBeTruthy();
});

it('the end of one shop does not take away the next one, which another tab went to', () => {
  const store = box();
  const s = openSession(() => store, () => 0);
  s.keepShop(shop);
  s.forgetShop('another');
  expect(s.shop()).toEqual(shop);
  s.forgetShop(shop.shopId);
  expect(s.shop()).toBeNull();
});

it('a full browser does not say that it joined', () => {
  const store = box();
  const s = openSession(() => store, () => 0);
  store.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  expect(s.join(shop)).toBe(false);
  expect([s.lasting, openSession(() => { throw Error('no'); }).lasting]).toEqual([true, false]);
});

it.each(['mine', 'waiting'])('a browser that has no room to write down what stays behind stays in its shop, and nothing is changed: %s', (list) => {
  const kept = new Map<string, string>();
  let full = false;
  const session = openSession(() => storeOn(kept, { setItem: (n, v) => { if (full && n.startsWith(`1994:${list}`) && v.includes('left')) throw Error('full'); kept.set(n, v); } }));
  const shop = (shopId: string) => ({ shopId, guestCredential: 'x', endsAt: '2099-01-01T00:00:00Z' });
  session.keepShop(shop('a'));
  const entry = { id: '1', kind: 'add' as const, formId: 'customer', formVersion: 1, values: { name: 'Ann' }, send: { name: 'ANN' } };
  session.remember(entry);
  session.wait(entry);
  const before = new Map(kept);
  full = true;
  expect(session.join(shop('b'))).toBe(false);
  expect(kept).toEqual(before);
  // There is room again, so now it goes, and each entry says where it was written.
  full = false;
  expect(session.join(shop('b'))).toBe(true);
  for (const s of [session, openSession(() => storeOn(kept))]) {
    expect([s.shop()?.shopId, s.joined(), s.toGo('b')]).toEqual(['b', 'b', 0]);
    expect([s.mine(), s.waiting()]).toEqual([[{ ...entry, shopId: 'a', left: true }], [{ ...entry, shopId: 'a', left: true }]]);
  }
});

it('remembers only the last jobs, the newest first, and each one that is not surely over', () => {
  const s = openSession(box);
  for (let i = 0; i < 20; i++) s.remember({ ...entry(String(i)), taken: true }, () => true);
  s.remember({ ...entry('18'), taken: true }, () => true);
  expect(s.mine()).toHaveLength(12);
  expect(s.mine().slice(0, 3).map((e) => e.id)).toEqual(['18', '19', '17']);
  for (let i = 20; i < 40; i++) s.remember({ ...entry(String(i)), taken: true }, (e) => e.id !== '20');
  expect(s.mine().map((e) => e.id).slice(-2)).toEqual(['28', '20']);
});

it('an entry that no shop has never falls out of the list, and is counted once', () => {
  const s = openSession(box);
  s.remember(entry('first'));
  s.wait(entry('first'));
  s.remember({ ...entry('example'), sample: true });
  for (let i = 0; i < 20; i++) s.remember({ ...entry(String(i)), taken: true, heard: { version: 2, state: 'saved', on: { at: 1 } } }, () => true);
  expect(s.mine().at(-1)!.id).toBe('first');
  expect(unsentOf(s.entries())).toEqual({ never: 1, unknown: 0, refused: 0 });
});

it('what never left, what went out without an answer, and what the shop refused are three counts', () => {
  const s = openSession(box);
  for (const [id, more] of [['a', {}], ['b', { tried: true }], ['c', { tried: true }], ['d', { refused: true }], ['e', { taken: true }], ['f', { tried: true, taken: true }]] as const) s.remember({ ...entry(id), ...more });
  // Written down in both lists, and known better in one of them.
  s.wait(entry('b'));
  s.mark('b', { tried: true });
  // The shop has 'e' and 'f', and nobody heard yet what became of them.
  expect(unsentOf(s.entries())).toEqual({ never: 1, unknown: 4, refused: 1 });
});

it.each([
  ['waiting', 'unknown'], ['typing', 'unknown'], ['checking', 'unknown'], ['unsure', 'unknown'], ['set_aside', 'unknown'], ['saved', 'unknown'], ['undone', 'unknown'], ['refused', 'refused'], ['conflict', 'refused'], ['dropped', 'refused'],
] as const)('what a shop took and never surely ended goes too when the person deletes everything, so it is counted: %s', (state, as) => {
  const s = openSession(box);
  const none = { never: 0, unknown: 0, refused: 0 };
  s.remember({ ...entry('a'), taken: true, tried: true, heard: { version: 2, state } });
  expect(unsentOf(s.entries())).toEqual({ ...none, [as]: 1 });
  // A person saw it there.
  s.mark('a', { noted: 'missing' });
  expect(unsentOf(s.entries())).toEqual({ ...none, [as]: 1 });
  s.mark('a', { noted: 'there' });
  expect(unsentOf(s.entries())).toEqual(none);
});

it('what is surely saved or undone, and the example, are not counted', () => {
  const s = openSession(box);
  for (const state of ['saved', 'undone'] as const) s.remember({ ...entry(state), taken: true, heard: { version: 2, state, on: { at: 1 } } });
  s.remember({ ...entry('example'), sample: true, taken: true, heard: { version: 2, state: 'typing' } });
  expect(unsentOf(s.entries())).toEqual({ never: 0, unknown: 0, refused: 0 });
});

it.each([
  ['refuses the first write', () => ({ ...box(), setItem: () => { throw new DOMException('no', 'SecurityError'); } })],
  ['cannot be opened', () => { throw Error('no'); }],
  ['says yes and keeps nothing', () => ({ ...box(), setItem: () => undefined })],
] as [string, () => Store][])('a browser that %s accepts no entry', (_, open) => {
  const s = openSession(open);
  expect([s.lasting, s.wait(entry('a')), s.remember(entry('a'))]).toEqual([false, false, false]);
  expect([s.waiting(), s.mine()]).toEqual([[], []]);
  // The example of the page may still show how it works.
  expect(s.remember({ ...entry('example'), sample: true })).toBe(true);
});

it('broken words in the store are treated as nothing', () => {
  const store = box();
  store.setItem('1994:waiting', '{oops');
  expect(openSession(() => store).waiting()).toEqual([]);
});
