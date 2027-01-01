import { renderToStaticMarkup } from 'react-dom/server';
import type { Now } from '../src/app/now';
import { jobOf } from '../src/app/now';
import { sccv } from '../src/app/programs/sccv';
import { statusOf } from '../src/app/usePhone';
import type { DeskState } from '../src/desk/types';
import { LineWindow } from '../src/look/desktop/LineWindow';
import { WordsContext, type Said } from '../src/words/use';

/** The word in the window of the line at the desk, for this one entry. Nothing: it is not in that window. */
export function deskWord(now: Now, id: string, words: Said): string | undefined {
  const job = jobOf(now, id);
  if (!job) return undefined;
  const state = { now: { ...now, page: { ...now.page!, jobs: new Map([[id, job]]) } }, program: sccv, act: {} } as unknown as DeskState;
  const box = document.createElement('div');
  box.innerHTML = renderToStaticMarkup(<WordsContext value={words}><LineWindow state={state} /></WordsContext>);
  return box.querySelector('li > span')?.textContent ?? undefined;
}
/** Each own entry for which the desk has another word than the phone. */
export const twoWords = (now: Now, words: Said): string[] => now.mine.flatMap(({ id }) => {
  const [desk, phone] = [deskWord(now, id, words), statusOf(now, id, words, sccv).title];
  return desk === undefined || desk === phone ? [] : [`the desk says "${desk}" and the phone says "${phone}": ${id}`];
});
