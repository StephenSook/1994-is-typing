import type { Page, Route } from '@playwright/test';
import { expect, inView, NO_ADDRESS, test } from './shop.ts';

test.use({ viewport: { width: 1280, height: 800 } });
const ROOM = /\/room\/|\/assets\/(RoomView|scene)/;

/** How well the darkest letters stand out from the paper they lie on, measured on the real picture. */
async function contrast(page: Page, selector: string): Promise<number> {
  const clip = (await page.locator(selector).boundingBox())!;
  const shot = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const paint = canvas.getContext('2d')!;
    paint.drawImage(img, 0, 0);
    const { data: dots } = paint.getImageData(0, 0, img.width, img.height);
    const line = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const light = Array.from({ length: dots.length / 4 }, (_, i) => 0.2126 * line(dots[i * 4]!) + 0.7152 * line(dots[i * 4 + 1]!) + 0.0722 * line(dots[i * 4 + 2]!)).sort((a, b) => a - b);
    const at = (part: number) => light[Math.floor(light.length * part)]!;
    return (at(0.6) + 0.05) / (at(0.05) + 0.05);
  }, shot);
}

test('the name can be read in the first second, before any script', async ({ page }) => {
  // No script ever comes, and no picture of the room: only the page itself and its style.
  await page.route(/\.js$|\/room\//, () => undefined);
  const from = Date.now();
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(Date.now() - from).toBeLessThan(1000);
  expect(await inView(page, '.first .name h1')).toBe(true);
  // Chromium cannot always draw a picture of a page whose first files still hang, so this may take a second try.
  await expect(async () => expect(await contrast(page, '.first .name h1')).toBeGreaterThan(4.5)).toPass({ timeout: 8000 });
});

for (const [how, act] of [['never comes', () => undefined], ['fails', (route: Route) => route.abort()]] as const) {
  test(`the form works when the room ${how}`, async ({ page, shop }) => {
    await page.route(ROOM, act);
    await page.goto('/', { waitUntil: 'commit' });
    await expect(shop.answer).toContainText('Saved');
    await shop.button('Your turn').click();
    await shop.person();
    await shop.save.click();
    await expect(shop.answer).toContainText('Saved');
    expect((await shop.see()).jobs).toHaveLength(2);
    // Without its room the page goes to the old desk by itself, so the old screen is still there.
    if (how === 'fails') await expect(shop.old).toBeVisible();
  });
}

test('the code of the room is not in the first files', async ({ page, shop }) => {
  await page.route(ROOM, () => undefined);
  const early: string[] = [];
  page.on('request', (r) => early.push(new URL(r.url()).pathname));
  await page.goto('/', { waitUntil: 'commit' });
  await expect(shop.save.or(shop.button('Your turn'))).toBeVisible();
  const html = await (await page.request.get('/')).text();
  const first = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]!);
  expect(first.length).toBeGreaterThan(0);
  for (const path of first) {
    const code = await (await page.request.get(path)).text();
    expect(code).not.toContain('WebGLRenderer');
    expect(code).not.toContain('backroom-live');
  }
  // They are asked for later, so not finding them above means something.
  await expect.poll(() => early.some((path) => /RoomView/.test(path))).toBe(true);
  // The maps are for people who read our code. A visitor pays nothing for them.
  expect(early.filter((path) => path.endsWith('.map'))).toEqual([]);
});

for (const [name, prepare] of [
  ['less movement', (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' })],
  ['no 3D drawing', (page: Page) => page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) { return kind.startsWith('webgl') ? null : (real as (...all: unknown[]) => unknown).call(this, kind, ...more); } as typeof real;
  })],
] as const) {
  test(`with ${name} the room is a flat picture and every button works`, async ({ page, shop }) => {
    await prepare(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(shop.answer).toContainText('Saved');
    await expect(page.locator('.backroom-still img').first()).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.locator('.backroom-live')).toHaveCount(0);
    await shop.button('Night').click();
    await expect(page.locator('.desk')).toHaveAttribute('data-night', 'true');
    await shop.button('Desk lamp').click();
    await expect(page.locator('.desk')).not.toHaveAttribute('data-night');
    await shop.button('Shop cat').click();
    await shop.button('Your turn').click();
    await shop.button('Counter bell').click();
    await expect(shop.field('Name')).not.toHaveValue('');
    await page.locator('.thing[data-thing=drawer]').click();
    await expect(page.getByRole('region', { name: 'Shop files' })).toBeVisible();
    await shop.button('Stand up').click();
    await page.locator('.thing[data-thing=receipt]').click();
    await expect(page.getByRole('region', { name: 'Proof' })).toBeVisible();
    await shop.button('Stand up').click();
    await shop.button('Power').click();
    await shop.button('Cut it').click();
    await expect(page.locator('.ph-foot')).toContainText('Power is off');
    await expect(page.locator('.ph-foot')).not.toContainText('Power is off');
  });
}

test('sitting down goes from the room to the desk without a dark moment between them', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  // The movement is stopped and read every 10 ms of its own time, so a slow computer sees the same as a quick one.
  const seen = await page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('button[data-tape="sit"]')!.click();
    while (!document.querySelector('.desk[data-from-room]')) await new Promise(requestAnimationFrame);
    const moves = document.getAnimations().filter((a) => a instanceof CSSAnimation && a.animationName === 'desk-comes');
    for (const move of moves) move.pause();
    const see = (at: string, part?: string) => Number(getComputedStyle(document.querySelector(at)!, part).opacity);
    const out: { colour: number; windows: number }[] = [];
    for (let ms = 0; ms <= 600; ms += 10) {
      for (const move of moves) move.currentTime = ms;
      out.push({ colour: see('.desk', '::before'), windows: see('.office') });
    }
    return out;
  });
  expect(seen[0]).toEqual({ colour: 0, windows: 0 });
  // The windows only come when the colour of the desk already covers the room.
  for (const { colour, windows } of seen) if (windows > 0.02) expect(colour).toBeGreaterThan(0.95);
  expect(seen.at(-1)).toEqual({ colour: 1, windows: 1 });
});

test('a full cloud offers the real program in this browser', async ({ page, shop }) => {
  test.setTimeout(60000);
  await shop.set({ door: 'full' });
  await page.goto('/');
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  // Nothing of the example went to a shop.
  expect((await shop.see()).jobs).toEqual([]);
});

test('without an address the page says so and keeps what is written', async ({ page, shop }) => {
  await page.goto(NO_ADDRESS);
  await expect(page.locator('body')).toContainText('The old computer is not connected yet.');
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('waiting on this phone');
  await page.reload();
  await expect(page.locator('.last')).toContainText('Sample, Ann');
  await expect(page.locator('.ph')).not.toContainText('Saved');
});

// Chromium without a window draws with the processor here and on a hosted runner. That is the slow computer this is about.
for (const [name, hidden] of [['says so', false], ['hides it', true]] as const) {
  test(`a computer without a graphics chip is not held up by the room, when its browser ${name}`, { tag: '@alone' }, async ({ page, shop, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium can slow the processor down');
    await page.setViewportSize({ width: 1440, height: 900 });
    await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: process.env.CI ? 1 : 4 }); // a hosted runner is a slow computer already
    const graphics = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2')!; return String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL)); });
    expect(graphics, 'this test needs a browser that draws without a chip').toMatch(/SwiftShader|llvmpipe/i);
    if (hidden) await page.addInitScript(() => {
      const real = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, which: number) { return which === 0x9246 || which === 0x1f01 ? 'a card' : real.call(this, which) as unknown; };
    });
    const parts: string[] = [];
    page.on('request', (r) => { if (/\/assets\/scene|room\.glb/.test(r.url())) parts.push(r.url()); });
    await shop.set({ letter: 60 });
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('1994:room')), { timeout: 12000 }).toBe('still');
    expect(parts.length > 0, 'the 3D code is only loaded where the name says nothing').toBe(hidden);
    await expect(page.locator('.backroom-live')).toHaveCount(0);
    // From here on a click is heard at once, also while the old program types.
    const waits = await page.evaluate(() => new Promise<number[]>((done) => {
      const seen: number[] = [];
      let last = performance.now();
      const look = () => { const now = performance.now(); seen.push(now - last); last = now; if (seen.length < 60) setTimeout(look, 25); else done(seen); };
      setTimeout(look, 25);
    }));
    expect(Math.max(...waits.slice(1))).toBeLessThan(200);
    await shop.button('Night').click();
    await expect(shop.button('Night')).toHaveAttribute('aria-pressed', 'true');
    // The same visit does not try again.
    parts.length = 0;
    await page.reload();
    await expect(shop.answer).toContainText('Saved', { timeout: 20000 });
    await page.waitForTimeout(1500);
    expect(parts).toEqual([]);
  });
}
