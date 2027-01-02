// The page is loaded anew while entries of the practice copy have no end yet. Nothing of the copy runs then, and the page says all the same that they wait.
import type { Page } from '@playwright/test';
import { expect, NO_ADDRESS, test, type Shop } from './shop.ts';

const note = (page: Page) => page.locator('.ph-note');
async function add(page: Page, shop: Shop, name: string) {
  await shop.field('Name').fill(name);
  await shop.field('Postcode').fill('50010000');
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
}
/** Two entries, and the page goes away while the first one is typed. */
async function two(page: Page, shop: Shop) {
  await page.goto(NO_ADDRESS);
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.button('Your turn').click();
  await expect(note(page)).not.toContainText('waiting on this phone');
  await add(page, shop, 'Sample, Ann');
  await expect(shop.answer).toContainText('is typing', { timeout: 20000 });
  await shop.button('Add another').click();
  await add(page, shop, 'Sample, Bob');
  const started: string[] = [];
  await page.reload();
  page.on('worker', (w) => started.push(w.url()));
  await expect(note(page)).toContainText('2 waiting on this phone');
  expect(started, 'nothing of the copy runs').toEqual([]);
}

test('two entries wait: the first view says so, and the start brings them back', async ({ page, shop }) => {
  test.setTimeout(120000);
  await two(page, shop);
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Could not tell', { timeout: 40000 });
  await shop.button('Try again').click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.button('Add another').click();
  await expect(page.locator('.last')).toContainText('Sample, Bob');
  await expect(page.locator('.last').getByText('Saved in this browser')).toHaveCount(2, { timeout: 40000 });
  await page.reload();
  await expect(shop.button(/^Start practice/)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(note(page)).not.toContainText('waiting on this phone');
});

test('their book was deleted in the meantime: the entries still wait, and the one that was being typed is in doubt', async ({ page, shop }) => {
  test.setTimeout(120000);
  await two(page, shop);
  await page.evaluate(() => new Promise((done, fail) => { const ask = indexedDB.deleteDatabase('1994:practice'); ask.onsuccess = done; ask.onerror = fail; ask.onblocked = fail; }));
  await page.reload();
  await expect(note(page)).toContainText('2 waiting on this phone');
  await shop.button(/^Start practice/).click();
  // The first one went out before, so a person is asked. The second one had never begun, and goes into the new book.
  await expect(page.locator('.last').getByRole('button', { name: /Sample, Bob/ })).toContainText('Saved in this browser', { timeout: 40000 });
  await expect(page.locator('.last').getByRole('button', { name: /Sample, Ann/ })).toContainText('Could not tell');
});
