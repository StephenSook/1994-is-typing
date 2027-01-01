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

// The answer stays at the bottom of the phone while the boxes scroll, so a box can be under it and still count as "in view" for the browser.
for (const [width, height] of [[360, 640], [390, 844], [820, 1180], [1100, 700], [1440, 900]] as const) {
  test(`the box that is being typed is never under the answer at ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await shop.set({ letter: 80 });
    await page.goto('/');
    await expect(shop.answer).toContainText('is typing');
    const seen = await page.evaluate(() => new Promise<Record<string, number>>((done) => {
      const covered: Record<string, number> = {};
      const look = () => {
        const row = document.querySelector('.ph [data-phase="started"]');
        const name = row?.querySelector('.row-label')?.textContent;
        // The last picture of each box counts. The first ones may still move.
        if (name) covered[name] = Math.max(0, Math.round(row!.getBoundingClientRect().bottom - document.querySelector('.ph-foot')!.getBoundingClientRect().top));
        if (document.querySelector('.ph-foot')?.textContent.includes('Saved')) done(covered);
        else requestAnimationFrame(look);
      };
      look();
    }));
    // A busy computer can draw no picture of a box with two letters. These are long, and they stand low.
    expect(Object.keys(seen)).toEqual(expect.arrayContaining(['Phone', 'ID card', 'Tax number']));
    expect(seen).toEqual(Object.fromEntries(Object.keys(seen).map((name) => [name, 0])));
  });
}

test('on a phone the form moves alone, and the old screen above it stays whole', async ({ page, shop }) => {
  await shop.set({ letter: 25 });
  for (const name of ['the example', 'an own entry']) {
    if (name === 'the example') await page.goto('/');
    else { await shop.button('Your turn').click(); await shop.person(); await shop.save.click(); }
    await expect(shop.answer, name).toContainText('Saved');
    expect(await page.evaluate(() => scrollY), name).toBe(0);
    expect(await inView(page, '.bar') && await inView(page, '.strip') && await inView(page, '.ph-foot'), name).toBe(true);
  }
});

test('the Tab key never lands under the Save button', async ({ page, shop }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await shop.afterExample();
  await shop.button('More').click();
  await shop.field('Name').focus();
  const places: string[] = [];
  for (let i = 0; i < 20; i++) {
    const at = await page.evaluate(() => {
      const el = document.activeElement!;
      const foot = document.querySelector('.ph-foot')!;
      if (foot.contains(el)) return null;
      const under = Math.round(el.getBoundingClientRect().bottom - foot.getBoundingClientRect().top);
      return `${el.getAttribute('name') ?? el.textContent} ${under > 0 ? `is ${under} under` : 'is free'}`;
    });
    if (!at) break;
    places.push(at);
    await page.keyboard.press('Tab');
  }
  expect(places.length).toBeGreaterThanOrEqual(9);
  expect(places.filter((place) => !place.endsWith('is free'))).toEqual([]);
});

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
      // The page lets no style in from outside, so the bar is hidden through the element itself.
      const picture = async (p: Page) => {
        await p.locator('.bar').evaluateAll((bars) => bars.forEach((bar) => { (bar as HTMLElement).style.visibility = 'hidden'; }));
        return p.locator('.old .crt').first().screenshot({ animations: 'disabled' });
      };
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

test('no white strip stands above Saved, and the note under the shop files has air', async ({ page, shop }) => {
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  await shop.answer.locator('..').getByRole('button', { name: 'Receipt' }).click();
  expect(await page.locator('.ph-foot').evaluate((foot) => foot.querySelector('.answer')!.getBoundingClientRect().top - foot.getBoundingClientRect().top)).toBe(0);
  await shop.button('Windows').click();
  await page.getByRole('menuitem', { name: 'Shop files' }).click();
  const gap = await page.locator('.sheet .win-note').evaluate((note) => {
    const words = document.createRange();
    words.selectNodeContents(note);
    return words.getBoundingClientRect().top - note.parentElement!.querySelector('.copies')!.getBoundingClientRect().bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(10);
});
