import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { PracticeOffer, type PracticeOfferProps } from '../../src/local/PracticeOffer';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { ripe } from '../app/ripe';

async function offer(props: Partial<PracticeOfferProps> = {}) {
  const onStart = vi.fn();
  render(<WordsContext value={await loadWords('en')}><PracticeOffer why="No computer is free." onStart={onStart} {...props} /></WordsContext>);
  return onStart;
}

test('the button names the size, and only a tap starts it', async () => {
  const onStart = await offer();
  expect(screen.getByRole('heading').textContent).toBe('No computer is free.');
  const button = screen.getByRole('button', { name: /^Start practice, \d(\.\d)? MB$/ });
  expect(onStart).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(onStart).toHaveBeenCalledExactlyOnceWith(false);
});

test.each(['damaged', 'full'] as const)('%s: only its own button throws the old book away', async (problem) => {
  const onStart = await offer({ problem });
  await userEvent.click(await ripe('Start a new book'));
  expect(onStart).toHaveBeenCalledExactlyOnceWith(true);
});

test('open in another tab: the button says what it does, and the book stays', async () => {
  const onStart = await offer({ problem: 'open_elsewhere' });
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Use it here' }));
  expect(onStart).toHaveBeenCalledExactlyOnceWith(false);
});

test.each(['closed', 'broken'] as const)('%s: a new try keeps the book', async (problem) => {
  const onStart = await offer({ problem });
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onStart).toHaveBeenCalledExactlyOnceWith(false);
});
