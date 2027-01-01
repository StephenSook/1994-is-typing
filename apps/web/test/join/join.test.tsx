import { render, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { GuestShop } from '@1994/contract';
import { isGone, takeInvitation } from '../../src/join/invitation';
import { Join } from '../../src/join/Join';
import { loadWords } from '../../src/words';

const shop: GuestShop = { shopId: '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', guestCredential: 'x'.repeat(24), endsAt: '2099-01-05T18:00:00Z' };
const TOKEN = 'an-invitation-of-somebody';

async function open({ lasting = true, room = true, free = true, answer = async () => shop }: { lasting?: boolean; room?: boolean; free?: boolean; answer?: () => Promise<GuestShop> } = {}) {
  const ask = vi.fn(answer);
  const onIn = vi.fn();
  const session = { shop: () => null, unsent: () => ({ never: 0, unknown: 0, refused: 0 }), lasting, join: vi.fn(() => room) };
  render(<Join words={await loadWords('en')} invitation={TOKEN} session={session} begin={async () => free} ask={ask} onIn={onIn} />);
  return { ask, onIn, session };
}
const tap = () => userEvent.click(page.getByRole('button'));
const title = () => page.getByRole('heading').textContent;

it('takes the invitation out of the address before anything else, also one that is no good', () => {
  const past = { replaceState: vi.fn() };
  const take = (hash: string) => takeInvitation({ hash, pathname: '/join' }, past);
  expect(take(`#${TOKEN}`)).toBe(TOKEN);
  expect(past.replaceState).toHaveBeenLastCalledWith(null, '', '/join');
  expect([take('#short'), take(`#${'a'.repeat(201)}`), take(`#${TOKEN}<b>`)]).toEqual([null, null, null]);
  expect(past.replaceState).toHaveBeenCalledTimes(4);
  expect(take('')).toBeNull();
  expect(past.replaceState).toHaveBeenCalledTimes(4);
});

it('a fault of ours is never called a dead invitation', () => {
  for (const [status, code] of [[400, 'P0001'], [404, 'P0002'], [410, undefined], [403, 'P0001']] as const) expect(isGone({ status, code }), `${status} ${code}`).toBe(true);
  // The call is missing, not allowed, away, too busy, or its answer cannot be read.
  for (const [status, code] of [[404, 'PGRST202'], [403, '42501'], [404, '42883'], [401, 'PGRST301'], [503, undefined], [429, undefined], [0, undefined]] as const) expect(isGone({ status, code }), `${status} ${code}`).toBe(false);
  expect(isGone(new TypeError('Failed to fetch'))).toBe(false);
});

it('asks once, also after two quick taps', async () => {
  const { ask, onIn, session } = await open({ answer: () => new Promise(() => undefined) });
  expect(ask).not.toHaveBeenCalled();
  await userEvent.dblClick(page.getByRole('button'));
  expect(ask.mock.calls).toEqual([[TOKEN]]);
  expect(page.getByRole('button')).toHaveProperty('disabled', true);
  expect([session.join, onIn].map((f) => f.mock.calls.length)).toEqual([0, 0]);
});

it('goes on only when the browser really kept the shop', async () => {
  const { onIn } = await open({ room: false });
  await tap();
  await waitFor(() => expect(title()).toBe('This phone has no room to keep it.'));
  expect(onIn).not.toHaveBeenCalled();
});

it('a browser without room for a shop does not use the invitation up', async () => {
  const { ask, onIn } = await open({ free: false });
  await tap();
  await waitFor(() => expect(title()).toBe('This phone has no room to keep it.'));
  expect([ask, onIn].map((f) => f.mock.calls.length)).toEqual([0, 0]);
});

it('a window that forgets everything does not use the invitation up', async () => {
  const { ask } = await open({ lasting: false });
  expect(title()).toBe('This browser does not let us keep anything.');
  expect(page.queryByRole('button')).toBeNull();
  expect(ask).not.toHaveBeenCalled();
});
