import type { Page } from '@playwright/test';
import { expect, inView, test } from './shop.ts';

const wide = (page: Page) => page.evaluate(() => {
  const { documentElement: all } = document;
  // Also a part that is cut off counts: nobody could reach what is in it.
  const own = ['.desk', '.phone-slot', '.ph'].map((name) => document.querySelector(name)!).map((el) => Math.max(el.scrollLeft, el.scrollWidth - el.clientWidth, Math.ceil(el.getBoundingClientRect().right) - innerWidth));
  return Math.max(all.scrollWidth - innerWidth, ...own);
});

for (const [width, height] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900]] as const) {
  test(`no sideways scroll at ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await shop.set({ letter: 25 });
    await page.goto('/');
    await expect(shop.answer).toContainText('is typing');
    expect(await wide(page), 'typing').toBe(0);
    await expect(shop.answer).toContainText('Saved');
    expect(await wide(page), 'saved').toBe(0);
    await shop.button('Your turn').click();
    expect(await wide(page), 'the form').toBe(0);
    expect(await inView(page, '.ph-main'), 'Save is in view').toBe(true);
  });
}

// A browser at 200% gives the page half the pixels.
for (const [width, height] of [[720, 450], [640, 400], [320, 568]] as const) {
  test(`at 200% zoom nothing is lost: ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await shop.afterExample();
    expect(await wide(page)).toBe(0);
    await shop.person();
    await shop.save.click();
    await expect(shop.answer).toContainText('Saved');
    await expect(shop.answer).toBeInViewport();
  });
}

for (const [locale, title] of [['he-IL', 'he'], ['fa-IR', 'fa']] as const) {
  test.describe(title, () => {
    test.use({ locale });
    test('phone_mirrors_and_old_screen_does_not', async ({ page, shop, browser, world }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.locator('.answer-say')).toContainText(/\p{Nd}+.*\p{Nd}+/u);
      await page.locator('.ph-main').click();
      const row = page.locator('.ph .row').first();
      // The room under the form is one picture. It stays where it is in every direction.
      await page.locator('.under-room').scrollIntoViewIfNeeded();
      const room = page.locator('.under-room .backroom-still img').first();
      await expect(room).toBeVisible();
      expect(Math.round((await room.boundingBox())!.x), 'the picture of the room').toBe(0);
      await row.scrollIntoViewIfNeeded();
      const label = (await row.locator('.row-label').boundingBox())!;
      const box = (await row.locator('input').boundingBox())!;
      expect(label.x, 'the label stands on the right').toBeGreaterThan(box.x);
      expect(await inView(page, '.ph-main')).toBe(true);
      expect(await wide(page)).toBe(0);
      // The same old picture in English, dot for dot.
      const other = await (await browser.newContext({ ignoreHTTPSErrors: true, locale: 'en-US', viewport: page.viewportSize()!, reducedMotion: 'reduce', extraHTTPHeaders: { 'x-world': `${world}-en` } })).newPage();
      await other.goto('/');
      await expect(other.locator('.ph-foot [role=status]')).toContainText('Saved');
      const picture = (p: Page) => p.locator('.old .crt').first().screenshot({ animations: 'disabled', style: '.bar { visibility: hidden }' });
      expect((await picture(page)).equals(await picture(other)), 'the old screen is the same').toBe(true);
      await other.context().close();
      void shop;
    });
  });
}

test.describe('de', () => {
  test.use({ locale: 'de-DE' });
  test('long German words fit, and Save stays in view', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await expect(page.locator('.ph-foot [role=status]')).toContainText(/\p{Nd}/u);
    await page.locator('.ph-main').click();
    await page.locator('.ph-more').click();
    expect(await wide(page)).toBe(0);
    expect(await inView(page, '.ph-main')).toBe(true);
    const cut = await page.locator('.ph :is(label, button, p, h2, span), .bar :is(button, h1)').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline' && getComputedStyle(el).overflow !== 'visible').map((el) => el.textContent));
    expect(cut).toEqual([]);
  });
});
