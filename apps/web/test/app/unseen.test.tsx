// The values of the shop went, because nobody could say that this person may still see them. The windows of the desk say that, and never that there is nothing.
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { atRest, hidden, type Now } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { OldComputer } from '../../src/desk/OldComputer';
import type { DeskState } from '../../src/desk/types';
import { FilesWindow } from '../../src/look/desktop/FilesWindow';
import { LineWindow } from '../../src/look/desktop/LineWindow';
import { ProgramWindow } from '../../src/look/desktop/ProgramWindow';
import { ProofWindow } from '../../src/look/desktop/ProofWindow';
import { Window } from '../../src/look/desktop/Window';
import { initial, seeded } from '../../src/phone/page';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { ID, mine } from './open-page';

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
it('after a no of the shop no window speaks of the connection, also while the page asks again', () => {
  const now = { ...seen, ...hidden(seen), refused: true };
  for (const link of ['lost', 'opening', 'open'] as const) expect(says({ ...now, link }), link).toEqual(Array(3).fill(words.t('noDetails')));
});
const desk = (now: Now, machine: string, act = {}) => ({ now, form: customer, program: sccv, old: '1994', machine, act }) as unknown as DeskState;
it('after a no of the shop the old screen is dark and gives no reason', () => {
  const glass = (now: Now, act = {}) => { const { container, unmount } = render(<WordsContext value={words}><OldComputer state={desk(now, 'none', act)} /></WordsContext>); const got = container.querySelector('.old-none, .offer h2')?.textContent; unmount(); return got; };
  const lost = { ...seen, ...hidden(seen), link: 'lost' as const, lostAt: 0 };
  const practise = () => undefined;
  expect([glass(lost), glass(lost, { practise })]).toEqual(Array(2).fill(words.t('lostLine')));
  expect([glass({ ...lost, refused: true }), glass({ ...lost, refused: true }, { practise })]).toEqual([undefined, undefined]);
});
it('after a no of the shop an entry on the phone does not speak of the connection either', () => {
  const at = { at: new Date(2026, 0, 2, 15, 8).getTime() };
  const entries: [string, Partial<Mine>][] = [
    ['saved', { taken: true, tried: true, heard: { version: 4, state: 'saved', on: at } }], ['waiting', { taken: true, tried: true, heard: { version: 1, state: 'waiting' } }],
    ['it went out and has no answer', { tried: true }], ['it never left', {}],
  ];
  for (const [what, own] of entries) {
    const entry = mine(undefined, { shopId: 's', ...own });
    const page = { ...seeded(initial('s'), [entry]), live: false };
    const said = (refused: boolean) => { const { title, more, link, at } = statusOf({ ...seen, mine: [entry], page, waiting: own.tried ? 0 : 1, valuesShown: false, link: 'lost', refused }, ID, words, sccv); return { title, at, lines: [more, link].filter(Boolean) }; };
    const [cut, no] = [said(false), said(true)];
    expect(cut.lines, what).toContain(words.t('lostLine'));
    expect(no.lines, what).not.toContain(words.t('lostLine'));
    // The sentence stands there once at most, and the word and its time are the same.
    expect(new Set(no.lines).size, what).toBe(no.lines.length);
    expect([no.title, no.at], what).toEqual([cut.title, cut.at]);
  }
});
it('without bytes the page says nothing about the file, whatever became of the entry', () => {
  const foot = (bytes?: object) => {
    const now = { ...seen, page: { ...initial('s'), needSnapshot: false, bytes } } as unknown as Now;
    const { container, unmount } = render(<WordsContext value={words}><ProgramWindow state={desk(now, 'on', { take: () => undefined })} /></WordsContext>);
    const got = [...container.querySelector('.program-foot')!.children].map((e) => e.textContent);
    unmount();
    return got;
  };
  expect(foot()).toEqual([words.t('nothing'), words.t('buttonTake')]);
  expect(foot({ file: 'CVBCLIEN.DBF', at: 1, hex: '53' }).join(' ')).toContain('CVBCLIEN.DBF');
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
