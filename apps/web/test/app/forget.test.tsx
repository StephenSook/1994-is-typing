// "Forget everything on this browser", for a computer that several people use.
import { act, cleanup, render, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { forgetBrowser } from '../../src/app/forget';
import { openLine } from '../../src/app/line';
import { atRest, openNow, type NowStore } from '../../src/app/now';
import { oneTab, type OneTab } from '../../src/app/oneTab';
import type { Connect } from '../../src/app/useLine';
import { Visit } from '../../src/app/Visit';
import { openKeep } from '../../src/local/keep';
import { openSession, type Mine, type Session } from '../../src/session';
import '../../src/phone/view/later';
import { chooseLanguage, loadWords } from '../../src/words';
import { plain } from '../look/see';
import { ripe } from './ripe';

const user = userEvent.setup();
const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const button = (name: string) => page.getByRole('button', { name: (n) => plain(n) === name });
const entry = (id: string, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: 'Ann Lee' }, send: { name: 'ANN LEE' }, ...more });
const ids = ['0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a01', '0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02'] as const;

/** A cloud that opens a new shop for each visitor and takes entries when the test lets it. */
function cloud(hold: Promise<void>) {
  const sent: { id: string; deviceId: string; values: object }[] = [];
  let opened = 0;
  const connect: Connect = async (options) => openLine({
    ...options, addresses: { url: '', key: '', gate: 'https://gate.example' }, Socket: vi.fn() as never,
    request: async (url) => (url.endsWith('/door') ? Response.json({ source: 'practice', reason: 'full' }, { status: 503 }) : Response.json({ state: 'starting' }, { status: 202 })),
    async rpc(name, args) {
      if (name === 'open_guest_shop') { opened++; return { data: { shopId: crypto.randomUUID(), guestCredential: 'x'.repeat(24), endsAt: '2099-01-01T00:00:00Z' }, error: null }; }
      const { job, job_id, shop_id } = args as { job?: (typeof sent)[number]; job_id: string; shop_id: string };
      if (job) { sent.push(job); await hold; }
      return { data: { shopId: shop_id, rightsVersion: 1, id: job?.id ?? job_id, kind: 'add', state: 'waiting', stateVersion: 1, queuePosition: 0 }, error: null };
    },
  });
  return { connect, sent, opened: () => opened };
}

/** Every word that this browser keeps for the page, in every kind of store. */
async function everything() {
  const all: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.cookie];
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise<IDBDatabase>((done, fail) => { const ask = indexedDB.open(name!); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error); });
    all.push(name!);
    for (const store of db.objectStoreNames) {
      all.push(...await new Promise<string[]>((done) => { const ask = db.transaction(store).objectStore(store).getAll(); ask.onsuccess = () => done(ask.result.map((v) => JSON.stringify(v))); }));
    }
    db.close();
  }
  return all.join('\n');
}

let visits: { session: Session; store: NowStore }[];
async function visit(connect: Connect | null = null, tab?: OneTab) {
  visits = [];
  const begin = () => {
    const session = openSession();
    visits.push({ session, store: openNow(atRest(!!connect, session.mine(), session.waiting().length)) });
    return visits.at(-1)!;
  };
  const words = await loadWords('en');
  await act(async () => void render(<Visit begin={begin} connect={connect} practise={() => Promise.reject(Error('not in this test'))} words={words} tab={tab} />));
}
afterEach(async () => { cleanup(); await forgetBrowser([]); vi.restoreAllMocks(); });

it('takes away every entry, id, setting and database, and the page goes on as somebody new', async () => {
  const before = openSession();
  before.keepShop({ shopId: SHOP, guestCredential: 'x'.repeat(24), endsAt: '2099-01-05T18:00:00Z' });
  before.keepSample(ids[0]);
  before.remember(entry(ids[0], { taken: true }));
  before.remember(entry(ids[1]));
  before.wait(entry(ids[1]));
  before.keepSetting('theme', 'ledger');
  before.practice().remember(entry(ids[0], { values: { name: 'Bob Ray' } }));
  await chooseLanguage('de');
  localStorage.setItem('1994-sound', '{"level":7,"muted":false}');
  const book = await openKeep();
  await book.put({ n: 1, tries: 1, job: { id: ids[0], name: 'Bob Ray' } as never, view: { id: ids[0] } as never });
  const { deviceId } = before;
  const personal = ['Ann Lee', 'ANN LEE', 'Bob Ray', deviceId, before.practice().deviceId, SHOP, ...ids, 'ledger', 'phone.language', '1994-sound', '1994:practice'];
  const was = await everything();
  for (const word of personal) expect(was, 'the test can see it').toContain(word);

  await visit();
  await user.click(button('Forget everything on this browser'));
  expect(page.getByRole('group', { name: 'Forget everything here?' })).toRead('Never sent: 1');
  expect(document.activeElement).toBe(button('Keep it'));
  await user.click(await ripe('Forget everything'));

  await waitFor(() => expect(visits).toHaveLength(2));
  const now = await everything();
  for (const word of personal.filter((w) => w !== '1994:practice')) expect(now).not.toContain(word);
  expect(await indexedDB.databases()).toEqual([]);
  expect(openSession().deviceId).toBe(visits[1]!.session.deviceId);
  expect(visits[1]!.session.deviceId).not.toBe(deviceId);
  expect(document.querySelector('.ph-foot')).toRead('This browser has forgotten everything.');
  expect(document.querySelector('.last')).toBeNull();
  book.close();
});

it('a tab that slept while another one took over and forgot everything wakes up and may write nothing', async () => {
  // The browser gives the lock away, and the tab before it is asleep: it hears neither that nor what is written.
  const lock = (name: string) => ({ request: async (_: string, __: LockOptions, run: (lock: Lock) => Promise<void>) => run({ name } as Lock) }) as unknown as LockManager;
  const asleep = oneTab(undefined, lock('first'));
  expect(asleep.may()).toBe(true);
  const here = oneTab(undefined, lock('second'));
  openSession().remember(entry(ids[0], { taken: true }));
  await visit(null, here);
  await user.click(button('Forget everything on this browser'));
  await user.click(await ripe('Forget everything'));
  await waitFor(() => expect(visits).toHaveLength(2));
  expect([asleep.may(), here.may()]).toEqual([false, true]);
});

it('nothing goes before the second tap', async () => {
  openSession().remember(entry(ids[0], { taken: true }));
  await visit();
  await user.click(button('Forget everything on this browser'));
  expect(page.getByRole('group', { name: 'Forget everything here?' }).textContent).not.toMatch(/Never sent/);
  await user.click(button('Keep it'));
  expect(button('Forget everything on this browser')).toBe(document.activeElement);
  expect(visits[0]!.session.mine()).toHaveLength(1);
});

it('a send that was under way writes nothing back, and the next shop meets a new device', async () => {
  let answer = (): void => undefined;
  const server = cloud(new Promise<void>((done) => { answer = done; }));
  openSession().remember(entry(ids[0]));
  openSession().wait(entry(ids[0]));
  await visit(server.connect);
  await vi.waitFor(() => expect(server.sent).toHaveLength(1));
  const { deviceId } = visits[0]!.session;
  expect(server.sent[0]).toMatchObject({ id: ids[0], deviceId });
  expect(await everything()).toContain(ids[0]);

  await user.click(button('Forget everything on this browser'));
  await user.click(await ripe('Forget everything'));
  await waitFor(() => expect(visits).toHaveLength(2));
  await act(async () => { answer(); await new Promise((done) => { setTimeout(done, 50); }); });

  const now = await everything();
  for (const word of [ids[0], 'ANN LEE', deviceId]) expect(now).not.toContain(word);
  expect(visits[1]!.store.get().mine).toEqual([]);
  // The new visitor sends under the new id.
  await vi.waitFor(() => expect(server.opened()).toBe(2));
  await user.type(page.getByRole('textbox', { name: 'Name' }), 'Cy');
  await user.type(page.getByRole('textbox', { name: 'Postcode' }), '13010-000');
  await user.type(page.getByRole('textbox', { name: 'State' }), 'SP');
  await user.click(button('Save'));
  await vi.waitFor(() => expect(server.sent.at(-1)).toMatchObject({ values: { name: 'CY' } }));
  expect(server.sent.at(-1)!.deviceId).toBe(visits[1]!.session.deviceId);
});

it('another tab that is open forgets too, and does not write its memory back', async () => {
  openSession().remember(entry(ids[0]));
  await visit();
  expect(document.querySelector('.last')).toRead('Ann Lee');
  // The other tab: the browser tells this one that the whole store was emptied.
  localStorage.clear();
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: null })));
  expect(visits).toHaveLength(2);
  expect(document.querySelector('.last')).toBeNull();
  visits[0]!.session.remember(entry(ids[0]));
  expect(visits[0]!.session.wait(entry(ids[0]))).toBe(false);
  expect(await everything()).not.toContain('Ann Lee');
});

it('a 401 takes what the shop told, and the customer that is half typed waits for the same person. Somebody else does not see it', async () => {
  // A guest has no sign-in: the same person is this browser, and another one is who comes after "Forget everything".
  let answer = (): void => undefined;
  const { connect } = cloud(new Promise<void>((_, fail) => { answer = () => fail(Object.assign(Error('401'), { status: 401 })); }));
  openSession().remember(entry(ids[0]));
  openSession().wait(entry(ids[0]));
  await visit(connect);
  await user.type(page.getByRole('textbox', { name: 'Name' }), 'Half A Customer');
  await act(async () => { answer(); await new Promise((done) => { setTimeout(done, 20); }); });
  expect(visits[0]!.store.get()).toMatchObject({ link: 'ended', page: null, valuesShown: false });
  expect(page.getByRole('textbox', { name: 'Name' })).toHold('Half A Customer');
  expect(visits[0]!.session.mine().map((e) => e.id)).toEqual([ids[0]]);
  await user.click(button('Forget everything on this browser'));
  await user.click(await ripe('Forget everything'));
  await waitFor(() => expect(visits).toHaveLength(2));
  expect(page.getByRole('textbox', { name: 'Name' })).toHold('');
  expect(visits[1]!.session.mine()).toEqual([]);
  expect(await everything()).not.toContain('Half A Customer');
});
