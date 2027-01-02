// Two real tabs of one browser. One works, and the other one says so and is quiet. Each has a process of its own, so nothing but the browser is between them.
import type { BrowserContext, Page } from '@playwright/test';
import { expect, Shop, test } from './shop.ts';

const secondTab = async (context: BrowserContext) => {
  const page = await context.newPage();
  await page.goto('/');
  return page;
};
const names = (jobs: Awaited<ReturnType<Shop['see']>>['jobs']) => jobs.map((j) => j.values?.name);
const quiet = async (page: Page) => {
  await expect(page.getByText('Open in another tab')).toBeVisible();
  await expect(new Shop(page).button('Use it here')).toBeVisible();
  await expect(page.locator('.ph input')).toHaveCount(0);
};

test('one tab works, the other one is quiet until somebody taps there, and an open entry is in the list of both', async ({ page, context, shop }) => {
  await shop.afterExample();
  await shop.person('Sample, Tab A');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  const second = await secondTab(context);
  const other = new Shop(second);
  await quiet(second);
  const before = (await shop.see()).asked.length;
  await second.waitForTimeout(1500);
  expect((await shop.see()).asked.length, 'a quiet tab asks for nothing').toBe(before);
  await other.button('Use it here').click();
  await quiet(page);
  await expect(other.button('Power')).toBeEnabled();
  await expect(second.locator('.last')).toContainText('Sample, Tab A');
  await other.person('Sample, Tab B');
  await other.save.click();
  await expect(other.answer).toContainText('Saved');
  // Back again, and the first one knows what the second one did.
  await shop.button('Use it here').click();
  await quiet(second);
  await shop.button('Add another').click();
  await expect(page.locator('.last')).toContainText('Sample, Tab B');
  expect(names((await shop.see()).jobs).sort()).toEqual(['SAMPLE, MARIA', 'SAMPLE, TAB A', 'SAMPLE, TAB B']);
});

test('the tab that works is closed, and the other one goes on with a tap', async ({ page, context, shop }) => {
  await shop.afterExample();
  const second = await secondTab(context);
  await quiet(second);
  await page.close();
  const other = new Shop(second);
  const here = other.button('Use it here');
  if (await here.isVisible()) await here.click();
  await expect(other.button('Power')).toBeEnabled();
});

test('two tabs that are ready in the same moment show one example, not two', async ({ page, context, shop }) => {
  await shop.set({ letter: 2 });
  const second = await context.newPage();
  await Promise.all([page, second].map((tab) => tab.goto('/')));
  await expect.poll(async () => (await shop.see()).jobs[0]?.state, { timeout: 15000 }).toBe('saved');
  await page.waitForTimeout(2500);
  expect(names((await shop.see()).jobs)).toEqual(['SAMPLE, MARIA']);
  // One of them works.
  const works = await Promise.all([page, second].map((tab) => tab.locator('.ph .ph-foot').count()));
  expect(works.sort()).toEqual([0, 1]);
});

test('words that stand in the form are there again after the other tab worked for a while', async ({ page, context, shop }) => {
  await shop.afterExample();
  await shop.person('Sample, Ann');
  const second = await secondTab(context);
  await new Shop(second).button('Use it here').click();
  await quiet(page);
  await shop.button('Use it here').click();
  await expect(shop.field('Name')).toHaveValue('Sample, Ann');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  expect(names((await shop.see()).jobs)).toEqual(['SAMPLE, MARIA', 'SAMPLE, ANN']);
});
