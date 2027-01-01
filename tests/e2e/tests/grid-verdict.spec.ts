import { audit } from '../grid/audit.ts';
import { test, expect } from './shop.ts';

test.use({ viewport: { width: 768, height: 720 }, reducedMotion: 'reduce' });

for (const state of ['saved', 'refused', 'unsure']) test('F ' + state + ' needs the visible local title', async ({ page }) => {
  const words = { saved: 'Saved', refused: 'The old program said no', unsure: 'Could not tell' }[state];
  await page.setContent(`<html lang="de"><main class="ph"><div class="answer" data-key="${state}">
    <div class="answer-say"><p class="answer-title">${words}</p></div></div></main></html>`);
  expect.soft(await audit(page, 'de', 100, state)).toContain(state + ' words wrong');
  await page.locator('.answer-title').evaluate(el => { el.style.opacity = '0'; });
  expect(await audit(page, 'de', 100, state)).toContain(state + ' words hidden');
});

test('G empty walk and skipped Save fail', async ({ page }) => {
  await page.setContent('<html lang="en"><main><form class="ph"><button class="ph-main" tabindex="-1">Save</button></form></main></html>');
  const faults = await audit(page, 'en', 100, 'idle');
  expect.soft(faults).toContain('focus empty walk');
  expect(faults).toContain('focus missed .ph-main');
});

for (const state of ['idle', 'saved']) test('G opens ' + (state === 'idle' ? 'More' : 'Receipt') + ' and visits its contents', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  if (state === 'idle') await shop.afterExample();
  else { await page.goto('/'); await page.locator('.answer[data-key=saved]').waitFor(); }
  const control = state === 'idle' ? 'input[name=phone]' : '.checks-how';
  await page.evaluate(selector => {
    document.addEventListener('focusin', e => {
      if ((e.target as Element).matches(selector)) document.body.dataset.reached = 'yes';
    });
  }, control);
  await audit(page, 'en', 100, state);
  expect(await page.locator('body').getAttribute('data-reached')).toBe('yes');
  await page.locator(state === 'idle' ? '.ph-more' : '.checks-open').evaluate(el => {
    el.addEventListener('click', e => e.stopPropagation(), { capture: true });
  });
  expect(await audit(page, 'en', 100, state)).toContain('focus missed ' + control);
});

for (const key of ['Up','Down','Left','Right','Enter']) test('H missing ' + key + ' fails with other keys present', async ({ page }) => {
  await page.setContent(`<html lang="en"><main data-old-keyboard class="old-keys"><input aria-label="Input">
    <button class="old-keys-give">Give back</button>
    ${['Up','Down','Left','Right','Enter'].filter(k => k !== key).map(k => '<button aria-label="' + k + '"><kbd>' + k + '</kbd></button>').join('')}</main></html>`);
  expect(await audit(page, 'en', 100, 'keyboard_mine')).toContain('keyboard missing controls');
});

test('H arrows and Enter each change the program once', async ({ page, shop }) => {
  const { take, pressKeys } = await import('../grid/keyboard.ts');
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await take(page, 'en');
  await pressKeys(page, 'en');
  expect((await shop.see()).pressed).toEqual(['Up','Down','Left','Right','Enter'].map(key => ({ key })));
});

for (const [state, actions] of [
  ['unsure', ['It is not there', 'It is there']],
  ['conflict', ['Keep theirs', 'Keep mine']],
] as const) for (const missing of actions) test('5 missing ' + missing, async ({ page }) => {
  const { walk } = await import('../grid/tab.ts');
  await page.setContent('<main lang="en"><div class="answer-pair">' +
    actions.map(label => '<button>' + label + '</button>').join('') + '</div></main>');
  expect((await walk(page, state)).faults).toEqual([]);
  await page.getByRole('button', { name: missing, exact: true }).evaluate(el => el.remove());
  expect((await walk(page, state)).faults).toContain('focus missed ' + missing);
});

test('6 the centre stripe cannot stand for whole letters', async ({ page }) => {
  const { verdict } = await import('../grid/verdict.ts');
  await page.setContent('<main class="answer" data-key="unsure"><div class="answer-say">' +
    '<p class="answer-title" style="font:32px/36px Arial">Could not tell</p></div></main>');
  expect(await verdict(page, 'en', 'unsure')).toEqual([]);
  await page.locator('.answer-title').evaluate(el => { el.style.clipPath = 'inset(40% 0 40% 0)'; });
  expect(await verdict(page, 'en', 'unsure')).toContain('unsure words hidden');
});

for (const fault of ['middle', 'parent', 'word']) test('ink lost in ' + fault, async ({ page }) => {
  const { verdict } = await import('../grid/verdict.ts');
  await page.setContent('<main class="answer" data-key="unsure"><div class="answer-say">' +
    '<p class="answer-title" style="font:32px/36px Arial;width:max-content">Could not tell</p></div></main>');
  expect(await verdict(page, 'en', 'unsure')).toEqual([]);
  await page.locator('.answer-title').evaluate((el, fault) => {
    if (fault === 'word') el.innerHTML = 'Could <span style="opacity:0">not</span> tell';
    else if (fault === 'middle') el.style.clipPath = 'polygon(0 0, 49% 0, 49% 100%, 77% 100%, 77% 0, 100% 0, 100% 100%, 0 100%)';
    else {
      el.style.margin = '-13px 0 0';
      el.parentElement!.style.cssText = 'height:12px;overflow:hidden;margin-top:48px';
    }
  }, fault);
  expect(await verdict(page, 'en', 'unsure')).toContain('unsure words hidden');
});
