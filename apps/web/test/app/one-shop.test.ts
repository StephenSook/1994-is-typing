// An entry goes to one shop, once, and a page that does not know what became of it says so.
import { expect, it, vi } from 'vitest';
import type { CloudJob } from '@1994/contract';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { loadWords } from '../../src/words';
import { listIn } from '../map-store';
import { ID, mine } from './open-page';
import { LATER, phone, waitingJob } from './real-line';

const words = await loadWords('en');
type Page = ReturnType<ReturnType<typeof phone>['open']>;
const said = ({ now }: Page) => { const { title, more } = statusOf(now.get(), ID, words, sccv); return [title, more]; };
const theirs = () => ({ shopId: crypto.randomUUID(), guestCredential: 'y'.repeat(24), endsAt: LATER });
const never = () => new Promise<never>(() => undefined);
/** What the browser does when the signal comes back: every line tries at once. */
const signal = () => window.dispatchEvent(new Event('online'));
/** The browser tells every other tab that something was written. */
const written = (key: string) => window.dispatchEvent(new StorageEvent('storage', { key }));

it('an entry that went to a shop before the page died never goes to the next shop, and nobody says that it was not typed', async () => {
  const { open, opened, sentTo, database, all } = phone();
  const add = database.add_job;
  database.add_job = never;
  const first = open();
  void first.save(mine());
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  first.line.close();
  // The shop is past its end when the person comes back.
  all.set('1994:shop', JSON.stringify({ ...JSON.parse(all.get('1994:shop')!), endsAt: '2020-01-01T00:00:00Z' }));
  database.add_job = add;
  const again = open();
  await again.is('busy');
  expect(opened).toHaveLength(2);
  expect(sentTo()).toEqual([{ id: ID, shopId: opened[0], kind: 'add' }]);
  expect(again.session.waiting()).toEqual([]);
  expect(said(again)).toEqual(['Could not tell', 'This copy of the shop has ended.']);
  again.line.close();
});

it('the shop is written down before the send. A browser that cannot do that sends nothing', async () => {
  const { open, opened, sentTo, database, full, all } = phone();
  const page = open();
  await page.is('busy');
  const seen: unknown[] = [];
  database.add_job = async (job) => { seen.push(...(['waiting', 'mine'] as const).map((list) => listIn(all, list))); return waitingJob(job); };
  page.session.remember(mine());
  page.session.wait(mine());
  full.of = () => true;
  await expect(page.line.send(mine())).rejects.toMatchObject({ name: 'QuotaExceededError' });
  expect(sentTo()).toEqual([]);
  full.of = () => false;
  await page.line.send(mine());
  expect(sentTo()).toHaveLength(1);
  expect(seen).toHaveLength(2);
  for (const list of seen) expect(list).toMatchObject([{ id: ID, shopId: opened[0] }]);
  page.line.close();
});

it.each(['by the event', 'before the event came'])('a tab that stayed open sends nothing more after another tab joined a shop: %s', async (how) => {
  const { open, opened, sentTo, database, calls } = phone();
  const add = database.add_job;
  database.add_job = async () => { throw { status: 503 }; };
  const old = open();
  await old.is('busy');
  void old.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  const waits = mine(undefined, { id: crypto.randomUUID(), shopId: opened[0] });
  void old.save(waits);
  // The first one went out, so it does not wait on this phone any more.
  await vi.waitFor(() => expect(old.now.get().waiting).toBe(1));
  database.add_job = add;
  const shop = theirs();
  const other = open();
  other.line.close();
  other.session.join(shop);
  if (how === 'by the event') { written('1994:shop'); await old.is('ended'); }
  signal();
  await old.line.send(waits).catch(() => undefined);
  await new Promise((done) => setTimeout(done, 50));
  expect(calls.filter(([name]) => name === 'add_job')).toHaveLength(1);
  // The one that was tried may be there. The other one never left.
  if (how === 'by the event') {
    expect(said(old)).toEqual(['Could not tell', 'This browser has left that shop.']);
    const { title } = statusOf(old.now.get(), waits.id, words, sccv);
    expect(title).toBe('Not typed in');
  }
  old.line.close();
});

it('a tab whose shop ended goes to the shop that another tab joined, and does not throw that one away', async () => {
  const { open, opened, sentTo } = phone();
  const old = open();
  await old.is('busy');
  await old.end();
  const shop = theirs();
  old.session.join(shop);
  old.line.again();
  await vi.waitFor(() => expect(old.now.get().shopId).toBe(shop.shopId));
  await old.is('busy');
  expect(old.session.shop()?.shopId).toBe(shop.shopId);
  expect(opened).toHaveLength(1);
  await old.save(mine(undefined, { shopId: shop.shopId }));
  expect(sentTo()).toEqual([{ id: ID, shopId: shop.shopId, kind: 'add' }]);
  old.line.close();
});

it('a browser that cannot keep its shop sends nothing to it', async () => {
  const { open, opened, sentTo, full } = phone();
  full.of = (name) => name === '1994:shop';
  const page = open();
  await page.is('lost');
  await page.save(mine());
  expect([opened.length, sentTo()]).toEqual([1, []]);
  page.line.close();
});

it('an answer that never came whole is "Could not tell", and one tap asks again with the same number', async () => {
  const { open, opened, sentTo, database, calls } = phone();
  const broken = async () => { throw { status: 200 }; };
  Object.assign(database, { add_job: broken, read_job: broken });
  const page = open();
  await page.is('busy');
  await page.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(said(page)[0]).toBe('Could not tell'));
  // It stays so after a reload, which asks once more by itself.
  page.line.close();
  const later = open();
  await later.is('busy');
  await vi.waitFor(() => expect(calls.filter(([name]) => name === 'read_job')).toHaveLength(2));
  await vi.waitFor(() => expect(said(later)[0]).toBe('Could not tell'));
  database.read_job = async (id) => waitingJob({ id, kind: 'add' });
  await later.line.ask(ID);
  await vi.waitFor(() => expect(later.now.get().answers.get(ID)?.state).toBe('waiting'));
  expect(later.now.get().failed.size).toBe(0);
  expect(sentTo()).toHaveLength(1);
  later.line.close();
});

it('a clear no after a lost answer is not believed before the shop was asked', async () => {
  const { open, opened, sentTo, database } = phone();
  const page = open();
  await page.is('busy');
  const add = vi.fn(async (_job: CloudJob): Promise<unknown> => { throw { status: 404 }; }).mockRejectedValueOnce({ status: 0 });
  database.add_job = add as never;
  database.read_job = async (id) => waitingJob({ id, kind: 'add' });
  void page.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  await new Promise((done) => setTimeout(done, 20));
  signal();
  await vi.waitFor(() => expect(page.now.get().answers.get(ID)?.state).toBe('waiting'));
  expect(page.now.get().failed.size).toBe(0);
  page.line.close();
});

it('an entry that the shop refused at once is still "Not typed in"', async () => {
  const { open, opened, database } = phone();
  database.add_job = async () => { throw { status: 400, code: 'P0001' }; };
  const page = open();
  await page.is('busy');
  await page.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(said(page)[0]).toBe('Not typed in'));
  await page.end();
  expect(said(page)).toEqual(['Not typed in', 'This copy of the shop has ended.']);
  page.line.close();
});

it('the keyboard that was asked for and got no answer never goes out as a new customer', async () => {
  const { open, calls, database, others } = phone();
  const first = open();
  await first.is('busy');
  others.take_keyboard = async () => { throw { status: 0, message: 'no answer' }; };
  await expect(first.line.takeKeyboard()).rejects.toThrow();
  const [wish] = first.session.mine();
  expect(wish).toMatchObject({ kind: 'desk', of: '', tried: true });
  first.line.close();
  // The shop cannot say yet, so the wish is still there when the page looks around and when somebody asks.
  database.read_job = async () => { throw { status: 0, message: 'no answer' }; };
  const next = open();
  await next.is('busy');
  await next.line.ask(wish!.id).catch(() => undefined);
  await next.look();
  database.read_job = async () => null;
  await next.look();
  await vi.waitFor(() => expect(next.session.mine()).toEqual([]));
  await next.look();
  next.line.close();
  expect(calls.map(([name]) => name)).not.toContain('add_job');
});

it('somebody who asks what became of the keyboard gets an answer, and it is not sent as a form', async () => {
  const { open, calls, others } = phone();
  const { line, session, is } = open();
  await is('busy');
  others.take_keyboard = async () => { throw { status: 0, message: 'no answer' }; };
  await expect(line.takeKeyboard()).rejects.toThrow();
  await line.ask(session.mine()[0]!.id);
  expect(session.mine(), 'the shop does not have it, and an empty wish is no entry').toEqual([]);
  expect(calls.map(([name]) => name)).not.toContain('add_job');
  line.close();
});
