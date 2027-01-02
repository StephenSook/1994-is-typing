import { expect, test } from './shop.ts';

test.use({ viewport: { width: 1280, height: 800 } });

test('the power goes off for real, and the entry is typed again', async ({ page, shop }) => {
  // So slow that the entry is still being typed when the question could be read, also on a busy computer.
  await shop.set({ letter: 400 });
  await page.goto('/');
  await expect(shop.answer).toContainText('is typing');
  await shop.button('Power').click();
  await shop.button('Cut it').click();
  await expect(shop.answer).toContainText('Power is off');
  await shop.set({ letter: 40 });
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
  expect((await shop.see()).jobs).toHaveLength(1);
});

test('nothing stays yellow while the power is off', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await shop.set({ letter: 400, dark: true });
  await page.goto('/');
  await page.locator('.thread-comes').waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const seen = { off: 0, yellow: 0, over: false };
    Object.assign(window, { seen });
    const look = () => {
      const off = document.querySelector('.ph-foot')?.textContent.includes('Power is off');
      if (off) { seen.off++; if (document.querySelector('.ph [data-phase="started"], .thread-comes rect, .thread-leaves rect')) seen.yellow++; }
      if (seen.off && !off) seen.over = true; else requestAnimationFrame(look);
    };
    look();
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: { off: number; yellow: number; over: boolean } }).seen);
  await shop.button('Power').first().click();
  await shop.button('Cut it').click();
  // A slow computer draws few pictures in a second. So the power stays off until there are enough of them, and the test itself is the limit.
  await expect.poll(async () => (await seen()).off, { timeout: 0 }).toBeGreaterThan(5);
  await shop.set({ dark: false });
  await expect.poll(async () => (await seen()).over, { timeout: 0 }).toBe(true);
  expect((await seen()).yellow).toBe(0);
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

test('a computer that says nothing is not waited for, and the practice copy is offered', async ({ page, shop }) => {
  test.setTimeout(60000);
  await shop.set({ silent: true });
  await page.goto('/');
  await expect(page.locator('.old').first()).toContainText('Starting the old computer');
  const start = shop.button(/^Start practice/);
  await page.waitForTimeout(6000);
  await expect(start).toHaveCount(0);
  await expect(start).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.old').first()).toContainText('The old computer does not answer.');
  // On the old desk the line under the glass does not say the opposite.
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByText('Starting the old computer')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  // It is still asked. When it speaks after all, the offer goes and the real thing is there.
  await shop.set({ silent: false });
  await expect(shop.answer).toContainText('Saved', { timeout: 20000 });
  await expect(start).toHaveCount(0);
});

test('the line comes back by itself after it broke', async ({ shop }) => {
  await shop.afterExample();
  await shop.act('drop');
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
  await expect(shop.old).toBeVisible();
});
