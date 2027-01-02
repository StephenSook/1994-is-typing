import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PhoneView } from '../../src/phone/view/PhoneView';
import { WordsContext } from '../../src/words/use';
import { words, type world } from './world';
/** All that the real phone says now, without its boxes. */
export async function noteOf(w: ReturnType<typeof world>) {
  const box = document.createElement('div');
  const root = createRoot(box);
  await act(async () => { root.render(createElement(WordsContext, { value: words }, createElement(PhoneView, { phone: w.tab.phone, onLanguage: () => undefined }))); });
  const all = [...box.querySelectorAll('[role=status], [role=alert], .note, button')].map((e) => `${e.tagName === 'BUTTON' ? `[${e.textContent}${(e as HTMLButtonElement).disabled ? ' OFF' : ''}]` : e.textContent}`).filter(Boolean).join(' ');
  act(() => root.unmount());
  return all;
}
