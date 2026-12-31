// Two real tabs of one browser do the same thing in the same moment. Each has a process of its own, so nothing but the browser's own stores is between them.
import type { BrowserContext, Page } from '@playwright/test';
import { expect, Shop, test } from './shop.ts';

/** Taps Save in every tab at one moment of the clock. A tap from outside comes some milliseconds sooner in one of them. */
const saveTogether = async (pages: Page[]) => {
  const at = Date.now() + 400;
  await Promise.all(pages.map((page) => page.evaluate((moment) => new Promise<void>((done) => {
    const save = document.querySelector<HTMLButtonElement>('.ph-foot button[type=submit]')!;
    setTimeout(() => { while (Date.now() < moment); save.click(); done(); }, Math.max(0, moment - Date.now() - 50));
  }), at)));
};
const twoTabs = async (page: Page, context: BrowserContext) => {
  const other = await context.newPage();
  return [page, other] as const;
};
const names = (jobs: Awaited<ReturnType<Shop['see']>>['jobs']) => jobs.map((j) => j.values?.name);
const kept = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

test('two tabs that keep an entry in the same moment both keep it', async ({ page, context, shop }) => {
  // The shop cannot be reached, so all of it is only in this browser.
  await shop.set({ database: 'off' });
  const tabs = await twoTabs(page, context);
  const written: string[] = [];
  for (const tab of tabs) await tab.goto('/');
  for (let round = 1; round <= 5; round++) {
    for (const [i, tab] of tabs.entries()) {
      const name = `Sample, Tab ${'AB'[i]} ${round}`;
      await new Shop(tab).person(name);
      written.push(name);
    }
    await saveTogether([...tabs]);
    await page.waitForTimeout(100);
    for (const tab of tabs) {
      const all = await kept(tab);
      expect(written.filter((name) => !all.includes(name)), `lost in round ${round}`).toEqual([]);
      await new Shop(tab).button('Add another').click();
    }
  }
  for (const tab of tabs) await tab.close();
  await shop.set({ database: 'on', letter: 1 });
  const later = await context.newPage();
  await later.goto('/');
  await expect.poll(async () => (await shop.see()).jobs.length, { timeout: 15000 }).toBeGreaterThanOrEqual(written.length);
  // Each of them once, and nothing else.
  expect(names((await shop.see()).jobs).sort()).toEqual(written.map((name) => name.toUpperCase()).sort());
});

test('two tabs that are ready in the same moment show one example, not two', async ({ page, context, shop }) => {
  // A slow computer: each new number takes until the next even second. So both tabs have looked for an example before one of them can write down its own.
  await context.addInitScript(() => {
    const next = crypto.randomUUID.bind(crypto);
    crypto.randomUUID = () => { const until = Math.ceil(Date.now() / 2000) * 2000; while (Date.now() < until); return next(); };
  });
  await shop.set({ letter: 2 });
  const tabs = await twoTabs(page, context);
  await Promise.all(tabs.map((tab) => tab.goto('/')));
  await expect.poll(async () => (await shop.see()).jobs[0]?.state, { timeout: 15000 }).toBe('saved');
  for (const tab of tabs) await expect(new Shop(tab).button('Power')).toBeEnabled();
  await page.waitForTimeout(2500);
  expect(names((await shop.see()).jobs)).toEqual(['SAMPLE, MARIA']);
  // A reload does not send it either.
  await tabs[1].reload();
  await expect(new Shop(tabs[1]).button('Power')).toBeEnabled();
  await page.waitForTimeout(2500);
  expect((await shop.see()).jobs).toHaveLength(1);
});

test('an open customer that somebody else changes is not left as it was', async ({ page, context, shop }) => {
  await shop.afterExample();
  const [, second] = await twoTabs(page, context);
  await second.goto('/');
  const other = new Shop(second);
  await expect(other.button('Power')).toBeEnabled();
  for (const tab of [page, second]) {
    const own = new Shop(tab);
    await own.button('More').click();
    await own.button('Find a record').click();
    await tab.keyboard.type('maria');
    await tab.keyboard.press('Enter');
    await tab.locator('.found button').first().click();
    await expect(own.field('Address')).toHaveValue('12 RUA DO EXEMPLO');
  }
  await shop.field('Address').fill('9 Rua Nova');
  // The other one changes the same box, and a box that nobody touches here.
  await other.field('Address').fill('40 Rua do Modelo');
  await other.field('City').fill('Recife');
  await other.save.click();
  await expect(other.answer).toContainText('Saved');
  await expect(shop.field('City')).toHaveValue('RECIFE');
  await expect(shop.field('Address')).toHaveValue('9 Rua Nova');
  await expect(page.locator('.ph-note')).toContainText('Someone changed this');
  await expect(page.locator('.ph-note')).toContainText('40 RUA DO MODELO');
  // The words of the other one do not go away without a question.
  await shop.save.click();
  await expect(shop.answer).toContainText('Someone changed this');
  expect((await shop.see()).records[0]!.values.address).toBe('40 RUA DO MODELO');
});
