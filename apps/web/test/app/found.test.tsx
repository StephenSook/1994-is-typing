// What the random stories of test/whole found, told once more by hand.
import { act, screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { statusOf } from '../../src/app/usePhone';
import { sccv } from '../../src/app/programs/sccv';
import { snapshot } from '../../src/draft-assets/recorded';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { ID, maria, mine, openPage } from './open-page';
import { LATER, phone, table, waitingJob } from './real-line';

const user = userEvent.setup();
const words = await loadWords('en');
const [A, B] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02'];
const button = (name: string) => page.getByRole('button', { name });
const field = (name: string) => page.getByRole('textbox', { name });
const ticket = (shopId: string) => ({ shopId, guestCredential: 'x'.repeat(24), endsAt: LATER });

it('an entry that is on its way does not wait on this phone, however long the answer takes', async () => {
  const { open, opened, database } = phone();
  const tab = open();
  await tab.is('busy');
  database.add_job = () => new Promise(() => undefined);
  void tab.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(tab.now.get().mine[0]?.tried).toBe(true));
  expect(tab.now.get().waiting).toBe(0);
  expect(statusOf(tab.now.get(), ID, words, sccv).key).not.toBe('waiting_on_phone');
  tab.line.close();
});

it('one page hears from the other what became of an entry, and shows none of another shop', async () => {
  const { open, sentTo } = phone();
  const [one, two] = [open(), open()];
  await Promise.all([one.is('busy'), two.is('busy')]);
  await one.save(mine(undefined, { shopId: one.now.get().shopId }));
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  window.dispatchEvent(new StorageEvent('storage', { key: `1994:mine:${ID}` }));
  expect(two.now.get().mine[0]).toMatchObject({ id: ID, tried: true });
  // The browser goes to another shop, and an entry is written there. This page has not heard of the shop yet.
  two.session.join(ticket(B));
  two.session.remember(mine(undefined, { id: '7fa9664a-42b8-4e89-b572-3596e1c9cede', shopId: B }));
  window.dispatchEvent(new StorageEvent('storage', { key: `1994:mine:${ID}` }));
  expect(one.now.get().mine.map((m) => m.shopId)).not.toContain(B);
  expect(one.now.get().waiting).toBe(0);
  one.line.close(); two.line.close();
});

it('two taps on Undo are one wish while the first one is on its way', async () => {
  const { open, opened, others, calls, database } = phone();
  const tab = open();
  await tab.is('busy');
  tab.session.remember(mine(undefined, { shopId: opened[0], taken: true }));
  others.request_undo = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'undo' });
  database.read_job = async (id) => waitingJob({ id, kind: 'undo' });
  const preview = { previewId: A, targetJobId: ID, expectedHead: 0, gone: [], laterJobs: 0, endsAt: LATER };
  await tab.line.undo(preview);
  await tab.line.undo(preview);
  expect(calls.filter(([name]) => name === 'request_undo')).toHaveLength(1);
  // When that one is over, the next tap is a new wish.
  database.read_job = async (id) => ({ id, kind: 'undo', state: 'conflict', stateVersion: 4 });
  await tab.line.undo(preview);
  expect(calls.filter(([name]) => name === 'request_undo')).toHaveLength(2);
  tab.line.close();
});

it('refused words that are being changed do not follow the browser into another shop', async () => {
  const { line, store, session } = await openPage({ now: { shopId: A }, entries: [mine(maria, { shopId: A, refused: true })] });
  await user.click(button('More'));
  await user.click(page.getByRole('button', { name: /Sample, Maria/ }));
  await user.click(button('Change it'));
  session.join(ticket(B));
  await act(async () => store.set({ shopId: B }));
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  expect(page.getByText('These words were not written for this shop.')).toBeSeen();
});

it('words that were written before there was a shop do not go to the shop of other people unasked', async () => {
  const { line, session } = await openPage({ now: { shop: false }, on: false });
  for (const [box, text] of [['Name', 'Ann'], ['Postcode', '13010-000'], ['State', 'SP']] as const) await user.type(field(box), text);
  // Another tab takes an invitation. This one is still looking for its shop.
  session.join(ticket(B));
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  expect(session.mine()).toEqual([]);
  await user.click(button('Put it in the new shop'));
  await user.click(button('Save'));
  expect((line.send.mock.calls[0]![0] as Mine).shopId).toBe(B);
});

it('an entry that went away with its shop leaves an empty form, and its number is not used again', async () => {
  const { line, store, session } = await openPage({ now: { shopId: A } });
  const fill = async (name: string) => { for (const [box, text] of [['Name', name], ['Postcode', '13010-000'], ['State', 'SP']] as const) { await user.clear(field(box)); await user.type(field(box), text); } };
  await fill('Ann');
  await user.click(button('Save'));
  const first = line.send.mock.calls[0]![0] as Mine;
  session.mark(first.id, { taken: true });
  session.join(ticket(B));
  await act(async () => store.set({ mine: session.mine(), shopId: B }));
  expect(field('Name')).toHold('');
  await fill('Bob');
  await user.click(button('Save'));
  expect((line.send.mock.calls[1]![0] as Mine).id).not.toBe(first.id);
});

it('an undo that was already done when the second tap came is not asked for again', async () => {
  const { open, opened, others, calls, database } = phone();
  const tab = open();
  await tab.is('busy');
  tab.session.remember(mine(undefined, { shopId: opened[0], taken: true }));
  others.request_undo = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'undo' });
  const preview = { previewId: A, targetJobId: ID, expectedHead: 0, gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 23, key: '23', before: null, after: {}, beforeBytes: null, afterBytes: null }], laterJobs: 0, endsAt: LATER };
  await tab.line.undo(preview);
  // It is done, and this page has not heard so yet.
  database.read_job = async (id) => ({ id, kind: 'undo', state: 'saved', stateVersion: 4, receipt: { jobId: id, place: 'cloud', kind: 'undo', rev: 2, device: 'phone', ms: 5, hidden: false, file: 'CVBCLIEN.DBF', targetJobId: ID, goneRowKey: '23', rowsBefore: 23, rowsAfter: 22, laterJobsSame: true, fields: [] } });
  await tab.line.undo(preview);
  expect(calls.filter(([name]) => name === 'request_undo')).toHaveLength(1);
  tab.line.close();
});

it('a change that was kept over another one and never arrived stays in the list and says so', async () => {
  const { open, opened, others, database } = phone({ computer: true });
  const tab = open();
  // The shop has a receipt of the change that somebody else made in between, so it is still the same record.
  const theirs = crypto.randomUUID();
  await tab.hear(table([{ id: theirs, kind: 'edit', state: 'saved', stateVersion: 4, receipt: { jobId: theirs, place: 'cloud', kind: 'edit', rev: 3, device: 'phone', ms: 1, fields: [], hidden: true, changedRowKey: '7' } }], 3));
  const row = { key: '7', rowVersion: 2, seenHash: 'a'.repeat(64) };
  const old = mine(undefined, { shopId: opened[0], kind: 'edit', row, taken: true });
  tab.session.remember(old);
  others.find_records = async () => [{ rev: 3, formId: 'customer', key: '7', rowVersion: 3, hash: 'b'.repeat(64), copy: 'b'.repeat(64), values: { name: 'ANN' } }];
  others.keep_mine = async () => { throw { status: 503 }; };
  await tab.line.keepMine(old).catch(() => undefined);
  const kept = tab.now.get().mine.find((m) => m.of === ID)!;
  expect(statusOf(tab.now.get(), kept.id, words, sccv).key).toBe('refreshing');
  database.read_job = async () => null;
  await tab.line.ask(kept.id);
  expect(tab.now.get().mine.map((m) => m.id)).toContain(kept.id);
  expect(statusOf(tab.now.get(), kept.id, words, sccv).key).toBe('dropped');
  tab.line.close();
});

it('a refused entry that turns up in the shop after all is not called refused any longer', async () => {
  const { open, database } = phone({ computer: true });
  database.add_job = async () => { throw { code: 'P0001', status: 400 }; };
  const tab = open();
  await tab.is('opening');
  await tab.save(mine(undefined, { shopId: tab.now.get().shopId }));
  await vi.waitFor(() => expect(statusOf(tab.now.get(), ID, words, sccv).key).toBe('dropped'));
  // An earlier send of the same number was only slow.
  const job = waitingJob({ id: ID, kind: 'add' });
  database.read_job = async () => job;
  await tab.hear({ ...snapshot(), jobs: [job] } as never);
  await vi.waitFor(() => expect(statusOf(tab.now.get(), ID, words, sccv).key).toBe('waiting'));
  expect(tab.now.get().mine[0]?.refused).toBeUndefined();
  tab.line.close();
});

it('a page that goes to the next shop does not call an open entry of the one before refused', async () => {
  const { open, opened, database } = phone();
  const tab = open();
  await tab.is('busy');
  tab.line.close();
  tab.session.wait(mine(undefined, { shopId: opened[0] }));
  tab.session.remember(mine(undefined, { shopId: opened[0] }));
  // It goes out, and its answer takes so long that the shop ends and the person takes the next one.
  let answer!: () => void;
  database.add_job = (job) => new Promise((done) => { answer = () => done(waitingJob(job)); });
  const next = open();
  await vi.waitFor(() => expect(answer).toBeTruthy());
  await next.end();
  next.line.again();
  await vi.waitFor(() => expect(opened).toHaveLength(2));
  await next.is('busy');
  answer();
  await new Promise((done) => { setTimeout(done, 50); });
  expect(statusOf(next.now.get(), ID, words, sccv).key).toBe('unknown');
  expect(next.session.unsent()).toEqual({ never: 0, unknown: 1, refused: 0 });
  next.line.close();
});
