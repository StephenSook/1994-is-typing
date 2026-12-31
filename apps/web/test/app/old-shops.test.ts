// A shared computer: what belonged to a shop that is over does not stay for the next person, unless that shop never took it.
import { expect, it, vi } from 'vitest';
import { openSession } from '../../src/session';
import { ID, mine } from './open-page';
import { openOutbox } from '../../src/phone/outbox';
import { add } from '../phone/recorded';
import { LATER, phone, rows } from './real-line';

const LEFT = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e77';

const names = async () => (await indexedDB.databases()).map((d) => d.name);
const box = (shopId: string) => `1994:outbox:${shopId}`;

it('the entries and the line of a shop that is over go away when the next shop opens', async () => {
  const { open, opened, all } = phone();
  const page = open();
  await page.is('busy');
  await page.save(mine(undefined, { shopId: opened[0] }));
  expect(await names()).toContain(box(opened[0]!));
  await page.end();
  page.line.again();
  await vi.waitFor(() => expect(page.now.get().shopId).toBe(opened[1]));
  await page.is('busy');
  await vi.waitFor(async () => expect(await names()).not.toContain(box(opened[0]!)));
  expect(await names()).toContain(box(opened[1]!));
  expect([...all.values()].join()).not.toMatch(/Maria/i);
  page.line.close();
});

it('a page that opens after the end of the shop throws its entries away before the next shop answers', async () => {
  const { open, opened, all } = phone();
  const first = open();
  await first.is('busy');
  await first.save(mine(undefined, { shopId: opened[0] }));
  first.line.close();
  all.set('1994:shop', JSON.stringify({ ...JSON.parse(all.get('1994:shop')!), endsAt: '2020-01-01T00:00:00Z' }));
  const next = open();
  expect(next.now.get().mine).toEqual([]);
  next.line.close();
});

it('an entry that nobody answered stays through each visit until its words are kept again, and goes with its line at the next visit', async () => {
  const { open, opened, database, all } = phone();
  database.add_job = async () => { throw { status: 503 }; };
  const first = open();
  await first.is('busy');
  void first.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(first.session.mine()[0]?.tried).toBe(true));
  await first.end();
  first.line.again();
  await vi.waitFor(() => expect(first.now.get().shopId).toBe(opened[1]));
  await first.is('busy');
  first.line.close();
  // Something that no list shows any more was left behind in the same line.
  const line = await openOutbox({ shopId: opened[0]!, online: false, send: () => Promise.reject(Error()), readJob: () => Promise.reject(Error()) });
  await line.enqueue({ ...add, id: LEFT, shopId: opened[0]! });
  line.close();
  expect(await rows(opened[0]!)).toContain(LEFT);
  const second = open();
  await second.is('busy');
  await vi.waitFor(async () => expect(await rows(opened[0]!)).not.toContain(LEFT));
  expect(await rows(opened[0]!)).toContain(ID);
  expect(second.session.mine()).toMatchObject([{ id: ID, shopId: opened[0] }]);
  expect(await names()).toContain(box(opened[0]!));
  second.line.close();
  const again = open();
  await again.is('busy');
  expect(again.now.get().mine).toMatchObject([{ id: ID }]);
  expect(await names()).toContain(box(opened[0]!));
  // The form took its words up again, under another number.
  again.session.drop(ID);
  again.line.close();
  const third = open();
  expect(third.now.get().mine).toEqual([]);
  await third.is('busy');
  await vi.waitFor(async () => expect(await names()).not.toContain(box(opened[0]!)));
  expect([...all.values()].join()).not.toMatch(/Maria/i);
  third.line.close();
});

it('"Forget everything" knows the line of every shop, also in a browser that cannot list its databases', async () => {
  const { open, opened, database } = phone();
  const page = open();
  await page.is('busy');
  await page.end();
  // This one is held open, as by another tab, so it cannot be deleted yet.
  const held = await new Promise<IDBDatabase>((done) => { const ask = indexedDB.open(box(opened[0]!)); ask.onsuccess = () => done(ask.result); });
  database.add_job = async () => { throw { status: 503 }; };
  page.line.again();
  await vi.waitFor(() => expect(page.now.get().shopId).toBe(opened[1]));
  await page.is('busy');
  expect(page.session.mine()).toEqual([]);
  expect(page.session.end()).toEqual(expect.arrayContaining(['1994:practice', box(opened[0]!), box(opened[1]!)]));
  held.close();
  page.line.close();
});

it('the shop of now loses nothing', () => {
  const kept = new Map<string, string>();
  const session = openSession(() => ({ getItem: (n) => kept.get(n) ?? null, setItem: (n, v) => void kept.set(n, v), removeItem: (n) => void kept.delete(n) }));
  session.keepShop({ shopId: 'a', guestCredential: 'x', endsAt: LATER });
  for (const [id, more] of [['1', { taken: true }], ['2', { tried: true }], ['3', {}]] as const) session.remember(mine(undefined, { id, shopId: 'a', ...more }));
  session.leaveOldShops('a');
  expect(session.mine().map((e) => e.id)).toEqual(['3', '2', '1']);
  session.leaveOldShops('b');
  expect(session.mine().map((e) => e.id)).toEqual(['3', '2']);
  // Only what is named goes, wherever it is kept.
  session.wait(session.mine()[1]!);
  session.drop('2');
  expect([session.mine(), session.waiting()].map((all) => all.map((e) => e.id))).toEqual([['3'], []]);
});
