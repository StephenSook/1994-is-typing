import { test, expect } from './shop.ts';
import { enter, snapshot, arrive } from '../grid/run.ts';

test.use({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' });
if (process.env.WEBKIT) test.use({ launchOptions: { executablePath: process.env.WEBKIT } });
test.beforeEach(async ({ shop }) => { await shop.set({ start: 0, letter: 2 }); });

test('a compact result is revealed once across a new proof of the same entry', async ({ page, shop }) => {
  await shop.set({ hold: true });
  await enter(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
    const scroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function(options) {
      if (this.matches('.answer-say')) document.body.dataset.reveals = (document.body.dataset.reveals ?? '') + this.closest('.answer')!.getAttribute('data-key') + ' ';
      scroll.call(this, options);
    };
  });
  await shop.save.click();
  await page.locator('.ph-foot:first-child .answer[data-key=saved]').waitFor();
  for (const state of ['checking','saved']) {
    const key = await snapshot(page, state);
    await page.locator('.answer[data-key=' + key + ']').waitFor();
  }
  await expect(page.locator('.ph-foot:first-child .answer-title')).toHaveText('Saved');
  expect(await page.locator('body').getAttribute('data-reveals')).toBe('saved ');
});

test('grid can return to a fresh refusal after a checked receipt', async ({ page, shop }) => {
  await shop.set({ hold: true });
  await enter(page);
  await shop.save.click();
  await page.locator('.answer[data-key=saved]').waitFor();
  await arrive(page, 'refused', 100);
  await expect(page.locator('.answer-title')).toHaveText('The old program said no');
});

for (const scale of [100,200]) test('More keeps Save still when the tools arrive at ' + scale, async ({ page, shop }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let give!: () => void;
  const gate = new Promise<void>(resolve => { give = resolve; });
  const requested = page.waitForRequest('**/assets/later-*.js');
  await page.route('**/assets/later-*.js', async route => { await gate; await route.continue(); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await requested;
  await page.evaluate(n => { document.documentElement.style.fontSize = n + '%'; }, scale);
  await shop.person('Silva');
  await page.locator('.ph-more').click();
  const measure = () => shop.save.evaluate(async el => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    return [el.getBoundingClientRect().top, el.closest('form')!.scrollTop];
  });
  const before = await measure();
  give();
  await page.locator('.tool-language').waitFor();
  const after = await measure();
  console.warn('TOOLS', scale, before, after);
  expect(after).toEqual(before);
});
