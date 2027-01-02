import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './shop.ts';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test('a wrong address gets a small page with one way home, in the words of the reader', async ({ page, shop, browser }) => {
  // /learn was a page of ours once, and somebody can still have its address.
  for (const path of ['/nothing-here', '/a/b/c', '/learn', '/learn/']) {
    await page.goto(path);
    await expect(heading(page)).toHaveText('There is no page at this address.');
    await expect(page.getByRole('link')).toHaveCount(1);
  }
  await page.getByRole('link', { name: 'Go to the first page' }).click();
  await expect(shop.answer).toBeVisible();
  // A missing file is no page. The bare answer stays, so a broken build cannot look healthy.
  expect((await page.request.get('/assets/gone.js')).status()).toBe(404);
  const context = await browser.newContext({ javaScriptEnabled: false, ignoreHTTPSErrors: true });
  const quiet = await context.newPage();
  await quiet.goto('/nothing-here');
  await expect(heading(quiet)).toHaveText('There is no page at this address.');
  await context.close();
  const other = await browser.newContext({ locale: 'ar', ignoreHTTPSErrors: true });
  const theirs = await other.newPage();
  await theirs.goto('/nothing-here');
  await expect(theirs.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(heading(theirs)).toHaveText('لا توجد صفحة في هذا العنوان.');
  await other.close();
});

test('axe finds nothing there, and it fits on a small phone with large letters', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/nothing-here');
  await expect(heading(page)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const box of await page.locator('a, button').all()) expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(48);
});
