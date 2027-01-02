// An entry that no shop ever took holds a customer's name, and other people may use this browser. A person can throw it away, and then nothing of it is left.
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from './shop.ts';

/** Everything that the page keeps in this browser, as one text. */
const kept = (page: Page) => page.evaluate(async () => {
  const rows: unknown[] = [{ ...localStorage }, { ...sessionStorage }];
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise<IDBDatabase>((done, fail) => { const ask = indexedDB.open(name!); ask.onsuccess = () => done(ask.result); ask.onerror = () => fail(ask.error!); });
    for (const store of db.objectStoreNames) rows.push(await new Promise((done) => { const ask = db.transaction(store).objectStore(store).getAll(); ask.onsuccess = () => done(ask.result); }));
    db.close();
  }
  return JSON.stringify(rows);
});

test('an entry that no shop took goes away for good, and only when the person says so twice', async ({ page, context, shop }) => {
  let cut = false;
  await page.route(/\/(gate|data)/, (r) => (cut ? r.abort('internetdisconnected') : r.fallback()));
  await shop.afterExample();
  cut = true;
  await shop.person('Sample, Throwaway');
  await shop.save.click();
  await expect.poll(() => kept(page)).toContain('Throwaway');
  // A guest's shop lasts an hour. Two hours later it is over, and this browser gets another one.
  await page.clock.setSystemTime(Date.now() + 2 * 3_600_000);
  await context.setExtraHTTPHeaders({ 'x-world': randomUUID() });
  cut = false;
  await page.reload();
  const entry = page.getByRole('button', { name: /Throwaway/ });
  await expect(entry).toBeVisible();
  await entry.click();
  // The line broke while it went out, so the page does not say that it was never sent.
  await expect(shop.answer).toContainText('Could not tell');
  await shop.button('Delete').click();
  // The first answer is the one that keeps it.
  await expect(shop.button('Keep it')).toBeFocused();
  await shop.button('Keep it').click();
  expect(await kept(page)).toContain('Throwaway');
  await shop.button('Delete').click();
  await shop.button('Delete').click();
  await expect.poll(() => kept(page)).not.toContain('Throwaway');
  await page.reload();
  await expect(page.locator('.ph-foot')).toBeVisible();
  await expect(page.getByText('Throwaway')).toHaveCount(0);
});
