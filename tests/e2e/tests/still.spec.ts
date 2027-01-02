// The boxes of the phone stay where they are while the old computer comes and goes. A box that moves by itself takes a tap that was meant for another one.
import type { Page } from '@playwright/test';
import { expect, test } from './shop.ts';

interface Seen { ms: number; rows: Record<string, number> }
/** Writes down in each frame where every box stands, from the first frame on. */
const watch = (page: Page) => page.addInitScript(() => {
  const seen: { ms: number; rows: Record<string, number> }[] = [];
  Object.assign(window, { seen });
  const look = () => {
    const rows = Object.fromEntries([...document.querySelectorAll('.ph-rows > .row')].map((row) => [row.querySelector('.row-label')?.textContent ?? '', row.getBoundingClientRect().top]));
    if (Object.keys(rows).length && JSON.stringify(rows) !== JSON.stringify(seen.at(-1)?.rows)) seen.push({ ms: Math.round(performance.now()), rows });
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const frames = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen[] }).seen);
/** Only what comes from here on counts. */
const fresh = (page: Page) => page.evaluate(() => { const { seen } = window as unknown as { seen: Seen[] }; seen.splice(0, seen.length - 1); });
/** Every box had one place. The first one tells where the form begins. */
async function still(page: Page, when: string, which = (i: number) => i >= 0) {
  const all = await frames(page);
  if (process.env.TOPS) process.stderr.write(`${when} ${page.viewportSize()!.width}: ${all.map(({ ms, rows }) => `${ms} ms ${Object.values(rows).join(' ')}`).join(' | ')}\n`);
  expect(all.length, `${when}: the boxes were seen`).toBeGreaterThan(0);
  const places = all.map(({ rows }) => Object.fromEntries(Object.entries(rows).filter((_, i) => which(i))));
  expect.soft(places, when).toEqual(all.map(() => places[0]));
}
const note = (page: Page) => page.locator('.ph .ph-note');

for (const [width, height] of [[390, 844], [360, 640]] as const) {
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(async ({ page }) => { test.setTimeout(60000); await watch(page); });

    test('a start with a kept shop, and the door and then the first picture take some seconds', async ({ page, shop }) => {
      await shop.afterExample();
      let give = () => {};
      const held = new Promise<void>((go) => { give = go; });
      let asked = false;
      await page.route('**/gate/door*', async (route) => { asked = true; await held; await route.continue(); });
      await shop.set({ silent: true });
      await page.reload();
      await expect(shop.field('Name')).toBeVisible();
      await expect.poll(() => asked).toBe(true);
      await page.waitForTimeout(3000);
      await expect(page.locator('.strip')).toContainText('Starting the old computer');
      give();
      await page.waitForTimeout(3000);
      await shop.set({ silent: false });
      await expect(shop.old).toBeVisible({ timeout: 30000 });
      await expect(shop.button('Power')).toBeEnabled({ timeout: 30000 });
      await page.waitForTimeout(500);
      await still(page, 'start');
    });

    test('the network goes, the line is lost, and both come back', async ({ page, shop }) => {
      await shop.afterExample();
      await page.waitForTimeout(500);
      await fresh(page);
      await page.context().setOffline(true);
      await expect(note(page)).toContainText('Your phone is offline');
      await page.waitForTimeout(500);
      await page.context().setOffline(false);
      await expect(note(page)).not.toContainText('Your phone is offline');
      await still(page, 'offline');
      await shop.set({ door: 'lost' });
      await shop.act('drop');
      await expect(note(page)).toContainText('You can write now');
      await page.waitForTimeout(3000);
      await shop.set({ door: 'aws' });
      await expect(note(page)).toBeEmpty({ timeout: 30000 });
      await still(page, 'line lost');
    });

    for (const wrote of [true, false]) test(`another phone changes the record that stands open, and the person ${wrote ? 'wrote in it' : 'only looks'}`, async ({ page, shop }) => {
      await shop.afterExample();
      await shop.button('More').click();
      await shop.button('Find a record').click();
      await page.keyboard.type('sample');
      await page.keyboard.press('Enter');
      await page.locator('.found button').first().click();
      await expect(shop.field('Address')).toHaveValue('12 RUA DO EXEMPLO');
      if (wrote) await shop.field('Address').fill('9 Rua Nova');
      await page.waitForTimeout(500);
      await fresh(page);
      await shop.act('change', { key: (await shop.see()).records[0]!.key });
      // The new line brings a newer book, so the page reads the record again.
      await shop.act('drop');
      if (wrote) await expect(note(page)).toContainText('Someone changed this', { timeout: 20000 });
      else await expect(shop.field('Address')).toHaveValue('99 RUA OUTRA', { timeout: 20000 });
      await page.waitForTimeout(500);
      await still(page, 'changed by another');
    });

    test('the shop forgot the entry that stands there, and the page asks about it', async ({ page, shop }) => {
      await shop.afterExample();
      await shop.person();
      await shop.save.click();
      await expect(shop.answer).toContainText('Saved');
      await page.waitForTimeout(500);
      await fresh(page);
      await shop.act('lose');
      await shop.act('drop');
      await expect(shop.button('It is not there')).toBeVisible({ timeout: 20000 });
      await page.waitForTimeout(500);
      // How the old program wrote the postcode was the word of the shop, so that line under it goes too. These rows are closed: nobody can tap in them.
      await expect(page.locator('.ph-rows :is(input, select, button)')).toHaveCount(0);
      await still(page, 'forgotten', (i) => i < 2);
    });
  });
}
