import { test, expect } from './shop.ts';
import { audit, listen, openProof } from '../grid/audit.ts';

if (process.env.CHROME) test.use({ launchOptions: { executablePath: process.env.CHROME } });

for (const [locale, width, scale, state] of [
  ['ar', 390, 200, 'saved'], ['de', 320, 200, 'saved'], ['en', 1440, 100, 'saved'],
  ['en', 360, 200, 'proof'], ['he', 768, 100, 'learn'],
] as const) {
  test.describe(`grid ${locale} ${width} ${state}`, () => {
    test.use({ locale, reducedMotion: 'reduce', forcedColors: width === 768 ? 'active' : 'none', viewport: { width, height: 844 } });
    test('layout and access', async ({ page, shop }) => {
      const errors = listen(page);
      await shop.set({ start: 0, letter: 2 });
      if (state === 'proof') await openProof(page);
      else if (state === 'learn') {
        await page.goto('/learn/');
        await page.locator('main[data-now=running] .state button').click();
        await page.locator('main[data-now=paused]').waitFor();
      } else {
        await page.goto('/');
        await page.locator('.answer[data-key=saved]').waitFor();
      }
      expect([...(await audit(page, locale, scale, state)), ...errors]).toEqual([]);
    });
  });
}
