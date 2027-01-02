// An entry that no shop has holds a customer's name. It stays in this browser where the person can see it, until that person throws it away.
import { act, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { openOutbox } from '../../src/phone/outbox';
import { add } from '../phone/recorded';
import { ID, maria, mine, openPage } from './open-page';
import { rows } from './real-line';
import { ripe } from './ripe';

const user = userEvent.setup();
/** The recorded machine speaks for A, so what is told of a shop that is over is told of C. */
const C = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e04';
const [A, B, OTHER] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e03'];
const button = (name: string) => page.getByRole('button', { name });
const last = () => page.getAllByRole('button', { name: /Sample|Nobody/ });

/** Two entries wait in the line to shop A. That shop ended, and the page is in shop B. */
async function open(more: Partial<Parameters<typeof mine>[1]> = {}, old = A) {
  const line = await openOutbox({ shopId: old, online: false, send: () => Promise.reject(Error('offline')), readJob: () => Promise.reject(Error('offline')) });
  for (const [id, name] of [[ID, 'SAMPLE, MARIA'], [OTHER, 'NOBODY, NED']] as const) await line.enqueue({ ...add, id, shopId: old, values: { name } } as typeof add);
  line.close();
  const all = await openPage({ now: { shopId: B }, entries: [mine(maria, { shopId: old, ...more }), mine({ ...maria, name: 'Nobody, Ned' }, { id: OTHER, shopId: old })] });
  all.session.keepOutbox(old);
  all.session.wait(all.session.mine().find((e) => e.id === ID)!);
  return all;
}

it.each([['it never left', {}, 'Not typed in'], ['nobody knows', { tried: true }, 'Could not tell']] as const)('one entry is thrown away on purpose: %s', async (_, more, title) => {
  const { session, store, line } = await open(more);
  await user.click(last().find((b) => /Maria/.test(b.textContent!))!);
  expect(document.querySelector('.answer-say')).toRead(new RegExp(`^${title}`));
  await user.click(button('Delete'));
  // One tap is a question. "Keep it" changes nothing.
  await user.click(button('Keep it'));
  expect(session.mine()).toHaveLength(2);
  await user.click(button('Delete'));
  await user.click(await ripe('Delete'));
  await waitFor(() => expect(last().map((b) => b.textContent)).toEqual([expect.stringContaining('Nobody, Ned')]));
  expect([session.mine(), session.waiting(), store.get().mine].map((all) => all.filter((e) => e.id === ID))).toEqual([[], [], []]);
  const left = await rows(A);
  expect(left).toContain('NOBODY, NED');
  expect(left).not.toMatch(/MARIA/i);
  expect(left).not.toContain(ID);
  expect(line.send).not.toHaveBeenCalled();
});

it.each([
  ['is still waiting', { state: 'waiting' }, 'Could not tell', 'Put it in the new shop'],
  ['was set aside', { state: 'set_aside', reason: 'computer_lost' }, '', 'Put it in the new shop'],
  ['may be there', { state: 'unsure', reason: 'computer_lost' }, 'Could not tell', 'Put it in the new shop'],
  ['was refused', { state: 'refused', reason: 'not_found' }, '', 'Put it in the new shop'],
  ['is saved without a proof', { state: 'saved' }, 'Could not tell', 'Put it in the new shop'],
] as const)('an entry of a shop that is over can always be thrown away, and asks no shop that is over: %s', async (_, heard, title, way) => {
  const { session, line } = await open({ tried: true, taken: true, heard: { version: 2, ...heard } }, C);
  await user.click(last().find((b) => /Maria/.test(b.textContent!))!);
  if (title) expect(document.querySelector('.answer-say')).toRead(new RegExp(`^${title}`));
  expect(button(way)).toBeTruthy();
  expect(page.queryByRole('button', { name: 'Try again' })).toBeNull();
  await user.click(button('Delete'));
  await user.click(await ripe('Delete'));
  await waitFor(() => expect(session.mine().map((e) => e.id)).toEqual([OTHER]));
  expect(line.send).not.toHaveBeenCalled();
});

it('what is surely saved in a shop that is over has no Delete: it goes by itself', async () => {
  await open({ tried: true, taken: true, heard: { version: 2, state: 'saved', on: { at: 1 } } }, C);
  await user.click(last().find((b) => /Maria/.test(b.textContent!))!);
  expect(page.queryByRole('button', { name: 'Delete' })).toBeNull();
});

it('an entry goes from the line of its old shop too when its words are kept again', async () => {
  const { session } = await open();
  await user.click(last().find((b) => /Maria/.test(b.textContent!))!);
  await user.click(button('Put it in the new shop'));
  expect(await rows(A)).toContain(ID);
  await user.click(button('Save'));
  await waitFor(() => expect(session.mine().map((e) => e.id)).not.toContain(ID));
  expect(await rows(A)).not.toContain(ID);
});

it('when the line of the old shop cannot be emptied, the entry stays in the list and the page says so', async () => {
  const { session } = await open();
  await user.click(last().find((b) => /Maria/.test(b.textContent!))!);
  const real = IDBCursor.prototype.delete;
  IDBCursor.prototype.delete = () => { throw new DOMException('no', 'UnknownError'); };
  try {
    await user.click(button('Delete'));
    await user.click(await ripe('Delete'));
    await waitFor(() => expect(page.getByText('That did not work. Please try again.')).toBeSeen());
  } finally { IDBCursor.prototype.delete = real; }
  expect(session.mine().map((e) => e.id)).toContain(ID);
});

it('an entry that the shop has, or that is on its way, cannot be thrown away', async () => {
  const { store } = await openPage({ now: { shopId: B }, entries: [mine(maria, { shopId: B, tried: true })] });
  await user.click(last()[0]!);
  expect(page.queryByRole('button', { name: 'Delete' })).toBeNull();
  await act(async () => store.set({ mine: [mine(maria, { shopId: B, taken: true })] }));
  expect(page.queryByRole('button', { name: 'Delete' })).toBeNull();
});

it('everything that this browser keeps of a customer can be seen in the list, and what has no sure end is in the question of "Forget everything"', async () => {
  const id = (n: number) => `5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9f0${n}`;
  const names = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((n) => `Sample, ${n}`);
  // Five and Six are the oldest. Six was never sent, and nobody looked at it.
  await openPage({ now: { shopId: B }, entries: names.map((name, n) => mine({ ...maria, name }, { id: id(n), ...(n === 5 ? { shopId: A } : { shopId: B, taken: true }) })).reverse() });
  const seen = () => page.getAllByRole('button', { name: /^Sample/ }).map((b) => b.querySelector('bdi')!.textContent);
  expect(seen()).toEqual([names[0], names[1], names[2], names[5]]);
  await user.click(page.getByRole('button', { name: 'More 2' }));
  expect(seen()).toEqual(names);
  await user.click(button('Forget everything on this browser'));
  expect(page.getByText('Never sent: 1. Could not tell: 5')).toBeSeen();
});
