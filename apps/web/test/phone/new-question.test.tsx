// A tap that comes between the drawing of a question and everything that runs after it.
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { expect, it, vi } from 'vitest';
import type { PhoneModel } from '../../src/app/usePhone';
import { Ask } from '../../src/phone/view/Ask';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

it('the second question takes the place of the first, and the tap is faster than every effect of the page', async () => {
  const choose = vi.fn(async () => undefined);
  let number = 'one'; let hear: () => void = () => undefined; let tap: () => void = () => undefined;
  const phone = () => ({ now: { question: { number, kept: true, usable: true, under: () => Ask, up: () => undefined } }, run: (work: (line: object) => unknown) => Promise.resolve(work({ choose })) }) as unknown as PhoneModel;
  function Page() {
    const now = useSyncExternalStore((to) => { hear = to; return () => undefined; }, () => number);
    // This runs in the same step that puts the question on the page.
    useLayoutEffect(() => { if (now === 'two') tap(); }, [now]);
    return <Ask phone={phone()} />;
  }
  const words = await loadWords('en');
  const view = render(<WordsContext value={words}><Page /></WordsContext>);
  const button = () => view.getByRole('button', { name: 'Keep it' });
  await waitFor(() => expect(button().getAttribute('aria-disabled')).toBe('false'), { timeout: 3000 });
  let quiet: string | null = '';
  tap = () => { quiet = button().getAttribute('aria-disabled'); fireEvent.pointerDown(button()); fireEvent.click(button()); };
  await act(async () => { number = 'two'; hear(); });
  expect(choose).not.toHaveBeenCalled();
  expect(quiet, 'drawn quiet from the first moment').toBe('true');
});
