// An entry that the machine no longer lists is read from the database. When that question gets no answer it is asked again.
import { act, cleanup, fireEvent, screen as page } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { snapshot } from '../../src/draft-assets/recorded';
import { maria, mine, openPage } from './open-page';

afterEach(() => { cleanup(); vi.useRealTimers(); });

it('a question that got no answer is asked again after a while, until there is one', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const read = vi.fn<() => Promise<boolean>>(async () => { throw Error('no network'); });
  const { hear } = await openPage({ entries: [mine(maria, { taken: true })], line: { read } });
  await hear(snapshot([]));
  vi.useFakeTimers();
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { fireEvent.click(page.getAllByRole('button', { name: /Sample, Maria/ })[0]!); });
  expect(read).toHaveBeenCalledTimes(1);
  await pass(9000);
  expect(read).toHaveBeenCalledTimes(2);
  read.mockImplementation(async () => true);
  await pass(9000);
  expect(read).toHaveBeenCalledTimes(3);
  await pass(60000);
  expect(read).toHaveBeenCalledTimes(3);
});
