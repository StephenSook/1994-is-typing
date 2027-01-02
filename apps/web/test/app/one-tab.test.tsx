// One tab of this browser works. The others know nothing of the shop, send nothing and write nothing, also one that was asleep while another took over.
import { open as question } from '../../src/desk/history/asked';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { Visit } from '../../src/app/Visit';
import { LetGo, atRest, openNow } from '../../src/app/now';
import { oneTab } from '../../src/app/oneTab';
import { initial } from '../../src/phone/page';
import { openSession } from '../../src/session';
import { loadWords } from '../../src/words';
import { storeOn } from '../map-store';
import { ID, mine } from './open-page';
import { LATER, phone, waitingJob } from './real-line';
import { browser, lockManager, settle, written, type Tab } from './tabs';

beforeAll(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
const open: Tab[] = [];
afterEach(() => { for (const tab of open.splice(0)) tab.close(); });
const two = async (locks?: LockManager | null) => {
  const all = locks === null ? browser(undefined as never) : browser(locks);
  const a = await all.open();
  const b = await all.open();
  open.push(a, b);
  return { ...all, a, b };
};
const works = (...tabs: Tab[]) => tabs.map(({ now }) => now.get().working);
const THEIRS = { shopId: '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02', guestCredential: 'y'.repeat(24), endsAt: LATER };

it('the second tab asks for no shop and no door, and "Use it here" turns the two around', async () => {
  const { a, b, opened, calls } = await two();
  expect(works(a, b)).toEqual([true, false]);
  expect([opened.length, b.now.get().shopId, b.now.get().page]).toEqual([1, undefined, null]);
  await a.save(mine(undefined, { shopId: opened[0] }));
  await settle();
  expect(a.now.get().page!.jobs.has(ID)).toBe(true);
  await act(async () => b.one.take());
  await settle();
  expect(works(a, b)).toEqual([false, true]);
  // The one that lost it holds nothing of the shop, and the other one has the entry.
  expect([a.now.get().valuesShown, a.now.get().page]).toEqual([false, null]);
  expect(b.now.get().mine.map((e) => e.id)).toEqual([ID]);
  expect([opened.length, b.now.get().shopId]).toEqual([1, opened[0]]);
  // Nothing goes out of the quiet one, whatever is tapped there.
  const before = calls.length;
  await expect(a.line().then((l) => l.find('customer', 'ann'))).rejects.toThrow(LetGo);
  a.session.remember(mine(undefined, { id: crypto.randomUUID() }));
  expect([calls.length, b.session.mine().length]).toEqual([before, 1]);
});

it('two tabs with the same refused entry: only one of them can send its words again', async () => {
  const { a, b, opened, sentTo } = await two();
  await a.save(mine(undefined, { shopId: opened[0] }));
  const again = (id: string) => mine(undefined, { id, shopId: opened[0], kin: ID });
  await act(async () => b.one.take());
  await settle();
  const [one, other] = [crypto.randomUUID(), crypto.randomUUID()];
  await a.save(again(one)).catch(() => undefined);
  await b.save(again(other));
  await settle();
  expect(sentTo().map((job) => job.id)).toEqual([ID, other]);
  expect(b.session.mine().map((e) => e.id)).toEqual([other, ID]);
});

it.each(['with locks', 'without locks'])('a tab that was asleep while another one went to another shop sends nothing when it wakes up: %s', async (how) => {
  const all = browser(how === 'with locks' ? (lockManager() as never) : (null as never));
  const a = await all.open();
  await vi.waitFor(() => expect(all.opened).toHaveLength(1));
  const line = await a.line();
  a.now.set({ page: { ...initial(all.opened[0]!), needSnapshot: false } });
  const cut = question(a.now.get(), 'cut', 'now')!;
  // No word of the browser reaches it. Only the note of the other tab is there.
  const b = openSession(() => all.store);
  b.join(THEIRS);
  all.all.set('1994:works', 'somebody else');
  const before = all.calls.length;
  const entry = mine(undefined, { shopId: all.opened[0] });
  await expect(line.cut(cut)).resolves.toBeUndefined();
  await line.send(entry).catch(() => undefined);
  await expect(line.takeKeyboard()).rejects.toBeTruthy();
  await settle();
  expect(all.calls).toHaveLength(before);
  expect(b.mine()).toEqual([]);
  expect(works(a)).toEqual([false]);
  a.close();
});

it('an answer that was on its way when the tab was left goes nowhere', async () => {
  const { a, b, opened, database } = await two();
  let give: (() => void) | undefined;
  database.add_job = (job) => new Promise((done) => { give ??= () => done(waitingJob(job)); });
  void a.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(give).toBeTruthy());
  await act(async () => b.one.take());
  await settle();
  const before = JSON.stringify(b.session.mine());
  await act(async () => give!());
  await settle();
  expect(a.now.get().page?.jobs.size ?? 0).toBe(0);
  expect(JSON.stringify(b.session.mine())).toBe(before);
});

it('without locks the tab that came last works, and the others hear of it', async () => {
  const all = browser(null as never);
  const a = await all.open();
  const b = await all.open();
  open.push(a, b);
  await written();
  expect(works(a, b)).toEqual([false, true]);
  await act(async () => a.one.take());
  await written();
  expect(works(a, b)).toEqual([true, false]);
});

it('a closed tab leaves the lock, and one that is looked at again takes it by itself', async () => {
  const locks = lockManager();
  const store = storeOn(new Map()) as Storage;
  const [a, b] = [oneTab(() => store, locks as never), oneTab(() => store, locks as never)];
  await settle();
  expect([a.may(), b.may()]).toEqual([true, false]);
  // Every tab of this test hears it. The one that has the lock gives it back, and then the page is shown again.
  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  await settle();
  expect([a.may(), b.may(), locks.free()]).toEqual([false, false, true]);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect([a.may(), b.may()].filter(Boolean)).toHaveLength(1);
});

it('a browser that keeps nothing, or is full, still has one tab that works', async () => {
  const closed = () => { throw new DOMException('no', 'SecurityError'); };
  const alone = oneTab(closed, lockManager() as never);
  await settle();
  expect(alone.may()).toBe(true);
  const kept = new Map<string, string>();
  const locks = lockManager();
  const a = oneTab(() => storeOn(kept) as Storage, locks as never);
  await settle();
  const b = oneTab(() => storeOn(kept, { setItem: () => { throw new DOMException('no room', 'QuotaExceededError'); } }) as Storage, locks as never);
  await settle();
  b.take();
  await settle();
  expect([a.may(), b.may()]).toEqual([false, true]);
});

it('the other tab shows one line and one button, and the button brings the page', async () => {
  const words = await loadWords('en');
  const locks = lockManager();
  const store = storeOn(new Map()) as Storage;
  oneTab(() => store, locks as never);
  const tab = oneTab(() => store, locks as never);
  await settle();
  const session = openSession(() => store, Date.now, undefined, '1994', { over: false, may: tab.may });
  render(<Visit begin={() => ({ session, store: openNow(atRest(true, [], 0)) })} connect={null} practise={() => Promise.reject(Error('no'))} words={words} tab={tab} />);
  await settle();
  expect(screen.getByRole('main').textContent).toBe('Open in another tabUse it here');
  expect(screen.queryByRole('textbox')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Use it here' }));
  expect(await screen.findByRole('textbox', { name: 'Name' })).toBeTruthy();
});

it('a line that was closed writes nothing more about the entries that come after the one that was on its way', async () => {
  const all = phone();
  const before = openSession(() => all.store);
  const ids = ['5fa9664a-42b8-4e89-b572-3596e1c9ced1', '5fa9664a-42b8-4e89-b572-3596e1c9ced2'];
  for (const id of ids) { const entry = mine(undefined, { id }); before.remember(entry); before.wait(entry); }
  const close = vi.fn();
  const page = all.open();
  // It is closed between the note about the first entry and the one about the second.
  const mark = page.session.mark.bind(page.session);
  page.session.mark = (id, more) => { const did = mark(id, more); if (more.shopId && !close.mock.calls.length) { close(); page.line.close(); } return did; };
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done, 50));
  expect(page.session.mine().filter((e) => e.shopId)).toHaveLength(1);
});

it('a question from before the tab went quiet confirms nothing and brings nothing in, also when the same tab works again in the same shop', async () => {
  const { a, b, opened, database } = await two();
  await a.save(mine(undefined, { shopId: opened[0] }));
  await settle();
  let give!: (job: unknown) => void;
  database.read_job = () => new Promise((done) => { give = done; });
  void a.line().then((l) => l.read(ID)).catch(() => undefined);
  await settle();
  const old = give;
  database.read_job = async () => { throw { status: 503 }; };
  await act(async () => b.one.take());
  await settle();
  await act(async () => a.one.take());
  await settle();
  expect([a.now.get().working, a.now.get().shopId]).toEqual([true, opened[0]]);
  const before = a.now.get();
  expect(before.valuesShown).toBe(false);
  await act(async () => old({ ...waitingJob({ id: ID, kind: 'add' }), state: 'refused', stateVersion: 9, queuePosition: undefined }));
  await settle();
  expect(a.now.get().valuesShown).toBe(false);
  expect(a.now.get().page?.jobs.get(ID)?.stateVersion).toBe(before.page?.jobs.get(ID)?.stateVersion);
});

it('what the other tab heard counts: a proof that it took away does not come back with the tab that had it', async () => {
  const { a, b, opened, database } = await two();
  const proof = (tab: Tab) => [tab.session.mine()[0]!.heard?.on, tab.now.get().page?.proofs.get(ID)].map((on) => typeof on);
  await a.save(mine(undefined, { shopId: opened[0] }));
  database.read_job = async () => ({ ...waitingJob({ id: ID, kind: 'add' }), state: 'undone', stateVersion: 5, queuePosition: undefined });
  await act(async () => void await (await a.line()).read(ID));
  await settle();
  expect(proof(a)).toEqual(['object', 'object']);
  await act(async () => b.one.take());
  await settle();
  database.read_job = async () => null as never;
  await act(async () => void await (await b.line()).read(ID).catch(() => undefined));
  await settle();
  expect(proof(b)).toEqual(['undefined', 'undefined']);
  database.read_job = async () => { throw { status: 503 }; };
  await act(async () => a.one.take());
  await settle();
  expect(a.now.get().working).toBe(true);
  expect(proof(a)).toEqual(['undefined', 'undefined']);
});
