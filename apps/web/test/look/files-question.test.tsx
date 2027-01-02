// "Put this copy back?" is a question about one copy of one shop. It never turns into a question about another one.
import { fireEvent, render, screen as page, waitFor } from '@testing-library/react';
import type { JobInSnapshot } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { atRest, type Now } from '../../src/app/now';
import type { DeskState } from '../../src/desk/types';
import { receiptFor } from '../../src/draft-assets/recorded';
import { Inside } from '../../src/look/desktop/Inside';
import { mine } from '../app/open-page';
import { initial } from '../../src/phone/page';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

const words = await loadWords('en');
const [A, B] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02'];
const { send } = mine();
const idOf = (rev: number) => `0000000${rev}-0000-4000-8000-000000000000`;
const shop = (shopId: string, revs: number[], headRev = Math.max(...revs)): Now => ({
  ...atRest(true, [], 0), shopId, link: 'open',
  page: {
    ...initial(shopId), live: true, needSnapshot: false, proofs: new Map(revs.map((rev) => [idOf(rev), { at: 1, plain: true }])), headRev,
    jobs: new Map(revs.map((rev) => { const id = idOf(rev); return [id, { id, kind: 'add', state: 'saved', stateVersion: 4, receipt: { ...receiptFor(id, send), rev } } as JobInSnapshot]; })),
  },
});

it.each([['the browser goes to another shop', shop(B, [3, 4]), []], ['a newer copy comes', shop(A, [1, 2, 3, 4]), []], ['the line was away and nothing changed', shop(A, [1, 2, 3]), [[2, 3, A]]]] as const)('a question that is open when %s', async (_, next, restored) => {
  const restore = vi.fn();
  const files = (now: Now) => <WordsContext value={words}><Inside id="files" state={{ now, act: { restore } } as unknown as DeskState} /></WordsContext>;
  const view = render(files(shop(A, [1, 2, 3])));
  fireEvent.click(page.getAllByRole('radio')[1]!);
  fireEvent.click(page.getByRole('button', { name: words.t('buttonRestore') }));
  view.rerender(files({ ...next, page: { ...next.page!, needSnapshot: true } } as Now));
  view.rerender(files(next));
  const question = page.queryByRole('alertdialog');
  if (question) {
    const yes = [...question.querySelectorAll('button')].find((b) => b.textContent === words.t('buttonRestore'))!;
    await waitFor(() => expect(yes.getAttribute('aria-disabled')).toBe('false'), { timeout: 3000 });
    fireEvent.click(yes);
  }
  expect(restore.mock.calls.map(([q]) => [Number(q.target), q.head, q.shopId])).toEqual(restored);
});
