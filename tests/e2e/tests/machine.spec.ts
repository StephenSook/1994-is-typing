import { expect, test } from './shop.ts';

test.use({ viewport: { width: 1280, height: 800 } });

test('the power goes off for real, and the entry is typed again', async ({ page, shop }) => {
  await shop.set({ letter: 40 });
  await page.goto('/');
  await expect(shop.answer).toContainText('is typing');
  await shop.button('Power').click();
  await shop.button('Cut it').click();
  await expect(shop.answer).toContainText('Power is off');
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
  expect((await shop.see()).jobs).toHaveLength(1);
});

test('real keys go to the old program one by one, and the line waits', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.sitDown();
  await shop.button('Take the keyboard').click();
  await expect(page.getByRole('textbox', { name: 'You have the keyboard' })).toBeFocused();
  await page.keyboard.type('Ab');
  await page.keyboard.press('ArrowDown');
  await shop.button(/^F2/).click();
  await expect.poll(async () => (await shop.see()).pressed).toEqual([{ text: 'A' }, { text: 'b' }, { key: 'Down' }, { key: 'F2' }]);
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Someone has the keyboard');
  await shop.button(/^Give it back/).click();
  await expect(shop.answer).toContainText('Saved');
});

test('the proof holds what was sent, what the screen shows and what the file holds', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  await shop.sitDown();
  const row = page.getByRole('region', { name: 'Proof' }).getByRole('row', { name: /^Postcode/ });
  await expect(row).toContainText('13010000');
  await expect(row).toContainText('13010-000');
  const files = page.getByRole('region', { name: 'Shop files' });
  await expect(files).toContainText('23');
  await expect(page.locator('.bytes')).toContainText('CVBCLIEN.DBF');
});

test('a slow start says real seconds, and the form can be used', async ({ page, shop }) => {
  await shop.set({ start: 4200 });
  await page.goto('/');
  await expect(page.getByText('Starting the old computer').first()).toBeVisible();
  await expect(page.locator('.wake-seconds i')).toHaveCount(2);
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).not.toContainText('Saved');
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
});

for (const [door, words] of [['full', 'busy'], ['off', 'service is off'], ['old_app', 'out of date']] as const) {
  test(`no computer is free: ${door}`, async ({ page, shop }) => {
    await shop.set({ door });
    await page.goto('/');
    await expect(page.locator('body')).toContainText(new RegExp(words, 'i'));
    await shop.person();
    await shop.save.click();
    await page.waitForTimeout(300);
    await expect(page.locator('.ph')).not.toContainText('Saved');
    // A page that is out of date has to load again first. The others can offer the practice copy.
    await expect(door === 'old_app' ? page.locator('.old-none') : page.getByRole('button', { name: /^Start practice/ })).toBeVisible();
  });
}

test('the line comes back by itself after it broke', async ({ shop }) => {
  await shop.afterExample();
  await shop.act('drop');
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
  await expect(shop.old).toBeVisible();
});
