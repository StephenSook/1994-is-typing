import { audit } from '../grid/audit.ts';
import { expect, test } from './shop.ts';
import { door } from '../grid/gate.ts';

test.use({ reducedMotion: 'reduce' });

for (const height of [568, 140, 160]) test('fields above Save with ' + height + 'px visible', async ({ page, shop }) => {
  await page.setViewportSize(height === 568 ? { width: 768, height } : { width: 844, height: 390 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.old.waitFor();
  await shop.field('Name').focus();
  if (height !== 568) await page.evaluate(value => {
    Object.defineProperty(visualViewport!, 'height', { value });
    visualViewport!.dispatchEvent(new Event('resize'));
  }, height);
  for (const field of [shop.field('Name'), shop.field('Postcode'), shop.field('State'), shop.save]) {
    await field.focus();
    await expect.poll(() => field.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= visualViewport!.height &&
        [r.top + 1, r.bottom - 1].every(y => el.contains(document.elementFromPoint(r.x + r.width / 2, y)));
    }), { timeout: 1200 }).toBe(true);
  }
});

test('320 double size receipt values below labels', async ({ page, shop }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await shop.set({ start: 0, letter: 2 });
  await page.goto('/');
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await page.locator('.checks-open').click();
  // The shop assigns its own number before the first box sent by the phone.
  const first = page.locator('.cards li').filter({ has: page.getByText('Name', { exact: true }) });
  await expect(first.locator('dt')).toHaveText(['Phone sent', 'Old screen shows', 'File holds']);
  await expect(first.locator('dd')).toHaveText(['SAMPLE, MARIA', 'SAMPLE, MARIA', 'SAMPLE, MARIA']);
  const values = page.locator('.cards dd');
  await values.first().waitFor({ state: 'attached' });
  expect(await values.evaluateAll(all => all.every(el => el.clientWidth > 0 &&
    el.previousElementSibling!.getBoundingClientRect().bottom <= el.getBoundingClientRect().top))).toBe(true);
});

for (const locale of ['he', 'ar', 'fa']) test.describe(locale, () => {
  test.use({ locale });
  for (const fail of [false, true]) test('telephone with later ' + (fail ? 'failed' : 'pending'), async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden' }));
    let held = false;
    let failed = false;
    page.on('requestfailed', request => { if (/\/later-.*\.js$/.test(request.url())) failed = true; });
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/later-*.js', async route => {
      held = true;
      if (!fail) await pending;
      held = false;
      await route.abort();
    });
    try {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.locator('.ph-more').click();
      await page.locator('input[name=phone]').fill('12345678901');
      await expect.poll(() => fail ? failed : held).toBe(true);
      expect(held).toBe(!fail);
      expect(failed).toBe(fail);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const preview = page.locator('[data-field=phone] .row-pattern');
      await expect(preview).toContainText('(1234)567-8901');
      expect(await preview.evaluate(el => {
        const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (text.nextNode()) {
          const n = text.currentNode;
          const at = n.textContent!.indexOf('(1234)567-8901');
          if (at < 0) continue;
          const range = document.createRange();
          let last = -Infinity;
          for (let i = at; i < at + 14; i++) {
            range.setStart(n, i);
            range.setEnd(n, i + 1);
            const x = range.getBoundingClientRect().x;
            if (x <= last) return false;
            last = x;
          }
          return true;
        }
        return false;
      })).toBe(true);
    } finally { release(); }
  });
});

test('no screen confirms only shop and power', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await door(page, 'no_screen');
  const steps = page.locator('.strip .old-card li');
  await expect(steps).toHaveCount(2);
  expect(await steps.evaluateAll(all => all.map(li => li.hasAttribute('data-done')))).toEqual([true, true]);
});

test('focused box has a system outline in forced colours', async ({ page, shop }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  const field = shop.field('Name');
  await field.focus();
  expect(await field.evaluate(e => {
    const s = getComputedStyle(e);
    return s.outlineStyle === 'solid' && parseFloat(s.outlineWidth) >= 2 && s.outlineColor !== s.backgroundColor;
  })).toBe(true);
});

test('Tab from Close reaches phone proof table', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.window('Proof');
  await page.locator('.sheet-head button').focus();
  await page.keyboard.press('Tab');
  expect(await page.locator('.sheet .proof-boxes').evaluate(e => e === document.activeElement)).toBe(true);
});

test('1100 by 480 Take the keyboard reachable', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1100, height: 480 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  const take = page.locator('.program-foot button');
  await take.waitFor();
  await page.mouse.move(420, 330);
  await page.mouse.wheel(0, 240);
  await expect(take).toBeInViewport({ ratio: 1, timeout: 1200 });
  await take.click();
  await expect(page.locator('.old-keys input')).toBeVisible();
});

test('landscape lamp at least 44 wide', async ({ page, shop }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await page.locator('.under-room').scrollIntoViewIfNeeded();
  const lamp = page.locator('[data-thing=night]');
  await lamp.waitFor();
  expect(await lamp.evaluate(e => e.getBoundingClientRect().width)).toBeGreaterThanOrEqual(44);
});

test('1440 by 844 proof parts fit', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.sitDown();
  const receipt = page.locator('.win .proof');
  await expect(receipt.locator('tbody tr').first()).toBeInViewport();
  await receipt.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(receipt.locator('.parts')).toBeInViewport({ ratio: 1 });
  expect(await page.locator('.proof .parts').evaluate(el =>
    el.getBoundingClientRect().bottom <= el.closest('.office')!.getBoundingClientRect().bottom)).toBe(true);
});

for (const locale of ['de', 'uk', 'bg']) test.describe(locale, () => {
  test.use({ locale });
  test('seated icon labels fit their columns', async ({ page, shop }) => {
    await page.setViewportSize({ width: 1440, height: 844 });
    await shop.set({ start: 0, letter: 2 });
    await page.goto('/');
    await page.locator('[data-tape=sit]').click();
    await page.locator('.office .icons span').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.locator('.icons span').evaluateAll(labels => labels.every(e => e.scrollWidth <= e.clientWidth))).toBe(true);
  });
});

test('1100 by 480 Tab brings icons in front of the program', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1100, height: 480 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await page.locator('.bar-sound').focus();
  for (const icon of await page.locator('.icons button').all()) {
    await page.keyboard.press('Tab');
    expect(await icon.evaluate(e => {
      const r = e.getBoundingClientRect();
      return e === document.activeElement && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })).toBe(true);
  }
});

test('768 by 568 own keys and form can share a short page', async ({ page, shop }) => {
  await page.setViewportSize({ width: 768, height: 568 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.button('Desk').click();
  await page.getByRole('menuitem', { name: 'Take the keyboard' }).click();
  await page.locator('.old-keys input').waitFor();
  expect(await page.locator('.ph').evaluate(form => form.clientHeight >= 48)).toBe(true);
});

test('1100 by 480 starting program scrolls by keyboard without Take', async ({ page }) => {
  await door(page, 'machine');
  await page.setViewportSize({ width: 1100, height: 480 });
  const program = page.locator('.win .program');
  await program.waitFor();
  expect.soft(await audit(page, 'en', 100, 'machine')).not.toContain('axe serious scrollable-region-focusable .program');
  await page.locator('#win-program .win-title').focus();
  await page.keyboard.press('Tab');
  expect(await program.evaluate(el => el === document.activeElement)).toBe(true);
  await page.keyboard.press('PageDown');
  await expect.poll(() => program.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
});
