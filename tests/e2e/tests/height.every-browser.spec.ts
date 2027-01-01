import { expect, test } from './shop.ts';
import { door } from '../grid/gate.ts';

test.use({ reducedMotion: 'reduce' });
if (process.env.WEBKIT) test.use({ launchOptions: { executablePath: process.env.WEBKIT } });
test.beforeEach(async ({ shop }) => { await shop.set({ start: 0, letter: 2 }); });

for (const end of ['saved', 'refused', 'unsure'] as const) test('A Silva ' + end, async ({ page, shop }) => {
  await page.setViewportSize({ width: 768, height: 720 });
  await shop.afterExample();
  await shop.set({ end });
  await shop.person('Silva');
  await shop.save.click();
  const say = page.locator('.answer[data-key=' + end + '] .answer-title');
  await say.waitFor();
  const measure = () => say.evaluate(title => {
    const words = document.createRange();
    words.selectNodeContents(title);
    const lines = [...words.getClientRects()];
    const receipt = document.querySelector('.checks-open')?.getBoundingClientRect();
    return { words: title.textContent, top: lines[0]!.top, bottom: lines.at(-1)!.bottom, receipt: receipt?.bottom,
      visible: lines.every(r => title.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) };
  });
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  console.warn('MEASURE A', end, JSON.stringify(await measure()));
  await expect.poll(async () => {
    const r = await measure();
    return r.top >= 0 && r.bottom <= 720 && r.visible && (end !== 'saved' || !!r.receipt && r.receipt <= 720);
  }, { timeout: 1500 }).toBe(true);
});

for (const dpr of [0.8, 1]) test.describe('B at DPR ' + dpr, () => {
  test.use({ viewport: { width: 1440, height: 844 }, deviceScaleFactor: dpr });
  test('receipt remains scrollable', async ({ page, shop }) => {
    await shop.afterExample();
    await shop.sitDown();
    await page.locator('.proof table').waitFor({ state: 'attached' });
    const bar = page.locator('#win-proof .win-title');
    expect(await page.evaluate(() => devicePixelRatio)).toBeCloseTo(dpr, 5);
    const y = () => bar.evaluate(el => el.getBoundingClientRect().top);
    const before = await y();
    if (dpr === 1) for (let n = 0; n < 5; n++) await bar.press('ArrowDown');
    const after = await y();
    console.warn('MEASURE 7', dpr, before, after);
    if (dpr === 1) expect(after - before).toBe(100);
    const result = await page.locator('.proof').evaluate(el => {
      const table = el.querySelector('.proof-boxes')!;
      const y = el.getBoundingClientRect().top;
      el.scrollTop = el.scrollHeight;
      return { dpr: devicePixelRatio, y, height: table.clientHeight, view: el.clientHeight, scroll: el.scrollTop,
        need: el.scrollHeight, text: table.textContent?.includes('SAMPLE, MARIA') };
    });
    console.warn('MEASURE B', JSON.stringify(result));
    expect(result.text).toBe(true);
    expect(result.height).toBeGreaterThan(0);
    expect(result.scroll).toBeGreaterThan(0);
    expect(result.view + result.scroll).toBeGreaterThanOrEqual(result.need);
  });
});

for (const inset of [0, 24]) test('C More stays under the pointer with safe area ' + inset, async ({ page, shop }) => {
  await page.setViewportSize({ width: 768, height: 624 });
  await shop.afterExample();
  const more = page.locator('.ph-more');
  await page.locator('.bar-sound').waitFor();
  if (inset) await page.locator('.ph-foot').evaluate((el, n) => { (el as HTMLElement).style.paddingBottom = n + 'px'; }, inset);
  await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  await page.evaluate(() => visualViewport!.dispatchEvent(new Event('resize')));
  await more.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const spot = () => more.evaluate(el => {
    const r = el.getBoundingClientRect();
    return [r.top, r.bottom, scrollY, el.closest('form')!.scrollTop,
      Number([r.top + 1, r.bottom - 1].every(y => el.contains(document.elementFromPoint(r.x + r.width / 2, y))))];
  });
  const before = await spot();
  await more.focus();
  const after = await spot();
  console.warn('MEASURE C', JSON.stringify({ before, after }));
  expect(before[4]).toBe(1);
  expect(after).toEqual(before);
  await page.mouse.click(384, (before[0]! + before[1]!) / 2);
  await expect(more).toHaveAttribute('aria-expanded', 'true');
});

for (const h of [624, 640, 140]) test('D keys at ' + h, async ({ page, shop }) => {
  await page.setViewportSize(h === 140 ? { width: 844, height: 390 } : { width: 768, height: h });
  await shop.afterExample();
  if (h !== 140) {
    await shop.button('Desk').click();
    await page.getByRole('menuitem', { name: 'Take the keyboard' }).click();
    await page.locator('.old-keys input').waitFor();
  }
  const field = shop.field('State');
  await field.focus();
  if (h === 140) await page.evaluate(() => {
    Object.defineProperty(visualViewport!, 'height', { value: 140 });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  const measure = () => field.evaluate(el => {
    const r = el.getBoundingClientRect(), form = el.closest('form')!.getBoundingClientRect();
    const end = Math.min(form.bottom, visualViewport!.height);
    return { form: form.height, top: r.top, bottom: r.bottom,
      visible: Math.max(0, Math.min(r.bottom, end) - Math.max(0, r.top, form.top)),
      clear: [r.top + 1, r.bottom - 1].every(y => el.contains(document.elementFromPoint(r.x + r.width / 2, y))) };
  });
  await page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  console.warn('MEASURE D', h, JSON.stringify(await measure()));
  await expect.poll(async () => { const r = await measure(); return r.visible >= 48 && r.clear; }, { timeout: 1500 }).toBe(true);
});

test('E the restricted steps say only what is known after Saved', async ({ page, shop }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await door(page, 'no_screen');
  await shop.person('Silva');
  await shop.save.click();
  await page.locator('.answer[data-key=saved]').waitFor();
  const list = page.locator('.strip .steps ul');
  console.warn('MEASURE E', JSON.stringify(await list.allTextContents()), await list.locator('li').count());
  await expect(list.locator('li')).toHaveText(['Your own copy of the shop', 'The old computer is on'], { timeout: 1200 });
  expect(await list.ariaSnapshot()).not.toContain('program is open');
});
