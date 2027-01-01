// A question whose words change while it stands is another question. It has to be read again before it takes an answer.
import { render, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ForgetQuestion } from '../../src/desk/Question';
import { atRest, openNow } from '../../src/app/now';
import type { PhoneModel } from '../../src/app/usePhone';
import { askNote } from '../../src/phone/view/askNote';
import { Careful } from '../../src/phone/view/Careful';
import { Note, noteFor } from '../../src/phone/view/Note';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

const nothing = () => undefined;
const ready = (button: Element) => waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'), { timeout: 3000 });

it('"Forget everything": one more entry that no shop has', async () => {
  const words = await loadWords('en');
  const page = (unsent: string) => <WordsContext value={words}><ForgetQuestion unsent={unsent} onNo={nothing} onYes={nothing} /></WordsContext>;
  const view = render(page('1 entry'));
  const button = view.getByRole('button', { name: words.t('buttonForget') });
  await ready(button);
  view.rerender(page('1 entry'));
  expect(button.getAttribute('aria-disabled')).toBe('false');
  view.rerender(page('2 entries'));
  expect(button.getAttribute('aria-disabled')).toBe('true');
});

it('"Save it again?" about another entry', async () => {
  const words = await loadWords('en');
  const note = (kin: string) => noteFor({ now: openNow(atRest(true, [], 0)).get(), ask: { n: 0 }, draft: { values: {}, unsure: [], kin }, doubt: true, saveTwice: nothing, later: { parts: { askNote } } } as unknown as PhoneModel, words.t);
  const page = (kin: string) => <WordsContext value={words}><Note note={note(kin)} t={words.t} later={{ Careful } as never} /></WordsContext>;
  const view = render(page('one'));
  const button = view.getByRole('button', { name: words.t('buttonTwice') });
  await ready(button);
  view.rerender(page('two'));
  expect(button.getAttribute('aria-disabled')).toBe('true');
});
