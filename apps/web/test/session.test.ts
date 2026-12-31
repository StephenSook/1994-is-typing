import { expect, it } from 'vitest';
import { addresses, openSession, type Mine, type Store } from '../src/session';

const box = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>();
  return { all, getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n) };
};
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

it('a window that keeps nothing still works until it is closed', () => {
  const s = openSession(() => { throw new DOMException('no', 'SecurityError'); });
  s.wait(entry('a'));
  expect(s.waiting()).toHaveLength(1);
});

it('remembers only the last jobs, the newest first', () => {
  const s = openSession(box);
  for (let i = 0; i < 20; i++) s.remember({ ...entry(String(i)), taken: true });
  s.remember({ ...entry('18'), taken: true });
  expect(s.mine()).toHaveLength(12);
  expect(s.mine().slice(0, 3).map((e) => e.id)).toEqual(['18', '19', '17']);
});

it('an entry that no shop has never falls out of the list, and is counted once', () => {
  const s = openSession(box);
  s.remember(entry('first'));
  s.wait(entry('first'));
  s.remember({ ...entry('example'), sample: true });
  for (let i = 0; i < 20; i++) s.remember({ ...entry(String(i)), taken: true });
  expect(s.mine().at(-1)!.id).toBe('first');
  expect(s.unsent()).toBe(1);
});

it('broken words in the store are treated as nothing', () => {
  const store = box();
  store.setItem('1994:waiting', '{oops');
  expect(openSession(() => store).waiting()).toEqual([]);
});
