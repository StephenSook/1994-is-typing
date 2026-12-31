// The 3D room itself. On a Mac the browser gets the real graphics chip, so the room is alive here. A hosted runner has none: there the
// room is one still picture, and the same two rules are checked on that.
// Check 6 of B13 (95 of 100 frames under 17 ms on a normal laptop) is not tested: no computer that runs these tests is that laptop.
import type { Page } from '@playwright/test';
import { expect, test } from './shop.ts';

const chip = process.platform === 'darwin';
test.use({ viewport: { width: 1440, height: 900 }, ...(chip && { launchOptions: { args: ['--use-angle=metal'] } }) });

interface Drawn { calls: number; triangles: number; most: number }
/** Counts everything that is drawn on the canvas of the room, not on the old screen. */
async function count(page: Page) {
  await page.addInitScript(() => {
    const drawn = { calls: 0, triangles: 0, most: 0 };
    Object.assign(window, { drawn });
    let frame = 0;
    let at = -1;
    const add = (gl: WebGL2RenderingContext, corners: number) => {
      const canvas = gl.canvas as HTMLCanvasElement;
      if (canvas.classList.contains('crt-glass')) return;
      const now = document.timeline.currentTime as number;
      if (now !== at) { at = now; frame = 0; }
      drawn.calls++;
      drawn.triangles += corners / 3;
      frame += corners / 3;
      drawn.most = Math.max(drawn.most, frame);
    };
    const p = WebGL2RenderingContext.prototype;
    const { drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced } = p;
    p.drawElements = function (...a) { add(this, a[1]); drawElements.apply(this, a); };
    p.drawArrays = function (...a) { add(this, a[2]); drawArrays.apply(this, a); };
    p.drawElementsInstanced = function (...a) { add(this, a[1] * a[4]); drawElementsInstanced.apply(this, a); };
    p.drawArraysInstanced = function (...a) { add(this, a[2] * a[3]); drawArraysInstanced.apply(this, a); };
  });
  return () => page.evaluate(() => ({ ...(window as unknown as { drawn: Drawn }).drawn }));
}

test('check 7, quiet at rest: ten seconds in the room draw no picture of it', async ({ page, shop }) => {
  test.setTimeout(60000);
  const drawn = await count(page);
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  await shop.button('Your turn').click();
  await expect(page.locator('.backroom[data-mode]')).toHaveAttribute('data-mode', chip ? 'live' : 'still');
  // The last receipt comes out of the printer first.
  let before = -1;
  await expect.poll(async () => { const { calls } = await drawn(); const same = calls === before; before = calls; return same; }, { intervals: [1500] }).toBe(true);
  if (chip) expect(before, 'the room was drawn before').toBeGreaterThan(0);
  await page.waitForTimeout(10000);
  expect((await drawn()).calls - before).toBe(0);
  if (!chip) return;
  // It is asleep and not broken: a touch wakes it.
  await shop.button('Shop cat').click();
  await expect.poll(async () => (await drawn()).calls).toBeGreaterThan(before);
});

test('the room stays under 80,000 triangles in every frame, and its parts under 1.2 MB', async ({ page, shop }) => {
  const drawn = await count(page);
  let bytes = 0;
  page.on('response', (r) => { if (/room\.glb|room-bits/.test(r.url())) void r.body().then((b) => { bytes += b.length; }); });
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  await expect(page.locator('.backroom[data-mode]')).toHaveAttribute('data-mode', chip ? 'live' : 'still');
  await shop.sitDown();
  await shop.button('Stand up').click();
  await expect(shop.button('Sit down')).toBeVisible();
  const { most } = await drawn();
  if (chip) { expect(most).toBeGreaterThan(5000); expect(bytes).toBeGreaterThan(100000); }
  expect(most).toBeLessThan(80000);
  expect(bytes).toBeLessThan(1200000);
});
