import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { PracticeOffer } from '../../src/local/PracticeOffer';

test('the button names the size, and only a tap starts it', async () => {
  const onStart = vi.fn();
  render(<PracticeOffer onStart={onStart} onNewBook={vi.fn()} />);
  expect(screen.getByRole('heading').textContent).toBe('Practice copy in your browser');
  const button = screen.getByRole('button', { name: /^Start practice, \d\.\d MB$/ });
  expect(onStart).not.toHaveBeenCalled();
  await userEvent.click(button);
  expect(onStart).toHaveBeenCalledOnce();
});

test('a damaged book is only thrown away by its own button', async () => {
  const [onStart, onNewBook] = [vi.fn(), vi.fn()];
  render(<PracticeOffer problem="damaged" onStart={onStart} onNewBook={onNewBook} />);
  await userEvent.click(screen.getByRole('button', { name: 'Start a new book' }));
  expect(onNewBook).toHaveBeenCalledOnce();
  expect(onStart).not.toHaveBeenCalled();
});
