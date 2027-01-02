// An error while the page is drawn, in a real browser: one sentence, one button, and after that what was typed.
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from './shop.ts';

test('the page breaks while it is drawn: the person reads it, and after loading again the form is as they left it', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('.answer[data-key=saved]').first().waitFor();
  await page.locator('.answer .ph-main').first().click();
  const [name, address] = [page.locator('.ph input[name=name]'), page.locator('.ph input[name=address]')];
  await name.fill('Ann Lee');
  await address.fill('2 Way');
  // As long as the form stands there, something that drawing it needs is broken.
  await page.evaluate(() => {
    const values = Object.values.bind(Object);
    Object.values = ((of: object) => { if (document.querySelector('.ph input')) throw Error('broken on purpose'); return values(of); }) as typeof Object.values;
  });
  await address.press('!');
  await expect(page.getByRole('alert')).toContainText('That did not work.');
  await expect(page.locator('input')).toHaveCount(0);
  const again = page.getByRole('button', { name: 'Load it again' });
  expect((await again.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: info.outputPath('broke.png') });
  await again.click();
  // The one letter on which it broke was never in the form.
  await expect(address).toHaveValue('2 Way');
  await expect(name).toHaveValue('Ann Lee');
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain('Ann Lee');
});

/** From now on each drawing of the page fails, until the sentence stands there. */
const breakPage = (page: Page) => page.evaluate(() => {
  for (const name of ['map', 'filter'] as const) {
    const real = Array.prototype[name] as (...a: unknown[]) => unknown;
    Array.prototype[name] = function (this: unknown[], ...a: unknown[]) { if (document.querySelector('h1') && !document.querySelector('[role=alert]')) throw Error('broken on purpose'); return real.apply(this, a); } as never;
  }
});
async function said(page: Page, info: TestInfo, name: string) {
  await expect(page.getByRole('alert')).toContainText('That did not work. Please try again.');
  const again = page.getByRole('button', { name: 'Load it again' });
  const box = (await again.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath(`broke-${name}.png`) });
  return again;
}
test('/setup breaks: the answers are there after loading again', async ({ page }, info) => {
  await page.goto('/setup');
  const maker = page.getByLabel('Maker of the program');
  await maker.fill('Sample Software');
  await breakPage(page);
  await maker.press('!');
  await (await said(page, info, 'setup')).click();
  await expect(maker).toHaveValue('Sample Software');
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});
test('/learn breaks: it says that nothing was learned, and the old computers stop', async ({ page }, info) => {
  await page.goto('/learn');
  const pause = page.locator('.state button');
  await expect(pause).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30_000 });
  await breakPage(page);
  // The page can hear of a copy before this tap.
  await pause.click({ timeout: 2000 }).catch(() => undefined);
  const again = await said(page, info, 'learn');
  await expect(page.getByRole('alert')).toContainText('Not learned');
  await expect.poll(() => page.workers().length).toBe(0);
  await again.click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
test('/join breaks: the invitation is still there, and stands nowhere', async ({ page }, info) => {
  await page.goto('/join#an-invitation-of-somebody');
  await page.getByRole('heading', { level: 1 }).waitFor();
  await breakPage(page);
  // Another invitation in the same tab draws the page anew.
  await page.evaluate(() => { location.hash = 'another-invitation-of-somebody'; });
  const again = await said(page, info, 'join');
  expect(page.url()).not.toContain('invitation');
  await again.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Join the shop that invited you?');
});
