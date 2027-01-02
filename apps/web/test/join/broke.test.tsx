// The page of an invitation breaks while it is drawn. The invitation is only in the memory of this page, so loading the page again would lose it.
import { screen } from '@testing-library/react';
import { act } from 'react';
import { expect, it, vi } from 'vitest';

const breaks = vi.hoisted(() => ({ now: true }));
vi.mock('../../src/join/Join', () => ({ Join: ({ invitation }: { invitation: string }) => { if (breaks.now) throw Error('broken on purpose'); return <p>{`asks about ${invitation}`}</p>; } }));

it('says it, and the button draws the page again with the same invitation, which is written down nowhere', async () => {
  const TOKEN = 'an-invitation-of-somebody';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  document.body.innerHTML = '<div id="root"></div>';
  history.replaceState(null, '', `/join#${TOKEN}`);
  await import('../../src/join/main');
  await vi.waitFor(async () => { await act(async () => undefined); expect(screen.getByRole('alert')).toBeTruthy(); });
  expect(screen.getByRole('alert').textContent).toBe('That did not work. Please try again.');
  expect(location.href + JSON.stringify([{ ...localStorage }, { ...sessionStorage }]) + document.body.innerHTML).not.toContain(TOKEN);
  breaks.now = false;
  await act(async () => { screen.getByRole('button', { name: 'Load it again' }).click(); });
  expect(document.body.textContent).toBe(`asks about ${TOKEN}`);
});
