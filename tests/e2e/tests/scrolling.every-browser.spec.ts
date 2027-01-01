import type { Page } from '@playwright/test';
import { test, expect } from './shop.ts';

test.use({ viewport: { width: 768, height: 720 }, reducedMotion: 'reduce' });
if (process.env.WEBKIT) test.use({ launchOptions: { executablePath: process.env.WEBKIT } });
test.beforeEach(async ({ shop }) => { await shop.set({ start: 0, letter: 2 }); });

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
}

async function keyboard(page: Page, height?: number) {
  await page.evaluate(h => {
    const view = visualViewport!;
    if (h) Object.defineProperty(view, 'height', { value: h, configurable: true });
    else Reflect.deleteProperty(view, 'height');
    view.dispatchEvent(new Event('resize'));
  }, height);
  await settle(page);
}

async function state(page: Page) {
  return page.locator('input[name=state]').evaluate(input => {
    const form = input.closest('form')!;
    const box = input.getBoundingClientRect();
    const foot = form.querySelector('footer')!.getBoundingClientRect();
    const visible = [box.top + 1, box.bottom - 1].every(y => y >= 0 && y < visualViewport!.height &&
      document.elementFromPoint(box.x + box.width / 2, y) === input);
    return { form: form.clientHeight, page: scrollY, inner: form.scrollTop, top: box.top, bottom: box.bottom,
      save: foot.top, height: visualViewport!.height, focused: input === document.activeElement, visible };
  });
}

for (const fail of [false, true]) test('1 short phone with Desk ' + (fail ? 'aborted' : 'held'), async ({ page, shop }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden' }));
  let held = false;
  const failed = fail && page.waitForEvent('requestfailed', r => /\/assets\/Desk-.*\.js$/.test(r.url()));
  await page.route('**/assets/Desk-*.js', route => {
    if (fail) return route.abort();
    held = true;
    return new Promise<void>(() => undefined);
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  if (failed) await failed;
  else await expect.poll(() => held).toBe(true);
  await page.locator('.strip-wait').waitFor();
  await shop.save.waitFor({ state: 'attached' });
  for (const [width, height, size] of [[844,390,100],[844,390,200],[844,390,400],[422,195,100],[211,98,100]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(n => { document.documentElement.style.fontSize = n + '%'; }, size);
    await settle(page);
    await shop.field('State').evaluate(el => { el.focus(); el.scrollIntoView({ block: 'center' }); });
    const field = await state(page);
    const saved = await shop.save.evaluate(el => {
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 1));
    });
    console.warn('MEASURE 1', fail, width, height, size, JSON.stringify({ ...field, saved }));
    expect.soft(field.visible && field.form >= 48 && saved).toBe(true);
  }
});

test('2 closing the phone keyboard keeps State clear of Save', async ({ page, shop }) => {
  await shop.afterExample();
  await page.locator('.bar-sound').waitFor();
  await shop.field('State').focus();
  await keyboard(page, 260);
  const open = await state(page);
  await keyboard(page);
  const closed = await state(page);
  console.warn('MEASURE 2', JSON.stringify({ open, closed }));
  expect(open.visible && open.focused && open.page > 0).toBe(true);
  expect(closed).toMatchObject({ page: 0, visible: true, focused: true });
  expect(closed.bottom).toBeLessThanOrEqual(closed.save);
});

for (const keys of [false, true]) test('3 no repeat reveal after ' + (keys ? 'old keyboard input' : 'scroll'), async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person('Silva');
  await shop.save.click();
  await page.locator('.checks-open').waitFor();
  await settle(page);
  if (keys) {
    await shop.button('Desk').click();
    await page.getByRole('menuitem', { name: 'Take the keyboard' }).click();
    await page.locator('.old-keys input').focus();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  const before = await page.evaluate(() => scrollY);
  if (keys) {
    await page.keyboard.type('x');
    await expect.poll(async () => (await shop.see()).pressed).toEqual([{ text: 'x' }]);
  }
  await page.evaluate(() => visualViewport!.dispatchEvent(new Event('scroll')));
  await settle(page);
  const after = await page.evaluate(() => scrollY);
  console.warn('MEASURE 3', keys, before, after);
  expect(before).toBe(0);
  expect(after).toBe(before);
  if (keys) await expect(page.locator('.old-keys input')).toBeFocused();
});

for (const [width, height] of [[768,720],[844,390]] as const) test('4 the result reaches the screen while later is held at ' + width, async ({ page, shop }) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }));
  let held = false;
  await page.route('**/assets/later-*.js', () => { held = true; return new Promise<void>(() => undefined); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => held).toBe(true);
  await page.locator('.bar-sound').waitFor();
  await shop.person('Silva');
  await page.evaluate(() => { Reflect.deleteProperty(document, 'visibilityState'); document.dispatchEvent(new Event('visibilitychange')); });
  await shop.save.evaluate(el => el.addEventListener('click', () => scrollTo(0, 0), { once: true }));
  await shop.save.click();
  await expect(shop.answer).toHaveText('Saved');
  await settle(page);
  const result = await page.locator('.answer-title').evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return { key: el.closest('.answer')?.getAttribute('data-key') ?? null, top: r.top, bottom: r.bottom,
      hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
  });
  console.warn('MEASURE 4', width, JSON.stringify(result));
  expect(result).toMatchObject({ key: 'saved', hit: true });
  expect(result.top >= 0 && result.bottom <= height).toBe(true);
  expect(await page.locator('.checks-open').count()).toBe(0);
});
