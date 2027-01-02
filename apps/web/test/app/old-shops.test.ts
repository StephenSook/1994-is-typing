// A shared computer: what was surely saved in a shop that is over does not stay for the next person. Every other entry stays until the person did something with it.
import { expect, it, vi } from 'vitest';
import { openSession } from '../../src/session';
import { storeOn } from '../map-store';
import { ID, mine } from './open-page';
import { openOutbox } from '../../src/phone/outbox';
import { add } from '../phone/recorded';
import { LATER, phone, rows, savedJob } from './real-line';

const LEFT = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e77';

const names = async () => (await indexedDB.databases()).map((d) => d.name);
const box = (shopId: string) => `1994:outbox:${shopId}`;

it('the saved entries and the line of a shop that is over go away when the next shop opens', async () => {
  const { open, opened, all, database } = phone();
  const page = open();
  await page.is('busy');
  const entry = mine(undefined, { shopId: opened[0] });
  database.read_job = async () => savedJob(entry);
  await page.save(entry);
  await vi.waitFor(() => expect(page.session.mine()[0]?.heard?.on).toMatchObject({}));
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

it('a page that opens after the end of the shop throws its saved entries away as soon as that shop says that it is over', async () => {
  const { open, opened, all, database, over } = phone();
  const first = open();
  await first.is('busy');
  const entry = mine(undefined, { shopId: opened[0] });
  database.read_job = async () => savedJob(entry);
  await first.save(entry);
  await vi.waitFor(() => expect(first.session.mine()[0]?.heard?.on).toMatchObject({}));
  first.line.close();
  all.set('1994:shop', JSON.stringify({ ...JSON.parse(all.get('1994:shop')!), endsAt: '2020-01-01T00:00:00Z' }));
  over.add(opened[0]!);
  const next = open();
  await vi.waitFor(() => expect(next.now.get().mine).toEqual([]));
  next.line.close();
});

it.each([
  ['waiting', { state: 'waiting', stateVersion: 1, queuePosition: 0 }],
  ['typing', { state: 'typing', stateVersion: 2 }],
  ['not sure', { state: 'unsure', stateVersion: 3, reason: 'computer_lost' }],
  ['set aside', { state: 'set_aside', stateVersion: 3, reason: 'computer_lost' }],
  ['refused', { state: 'refused', stateVersion: 3, reason: 'not_found' }],
] as const)('an entry that the shop took and that is %s when the shop ends stays in the list and in this browser, also after the next start', async (_, job) => {
  const { open, opened, database, all, sentTo, over } = phone();
  database.read_job = async () => ({ id: ID, kind: 'add', ...job });
  const first = open();
  await first.is('busy');
  await first.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(first.session.mine()[0]).toMatchObject({ taken: true, heard: { state: job.state } }));
  first.line.close();
  // The hour of the shop ends while the page is closed.
  all.set('1994:shop', JSON.stringify({ ...JSON.parse(all.get('1994:shop')!), endsAt: '2020-01-01T00:00:00Z' }));
  over.add(opened[0]!);
  for (const visit of [1, 2]) {
    const next = open();
    expect(next.now.get().mine, `visit ${visit}, before the new shop`).toMatchObject([{ id: ID }]);
    await next.is('busy');
    expect(next.now.get().shopId).toBe(opened[1]);
    expect(next.now.get().mine, `visit ${visit}, in the new shop`).toMatchObject([{ id: ID, shopId: opened[0] }]);
    expect(openSession(() => storeOn(all)).mine()).toMatchObject([{ id: ID }]);
    next.line.close();
  }
  expect(sentTo(), 'it goes to no other shop').toHaveLength(1);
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
  const session = openSession(() => storeOn(kept));
  session.keepShop({ shopId: 'a', guestCredential: 'x', endsAt: LATER });
  for (const [id, more] of [['1', { taken: true }], ['2', { tried: true }], ['3', {}]] as const) session.remember(mine(undefined, { id, shopId: 'a', ...more }));
  session.leaveOldShops('a');
  expect(session.mine().map((e) => e.id)).toEqual(['3', '2', '1']);
  session.leaveOldShops('b');
  expect(session.mine().map((e) => e.id), 'nobody said that one may go').toEqual(['3', '2', '1']);
  // One that the shop never took stays whatever is said of it.
  session.leaveOldShops('b', () => true);
  expect(session.mine().map((e) => e.id)).toEqual(['3', '2']);
  // Only what is named goes, wherever it is kept.
  session.wait(session.mine()[1]!);
  session.drop('2');
  expect([session.mine(), session.waiting()].map((all) => all.map((e) => e.id))).toEqual([['3'], []]);
});
