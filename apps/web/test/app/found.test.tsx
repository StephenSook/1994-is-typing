// What the random stories of test/whole found, told once more by hand.
import { act, screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { statusOf } from '../../src/app/usePhone';
import { sccv } from '../../src/app/programs/sccv';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { ID, maria, mine, openPage } from './open-page';
import { LATER, phone, waitingJob } from './real-line';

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
  window.dispatchEvent(new StorageEvent('storage', { key: '1994:mine' }));
  expect(two.now.get().mine[0]).toMatchObject({ id: ID, tried: true });
  // The browser goes to another shop, and an entry is written there. This page has not heard of the shop yet.
  two.session.join(ticket(B));
  two.session.remember(mine(undefined, { id: '7fa9664a-42b8-4e89-b572-3596e1c9cede', shopId: B }));
  window.dispatchEvent(new StorageEvent('storage', { key: '1994:mine' }));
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
  const preview = { previewId: A, targetJobId: ID, expectedHead: 1, gone: [], laterJobs: 0, endsAt: LATER };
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
  expect(page.getByText('This browser has left that shop.')).toBeSeen();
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
