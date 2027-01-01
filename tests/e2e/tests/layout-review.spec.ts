import { test, expect } from './shop.ts';
import { door } from '../grid/gate.ts';
import { audit } from '../grid/audit.ts';

test.use({ reducedMotion: 'reduce' });

for (const state of ['typing', 'refused'] as const) {
  for (const forced of [false, true]) test(state + (forced ? ' uses system ink' : ' fits at double size'), async ({ page, shop }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    if (forced) await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' });
    await shop.set({ start: 0, letter: 2 });
    await shop.afterExample();
    await shop.person();
    await shop.set({ end: 'refused', letter: state === 'typing' ? 150 : 2 });
    if (!forced) await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; dispatchEvent(new Event('resize')); });
    await shop.save.click();
    const message = page.locator(state === 'typing' ? '.bubble' : '.old-words');
    await expect(message).toBeVisible();
    if (state === 'refused') await expect(message).toHaveText('CODIGO JA CADASTRADO');
    await expect.poll(() => message.evaluate((el, forced) => {
      const canvas = el.querySelector('canvas');
      const range = document.createRange();
      range.selectNodeContents(el);
      const plain = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1);
      if (canvas?.offsetWidth) {
        if (!forced) return canvas.getBoundingClientRect().right <= innerWidth;
        const ctx = canvas.getContext('2d')!;
        const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) return rgba[i - 3] === 0 && rgba[i - 2] === 0 && rgba[i - 1] === 0;
        return false;
      }
      const label = el.querySelector('span')!;
      return plain.length > 0 && plain.every(r => r.right <= innerWidth && r.left >= 0) &&
        (!forced || getComputedStyle(label).color === 'rgb(0, 0, 0)');
    }, forced), { timeout: 2000 }).toBe(true);
  });
}

for (const check of ['strip', 'order']) test('Saved ' + check + ' at double size', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await page.goto('/');
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await page.locator('.answer[data-key=saved]').waitFor();
  if (check === 'strip') await expect(page.locator('.strip-glass')).toBeHidden();
  else {
    await expect(page.locator('.ph-tag')).toBeVisible();
    await expect.poll(() => page.locator('.ph').evaluate(form => {
      const tag = form.querySelector('.ph-tag')!, saved = form.querySelector('.answer')!, heading = form.querySelector('h2')!;
      return !!(tag.compareDocumentPosition(saved) & 4) && !!(saved.compareDocumentPosition(heading) & 4) &&
        tag.getBoundingClientRect().bottom <= saved.getBoundingClientRect().top;
    })).toBe(true);
  }
});

test('the seated restricted steps have space without a picture', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await door(page, 'no_screen');
  await page.setViewportSize({ width: 1440, height: 844 });
  await shop.sitDown();
  const card = page.locator('.program-glass .old-card');
  await expect(card.locator('li')).toHaveCount(3);
  await expect(card.locator('li[data-done]')).toHaveCount(2);
  await expect(card.locator('li:last-child:not([data-done])')).toContainText('The old program is open');
  expect(await card.evaluate(el => el.clientHeight >= el.scrollHeight && el.clientHeight > 0)).toBe(true);
  await expect(page.locator('.program-glass canvas')).toHaveCount(0);
});

test('normal text keeps the preview on its original baseline', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.person();
  const preview = page.locator('.row-pattern').first();
  const top = await preview.evaluate(el => el.getBoundingClientRect().top);
  await shop.field('Postcode').focus();
  expect(await preview.evaluate(el => el.getBoundingClientRect().top)).toBe(top);
});

test('a field taller than its available space settles at the top', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.field('State').focus();
  const positions = await page.evaluate(async () => {
    const form = document.querySelector<HTMLElement>('.ph')!;
    const field = document.querySelector<HTMLElement>('input[name=state]')!;
    const foot = document.querySelector<HTMLElement>('.ph-foot')!;
    form.style.height = 46 + foot.offsetHeight + 'px';
    const result = [];
    // Arrange a whole scroll pixel start first, then the native fractional start.
    const offset = field.getBoundingClientRect().top - form.getBoundingClientRect().top;
    form.style.paddingTop = Math.ceil(offset) - offset + 'px';
    for (let i = 0; i < 5; i++) {
      form.style.width = 380 + i + 'px';
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      result.push(field.getBoundingClientRect().top - form.getBoundingClientRect().top);
    }
    form.style.paddingTop = '';
    const fractional = [];
    for (let i = 0; i < 4; i++) {
      form.style.width = 380 + i + 'px';
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      fractional.push(field.getBoundingClientRect().top - form.getBoundingClientRect().top);
    }
    return { result, fractional };
  });
  expect(positions.result).toEqual([0, 0, 0, 0, 0]);
  expect(new Set(positions.fractional).size).toBe(1);
  expect(positions.fractional[0]).toBeGreaterThanOrEqual(0);
  expect(positions.fractional[0]).toBeLessThan(1);
});

test('a replacement row can grow after Add another', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.person();
  await shop.save.click();
  await page.locator('.answer[data-key=saved] .ph-main').click();
  const state = shop.field('State');
  await state.focus();
  await page.locator('.row[data-field=name]').evaluate(el => { (el as HTMLElement).style.minHeight = '360px'; });
  await expect.poll(() => state.evaluate(el => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.bottom - 1) === el;
  })).toBe(true);
});

test('visual viewport shrink keeps the focused field above the keyboard', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  const field = shop.field('State');
  await field.focus();
  await page.evaluate(() => {
    Object.defineProperty(visualViewport!, 'height', { value: 490 });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect.poll(() => field.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(490);
});

test('grid detects invisible and clipped canvas ink inside a hidden ancestor', async ({ page }) => {
  await page.setContent('<html lang="en"><title>Sample</title><main style="width:40px;overflow:hidden;background:white"><span class="pixel-text"><canvas width="100" height="20"></canvas></span></main></html>');
  await page.evaluate(() => {
    const ctx = document.querySelector('canvas')!.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillText('Example', 10, 14);
  });
  const faults = await audit(page, 'en', 100, 'idle');
  expect.soft(faults.some(f => f.startsWith('clip canvas'))).toBe(true);
  expect(faults.some(f => f.startsWith('contrast canvas'))).toBe(true);
});

test('grid counts a sticky footer over a focused field even with click through', async ({ page }) => {
  await page.setContent(`<html lang="en"><title>Sample</title><main><form class="ph" style="height:100px;overflow:auto">
    <input aria-label="Name" style="height:48px;width:180px">
    <div style="height:100px"></div>
    <footer class="ph-foot" style="height:80px;background:white;position:sticky;bottom:0;pointer-events:none">Save</footer>
  </form></main></html>`);
  await page.locator('input').focus();
  expect((await audit(page, 'en', 100, 'idle')).some(f => f.startsWith('focus covered'))).toBe(true);
});

test('a short phone keeps Save still as the field loses focus', async ({ page, shop }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await shop.set({ start: 0, letter: 2 });
  await shop.afterExample();
  await shop.person();
  await expect(shop.field('State')).toBeFocused();
  await expect.poll(() => shop.field('State').evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight &&
      document.elementFromPoint(r.x + r.width / 2, r.bottom - 1) === el;
  })).toBe(true);
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
});
