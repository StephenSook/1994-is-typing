// The picture of the room is large, and some visitors wait for it, or never get it. Every word can be read before it is there.
import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { clean, expect, test } from './shop.ts';

/** How well the words of an element can be read: its colour against what really lies behind it, dot by dot. A few dark dots, as a hole in the paper, do not count. */
async function readable(page: Page, el: Locator) {
  const colour = await el.evaluate((e) => getComputedStyle(e).color);
  // Only what lies behind the words is measured, so the words go for a moment.
  await el.evaluate((e) => { e.dataset.measured = ''; });
  const hide = await page.evaluateHandle(() => { const sheet = new CSSStyleSheet(); sheet.replaceSync('[data-measured], [data-measured] * { color: transparent !important; text-decoration-color: transparent !important; transition: none !important; }'); document.adoptedStyleSheets.push(sheet); return sheet; });
  const shot = (await el.screenshot()).toString('base64');
  await hide.evaluate((sheet) => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); });
  await el.evaluate((e) => { delete e.dataset.measured; });
  return page.evaluate(async ([png, ink]) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png!), (c) => c.charCodeAt(0))]));
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    c.drawImage(image, 0, 0);
    // The edge belongs half to what is beside it.
    const { data } = c.getImageData(3, 3, image.width - 6, image.height - 6);
    const light = (rgb: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((sum, much, i) => { const v = rgb[i]! / 255; return sum + much * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
    const words = light(ink!.match(/[\d.]+/g)!.map(Number));
    const all: number[] = [];
    for (let i = 0; i < data.length; i += 4) { const back = light(data.subarray(i, i + 3)); all.push((Math.max(words, back) + 0.05) / (Math.min(words, back) + 0.05)); }
    return Math.round(all.sort((a, b) => a - b)[Math.floor(all.length * 0.03)]! * 10) / 10;
  }, [shot, colour]);
}

/** WCAG 2.2, 1.4.3, for words of every size. */
const ENOUGH = 4.5;
const ROOM = '**/room/room-{day,night}*';
const check = async (page: Page, width: number, when: string) => {
  const button = (place: string, name: string) => page.locator(place).getByText(name, { exact: true });
  // A narrow window has the bar in place of the paper, and that is so on the desk too.
  const words = width < 768
    ? { name: page.locator('.bar h1'), Windows: button('.bar', 'Windows'), Desk: button('.bar', 'Desk') }
    : { name: page.locator('.name h1'), 'the line under it': page.locator('.name p'), 'Sit down': button('.tapes', 'Sit down'), Night: button('.tapes', 'Night'), Sound: button('.tapes', 'Sound'), 'the link': button('.tapes', 'How do you know?') };
  for (const [what, el] of Object.entries(words)) expect.soft(await readable(page, el), `${when}: ${what}`).toBeGreaterThanOrEqual(ENOUGH);
};

for (const how of ['waits', 'never comes', 'is broken'] as const)
  for (const light of ['day', 'night'] as const)
    for (const [width, height] of [[1456, 829], [768, 1024], [390, 844]] as const)
      test(`${width} x ${height}, ${light}, the picture of the room ${how}: every word can be read`, async ({ page, shop }) => {
        await page.setViewportSize({ width, height });
        if (light === 'night') await page.addInitScript(() => localStorage.setItem('1994:set:night', 'on'));
        await page.route(ROOM, (r) => (how === 'waits' ? undefined : how === 'never comes' ? r.abort() : r.fulfill({ contentType: 'image/avif', body: 'this is no picture' })));
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await expect(shop.answer).toContainText('Saved');
        await check(page, width, 'at first');
        await clean(page, `the room ${how}`);
        if (width < 768) { await page.locator('.under-room').scrollIntoViewIfNeeded(); return; }
        // Another light needs another picture, and so does another size.
        await page.locator('.tapes').getByRole('button', { name: 'Night' }).click();
        await page.waitForTimeout(700);
        await check(page, width, 'the other light');
        await page.setViewportSize({ width: width + 500, height: height + 340 });
        await page.waitForTimeout(300);
        await check(page, width + 500, 'the other size');
      });

test('the picture of the room comes late, and is there then', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1456, height: 829 });
  let go = () => {};
  const open = new Promise<void>((done) => { go = done; });
  await page.route(ROOM, async (r) => { await open; await r.fulfill({ contentType: 'image/avif', body: readFileSync(new URL(`../../../apps/web/public${new URL(r.request().url()).pathname}`, import.meta.url)) }); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(shop.answer).toContainText('Saved');
  await expect(page.locator('#room-first')).toBeAttached();
  go();
  await expect.poll(() => page.locator('.room-place .backroom-still img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#room-first')).not.toBeAttached();
});
