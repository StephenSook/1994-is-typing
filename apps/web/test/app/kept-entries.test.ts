// An entry goes to the shop that it was written for, and what was written down is seen again.
import { expect, it, vi } from 'vitest';
import { openSession } from '../../src/session';
import { storeOn } from '../map-store';
import { mine } from './open-page';
import { phone } from './real-line';

const ticket = (shopId: string) => ({ shopId, guestCredential: 'x'.repeat(24), endsAt: '2099-01-01T00:00:00Z' });
const [A, B, EARLY] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e03'];

it('a join that fails leaves everything as it was, so an entry from before goes to no shop of other people', async () => {
  const { open, full, sentTo, all } = phone();
  const first = openSession(() => storeOn(all));
  expect(first.join(ticket(A))).toBe(true);
  // Another tab wrote it before it heard of the shop.
  const early = mine(undefined, { id: EARLY });
  first.remember(early);
  first.wait(early);
  const before = new Map(all);
  // No room for what says more than there is now.
  full.of = (name) => !['1994:joined', '1994:try'].includes(name);
  const store = storeOn(all, { setItem: (n, v) => { if (full.of(n)) throw new DOMException('no room', 'QuotaExceededError'); all.set(n, v); } });
  expect(openSession(() => store).join(ticket(B))).toBe(false);
  expect(new Map(all)).toEqual(before);
  full.of = () => false;
  const page = open();
  await page.is('busy');
  await page.look();
  await new Promise((done) => { setTimeout(done, 50); });
  expect(sentTo()).toEqual([]);
  expect(page.session.mine().map((e) => e.id)).toEqual([EARLY]);
  // The page does not say that it is on its way there either.
  expect(page.session.toGo(A)).toBe(0);
  page.line.close();
});

it('a tab with the page of yesterday writes into the old list while this one reads it, and nothing is lost', () => {
  const old = mine(undefined, { id: A });
  const late = mine(undefined, { id: B });
  const all = new Map([['1994:mine', JSON.stringify([old])]]);
  let n = 0;
  // Between every two steps of this tab the other one can write.
  const meanwhile = () => { if (++n === 1) all.set('1994:mine', JSON.stringify([late, old])); };
  const slow = { removeItem: (k: string) => { if (k === '1994:mine') meanwhile(); all.delete(k); }, setItem: (k: string, v: string) => { if (k.startsWith('1994:mine')) meanwhile(); all.set(k, v); } };
  const s = openSession(() => storeOn(all, slow));
  // The page of yesterday is still open, also when this one wrote nothing so far.
  if (!n) meanwhile();
  expect(new Set(s.mine().map((e) => e.id))).toEqual(new Set([A, B]));
  s.mark(A, { tried: true });
  expect(openSession(() => storeOn(all)).mine().map((e) => e.id).sort()).toEqual([A, B]);
});

it('a full browser still shows what it kept, and the page says that there is no room', () => {
  const all = new Map<string, string>();
  const s = openSession(() => storeOn(all));
  const entry = mine();
  s.remember(entry);
  s.wait(entry);
  const store = storeOn(all, { setItem: () => { throw new DOMException('no room', 'QuotaExceededError'); } });
  const again = openSession(() => store);
  expect([again.mine(), again.waiting(), again.unsent()]).toEqual([[entry], [entry], { never: 1, unknown: 0, refused: 0 }]);
  expect(again).toMatchObject({ full: true, lasting: true });
  expect(openSession(() => storeOn(all)).full).toBe(false);
  // A new entry is not taken, and nobody says that it was.
  expect(again.remember(mine(undefined, { id: EARLY }))).toBe(false);
  vi.restoreAllMocks();
});
