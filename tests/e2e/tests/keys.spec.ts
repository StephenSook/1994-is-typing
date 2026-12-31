import { expect, test, type Shop } from './shop.ts';

test.use({ viewport: { width: 360, height: 800 } });

test('Tab reaches Proof and wraps in both directions', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.window('Proof');
  const sheet = page.getByRole('dialog', { name: 'Proof' });
  const close = sheet.getByRole('button', { name: 'Close' });
  const table = sheet.getByRole('group', { name: 'Proof' });
  await expect(table).toBeVisible();
  await close.press('Tab');
  await expect(table).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(table).toBeFocused();
});

async function take(shop: Shop) {
  await shop.afterExample();
  const desk = shop.button('Desk');
  await desk.click();
  await desk.page().getByRole('menuitem', { name: 'Take the keyboard' }).click();
  return shop.button('Give it back');
}

test('giving back the keyboard returns focus to Desk', async ({ shop }) => {
  const give = await take(shop);
  await give.press('Enter');
  await expect(give).toHaveCount(0);
  await expect(shop.button('Desk')).toBeFocused();
});

test('giving back the keyboard leaves focus on a form field', async ({ shop }) => {
  const give = await take(shop);
  await expect(give).toBeVisible();
  const name = shop.field('Name');
  await name.focus();
  await expect(name).toBeFocused();
  await give.evaluate(el => (el as HTMLElement).click());
  await expect(give).toHaveCount(0);
  await expect(name).toBeFocused();
});

test('phone users can turn off letter keys', async ({ page, shop }) => {
  await shop.afterExample();
  const sound = shop.button('Sound');
  const next = (await sound.getAttribute('aria-pressed')) === 'true' ? 'false' : 'true';
  await sound.press('m');
  await expect(sound).toHaveAttribute('aria-pressed', next);
  await shop.button('Desk').click();
  const keys = page.getByRole('menuitemcheckbox', { name: 'Letter keys' });
  await expect(keys).toBeChecked();
  await keys.click();
  await sound.press('m');
  await expect(sound).toHaveAttribute('aria-pressed', next);
});

test('Give it back describes the seconds without a live region', async ({ shop }) => {
  const give = await take(shop);
  await expect(give).toHaveAccessibleDescription(/^\d+ seconds?$/);
  expect(await give.evaluate(el => !!el.closest('[aria-live]:not([aria-live=off]), [role=status], [role=alert]'))).toBe(false);
});

test('both menus fit at 360 pixels with normal and double text', async ({ page, shop }) => {
  await shop.afterExample();
  for (const size of ['100%', '200%']) {
    await page.evaluate(value => {
      document.documentElement.style.setProperty('font-size', value, 'important');
      window.dispatchEvent(new Event('resize'));
    }, size);
    for (const name of ['Desk', 'Windows']) {
      await shop.button(name).click();
      const menu = page.getByRole('menu', { name });
      await expect(menu).toBeVisible();
      const box = (await menu.boundingBox())!;
      expect.soft(box.x, name + ' ' + size).toBeGreaterThanOrEqual(0);
      expect.soft(box.x + box.width, name + ' ' + size).toBeLessThanOrEqual(360);
      await page.keyboard.press('Escape');
    }
  }
});
