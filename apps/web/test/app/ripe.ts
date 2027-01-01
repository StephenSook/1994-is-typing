// A question takes an answer only when it stood there long enough to be read.
import { screen as page, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import { plain } from '../look/see';

/** The button of a question, as soon as it takes an answer. */
export async function ripe(name: string) {
  const button = () => page.getByRole('button', { name: (x) => plain(x) === name });
  await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'), { timeout: 3000 });
  return button();
}
