// The values of the shop went, because nobody could say that this person may still see them. The windows of the desk say that, and never that there is nothing.
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { atRest, hidden, type Now } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import type { DeskState } from '../../src/desk/types';
import { FilesWindow } from '../../src/look/desktop/FilesWindow';
import { LineWindow } from '../../src/look/desktop/LineWindow';
import { ProofWindow } from '../../src/look/desktop/ProofWindow';
import { Window } from '../../src/look/desktop/Window';
import { initial } from '../../src/phone/page';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { mine } from './open-page';

const words = await loadWords('en');
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const seen: Now = { ...atRest(true, [mine(undefined, { taken: true, tried: true })], 0), link: 'open', shopId: 's', page: initial('s'), valuesShown: true };
const windows = { LineWindow, FilesWindow, ProofWindow };
const says = (now: Now) => Object.values(windows).map((One) => render(<WordsContext value={words}><One state={{ now, form: customer, program: sccv, act: {} } as unknown as DeskState} /></WordsContext>).container.querySelector('.win-empty')?.textContent);

it('a shop that is there and has nothing says so', () => {
  expect(says(seen)).toEqual([words.t('lineEmpty'), words.t('filesEmpty'), words.t('proofEmpty')]);
});
it('without the right to see the values no window says that there is nothing', () => {
  const now = { ...seen, ...hidden(seen) };
  expect(says(now)).toEqual(Array(3).fill(words.t('refreshing')));
  expect(says({ ...now, link: 'lost' })).toEqual(Array(3).fill(words.t('lostLine')));
});
it('the first visit of somebody who sent nothing says what will come there', () => {
  expect(says({ ...seen, mine: [], valuesShown: false })).toEqual([words.t('lineEmpty'), words.t('filesEmpty'), words.t('proofEmpty')]);
});
it('a window keeps its height while the values are away', () => {
  let height = 300;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
  const none = () => undefined;
  const show = (keeps: boolean) => <WordsContext value={words}><Window id="files" title="x" spot={{ x: 0, y: 0 }} width={300} order={1} room={500} front keeps={keeps} onFront={none} onMove={none} onClose={none}>x</Window></WordsContext>;
  const page = render(show(false));
  const body = page.container.querySelector<HTMLElement>('.win-body')!;
  expect(body.style.minHeight).toBe('');
  height = 50;
  page.rerender(show(true));
  expect(body.style.minHeight).toBe('300px');
  page.rerender(show(true));
  expect(body.style.minHeight).toBe('300px');
  page.rerender(show(false));
  expect(body.style.minHeight).toBe('');
});
