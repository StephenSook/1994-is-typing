import type { Page } from '@playwright/test';
import { labels } from './language.ts';
import { verdictInk } from './pixels.ts';

export async function verdict(page: Page, lang: string, state: string) {
  if (state !== 'saved' && state !== 'refused' && state !== 'unsure') return [];
  const expected = (await labels(lang))[state];
  const errors = await page.evaluate(({ state, expected }) => {
    const faults = [];
    const say = document.querySelector('.answer[data-key=' + state + '] .answer-say');
    const title = say?.querySelector('.answer-title');
    const top = visualViewport?.offsetTop ?? 0;
    const bottom = top + (visualViewport?.height ?? innerHeight);
    const inside = (r: DOMRect) => r.width && r.height && r.top >= top && r.bottom <= bottom && r.left >= 0 && r.right <= innerWidth;
    const visible = (el: Element) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    if (title?.textContent !== expected) faults.push(state + ' words wrong');
    const painted = () => {
      if (!title?.textContent?.trim() || !visible(title)) return false;
      const range = document.createRange();
      range.selectNodeContents(title);
      const lines = [...range.getClientRects()].filter(r => r.width && r.height);
      return lines.length && lines.every(r => inside(r) &&
        [r.left + 1, r.right - 1].every(x => title.contains(document.elementFromPoint(x, r.top + r.height / 2))));
    };
    if (!painted()) faults.push(state + ' words hidden');
    const mark = say?.querySelector('svg');
    if (state !== 'unsure' && (!mark || !visible(mark) || !inside(mark.getBoundingClientRect())))
      faults.push(state + ' mark outside viewport');
    if (state === 'saved') {
      const button = say?.closest('.answer')?.querySelector('.checks-open');
      const r = button?.getBoundingClientRect();
      if (!button || !visible(button) || !r || !inside(r) || r.top < (title?.getBoundingClientRect().bottom ?? 0) ||
          !button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)))
        faults.push('saved receipt hidden');
      if ([320, 360, 390].includes(innerWidth)) {
        const box = say?.getBoundingClientRect();
        const limit = say?.closest('.ph')?.getBoundingClientRect();
        if (limit && box && (box.top < limit.top || box.bottom > limit.bottom)) faults.push('saved outside form');
        if (!box || !inside(box) || scrollY) faults.push('saved outside viewport');
      }
    }
    return faults;
  }, { state, expected });
  if (!errors.includes(state + ' words hidden')) {
    const fault = await verdictInk(page.locator('.answer[data-key=' + state + '] .answer-title'));
    if (fault) errors.push(state + ' words ' + fault);
  }
  return errors;
}
