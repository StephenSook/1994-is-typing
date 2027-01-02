// An entry goes to the shop that it was written for, and what was written down is seen again.
import { expect, it, vi } from 'vitest';
import { openSession } from '../../src/session';
import { storeOn } from '../map-store';
import { mine } from './open-page';
import { phone } from './real-line';
import { notTaken } from '../not-taken';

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

it('a full browser still shows what it kept, and the page says that there is no room', () => {
  const all = new Map<string, string>();
  const s = openSession(() => storeOn(all));
  const entry = mine();
  s.remember(entry);
  s.wait(entry);
  const store = storeOn(all, { setItem: () => { throw new DOMException('no room', 'QuotaExceededError'); } });
  const again = openSession(() => store);
  expect([again.mine(), again.waiting(), notTaken(again.entries())]).toEqual([[entry], [entry], { never: 1, unknown: 0, refused: 0 }]);
  expect(again).toMatchObject({ full: true, lasting: true });
  expect(openSession(() => storeOn(all)).full).toBe(false);
  // A new entry is not taken, and nobody says that it was.
  expect(again.remember(mine(undefined, { id: EARLY }))).toBe(false);
  vi.restoreAllMocks();
});
