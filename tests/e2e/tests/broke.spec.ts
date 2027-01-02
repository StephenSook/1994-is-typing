// An error while the page is drawn, in a real browser: one sentence, one button, and after that what was typed.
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
