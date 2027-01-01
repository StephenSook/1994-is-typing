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
