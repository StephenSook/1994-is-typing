// The page of /learn breaks while it is drawn. The run is over then, so the old computers stop too, and the page says both.
import { screen } from '@testing-library/react';
import { act } from 'react';
import { expect, it, vi } from 'vitest';

const end = vi.hoisted(() => vi.fn());
vi.mock('../../src/learn/session', () => ({ howMany: () => 1, Session: class { start() { /* no computers here */ } hide() { /* none */ } end = end; } }));
vi.mock('../../src/learn/Page', () => ({ Page: () => { throw Error('broken on purpose'); } }));

it('says that nothing was learned, stops the run, and offers to load the page again', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...location, href: location.href, reload });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() { /* no lamp here */ } }));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  document.body.innerHTML = '<div id="root"></div>';
  await import('../../src/learn/main');
  await vi.waitFor(async () => { await act(async () => undefined); expect(screen.getByRole('alert')).toBeTruthy(); });
  expect(screen.getByRole('alert').textContent).toBe('Not learned That did not work. Please try again.');
  expect(end).toHaveBeenCalled();
  screen.getByRole('button', { name: 'Load it again' }).click();
  expect(reload).toHaveBeenCalledOnce();
});
