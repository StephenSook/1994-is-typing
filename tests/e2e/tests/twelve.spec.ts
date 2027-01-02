// The twelve checks of docs/look/BRIEF.md, B13: the ones that a machine can do. The number in each name is the number there.
// 2 (five people read a row), the spoken half of 11 and 12 (side by side) need people. They have no test here, so nobody takes them for done.
// 6 (smooth on a normal laptop) and the frames of the 3D room are in graphics.spec.ts, because they need a graphics chip.
import type { Page, WebSocketRoute } from '@playwright/test';
import { clean, expect, test } from './shop.ts';

/** The colours of the old palette that a 1994 text screen can show. */
const PALETTE = new Set([0, 1, 2, 3, 4, 5, 6, 7].flatMap((n) => [[n & 4 ? 170 : 0, n & 2 ? (n === 6 ? 85 : 170) : 0, n & 1 ? 170 : 0], [n & 4 ? 255 : 85, n & 2 ? 255 : 85, n & 1 ? 255 : 85]]).map((c) => c.join()));

/** Reads a picture of the page as the display shows it, dot by dot. An empty page does the reading, because ours lets no picture in from outside. */
async function dots(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const png = (await page.screenshot({ clip, scale: 'device', animations: 'allow' })).toString('base64');
  const reader = await page.context().newPage();
  const seen = await reader.evaluate(async (data) => {
    const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const c = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
    c.drawImage(picture, 0, 0);
    const { data: all } = c.getImageData(0, 0, picture.width, picture.height);
    const colours: Record<string, number> = {};
    const rows: number[] = [];
    for (let y = 0; y < picture.height; y++) {
      let sum = 0;
      for (let x = 0; x < picture.width; x++) {
        const i = (y * picture.width + x) * 4;
        const [r, g, b] = [all[i]!, all[i + 1]!, all[i + 2]!];
        colours[`${r},${g},${b}`] = (colours[`${r},${g},${b}`] ?? 0) + 1;
        sum += r + g + b;
      }
      rows.push(sum / picture.width / 3);
    }
    return { width: picture.width, height: picture.height, colours, rows };
  }, png);
  await reader.close();
  await page.bringToFront();
  return seen;
}
/** Is every dot that the display shows the dot that was drawn? One dot at the edge may be shared with the frame, where the page is not made of whole dots. */
async function asDrawn(page: Page, at: { x: number; y: number; width: number; height: number }) {
  const drawn = await page.locator('.old canvas.crt-flat').filter({ visible: true }).first().evaluate((c) => (c as HTMLCanvasElement).toDataURL('image/png').split(',')[1]!);
  const shown = (await page.screenshot({ clip: at, scale: 'device', animations: 'allow' })).toString('base64');
  const reader = await page.context().newPage();
  const same = await reader.evaluate(async (both) => {
    const [a, b] = await Promise.all(both.map(async (data) => {
      const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const c = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!;
      c.drawImage(picture, 0, 0);
      return { w: picture.width, h: picture.height, all: new Uint32Array(c.getImageData(0, 0, picture.width, picture.height).data.buffer) };
    }));
    const equal = (dx: number, dy: number) => {
      for (let y = 2; y < a!.h - 2; y++) for (let x = 2; x < a!.w - 2; x++) if (a!.all[y * a!.w + x] !== b!.all[(y + dy) * b!.w + x + dx]) return false;
      return true;
    };
    return [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => equal(dx, dy)));
  }, [drawn, shown]);
  await reader.close();
  await page.bringToFront();
  return same;
}
/** The old screen where the visitor sees it. */
const glass = (page: Page) => page.locator('.old canvas').filter({ visible: true }).first().evaluate((el) => {
  const c = el as HTMLCanvasElement;
  const { x, y, width, height } = c.getBoundingClientRect();
  return { x, y, width, height, across: c.width, down: c.height };
});

for (const ratio of [1, 1.5, 2, 3]) {
  test.describe(`${ratio} dots for each pixel`, () => {
    test.use({ deviceScaleFactor: ratio, viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
    test(`check 1, sharp: every dot of the old screen has one of its own colours, at ${ratio}`, async ({ page, shop }) => {
      await page.goto('/');
      await expect(shop.answer).toContainText('Saved');
      const at = await glass(page);
      expect(at.width / 80, 'a letter is 8 pixels wide').toBeCloseTo(8, 1);
      expect(at.across, 'one dot of the picture is one dot of the display').toBe(Math.round(at.width * ratio));
      const seen = await dots(page, at);
      expect(Object.keys(seen.colours).filter((c) => !PALETTE.has(c)), 'mixed dots').toEqual([]);
      expect(Object.keys(seen.colours).length, 'the picture is not empty').toBeGreaterThan(3);
      const letter = { 1: 8, 1.5: 12, 2: 16, 3: 24 }[ratio]!;
      expect([seen.width, seen.height]).toEqual([letter * 80, letter * 50]);
    });
  });
}

test.describe('check 3, real', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test('without a connection the letters stop, the picture dims and says its age, the entry is finished there, and all agree afterwards', async ({ page, shop }) => {
    let cut = false;
    const open = new Set<WebSocketRoute>();
    // The wire of this visitor alone. The old computer, its shop and its line know nothing of it.
    await page.routeWebSocket(/.*/, (here) => {
      if (cut) return void here.close();
      const there = here.connectToServer();
      open.add(here);
      here.onMessage((m) => { if (!cut) there.send(m); });
      there.onMessage((m) => { if (!cut) here.send(m); });
    });
    await page.route(/\/(gate|data)/, (r) => (cut ? r.abort('internetdisconnected') : r.fallback()));
    await shop.afterExample();
    await shop.sitDown();
    // The entry is held at its check until the line is cut. A slow computer would finish it first, and a machine at rest may be quiet for longer.
    await shop.set({ letter: 60, hold: true });
    await shop.person();
    await shop.save.click();
    await expect(page.locator('.ph [data-phase=matched]').first()).toBeAttached();
    // The line that says the age stands at the foot of the glass, so that part is not measured.
    const whole = await glass(page);
    const at = { ...whole, height: whole.height - 60 };
    const light = async () => { const { rows } = await dots(page, at); return rows.reduce((a, b) => a + b, 0) / rows.length; };
    const lit = await light();
    cut = true;
    const said = page.locator('.old-silent').filter({ visible: true });
    await expect(said).toContainText(/\d+/);
    const age = async () => Number(/\d+/.exec((await said.textContent())!)![0]);
    const first = await age();
    // The light goes down a little every second, so two pictures are not the same. The letters are read as the text that a screen reader gets.
    const words = page.locator('.old .crt-words').filter({ hasText: /\S/ });
    const last = await words.textContent();
    expect(last).toContain('SAMPLE, ANN');
    await expect.poll(light).toBeLessThan(lit * 0.9);
    // The machine goes on alone, and this page does not say more than it knows.
    await shop.set({ hold: false });
    await expect.poll(async () => (await shop.see()).jobs.at(-1)?.state).toBe('saved');
    await expect(shop.answer).not.toContainText('Saved');
    await expect.poll(age, 'the age is the real one, so it grows').toBeGreaterThan(first);
    expect(await words.textContent(), 'the letters stand still while the old program goes on').toBe(last);
    cut = false;
    for (const wire of open) await wire.close();
    await expect(shop.answer).toContainText('Saved');
    await expect(said).toHaveCount(0);
    await expect(words, 'and they come again with the connection').not.toHaveText(last!);
    const { jobs, records } = await shop.see();
    expect(jobs.map((j) => j.state)).toEqual(['saved', 'saved']);
    expect(records.at(-1)!.values).toMatchObject({ name: 'SAMPLE, ANN' });
    await expect(await shop.window('Shop files')).toContainText(String(22 + records.length));
  });
});

/** Writes down every "Saved" that the page shows, however short, and every ding. */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const seen = { saved: 0, dings: 0, sounds: 0 };
    Object.assign(window, { seen });
    const real = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (this: AudioContext) {
      const o = real.call(this);
      seen.sounds++;
      const set = o.frequency.setValueAtTime.bind(o.frequency);
      // The bell of a saved entry begins with this note, a little higher or lower each time. Nothing else is near it.
      o.frequency.setValueAtTime = (hz, at) => { if (hz > 1200 && hz < 1450) seen.dings++; return set(hz, at); };
      return o;
    };
    new MutationObserver(() => { if (/Saved/.test(document.querySelector('.ph-foot')?.textContent ?? '')) seen.saved++; }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  const read = () => page.evaluate(() => ({ ...(window as unknown as { seen: { saved: number; dings: number; sounds: number } }).seen }));
  return read;
}

test('check 4, honest: twenty entries whose check fails never show Saved and never ring', async ({ page, shop }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const heard = await listen(page);
  await shop.afterExample();
  const send = async (n: number) => { await shop.person(`Sample, No ${n}`); await shop.save.click(); };
  // First the good case: this test can see both, or it would prove nothing.
  await send(0);
  await expect(shop.answer).toContainText('Saved');
  await expect.poll(async () => (await heard()).dings).toBeGreaterThan(0);
  await shop.button('Add another').click();
  await expect(shop.save).toBeVisible();
  const before = await heard();
  expect(before.saved).toBeGreaterThan(0);
  await shop.set({ letter: 2 });
  for (let n = 1; n <= 20; n++) {
    const [end, words, next] = n % 2 ? (['unsure', /Could not tell/, 'It is there'] as const) : (['set_aside', /Set aside/, undefined] as const);
    await shop.set({ end });
    await send(n);
    await expect(shop.answer, `${end} ${n}`).toContainText(words);
    if (next) await shop.button(next).click();
    if (n === 20) break;
    if (next) await shop.button('Add another').click(); else await page.reload();
    await expect(shop.save).toBeVisible();
    if (!next) before.saved = before.dings = 0;
  }
  const after = await heard();
  expect({ saved: after.saved, dings: after.dings }).toEqual({ saved: before.saved, dings: before.dings });
  expect((await shop.see()).jobs.filter((j) => j.state === 'saved')).toHaveLength(2);
});

for (const zoom of [0.9, 1, 1.1, 1.25]) {
  // The browser makes the page larger or smaller: fewer pixels in the same window, and more or fewer dots for each.
  test.describe(`${Math.round(zoom * 100)}% zoom`, () => {
    test.use({ deviceScaleFactor: zoom, viewport: { width: Math.round(1440 / zoom), height: Math.round(900 / zoom) } });
    test(`check 8, no ripples: whole dots and no line patterns at ${Math.round(zoom * 100)}%`, async ({ page, shop }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(shop.answer).toContainText('Saved');
      await shop.sitDown();
      expect(await asDrawn(page, await glass(page)), 'the display shows the dots that were drawn').toBe(true);
      const [old, phone] = [(await page.getByRole('region', { name: 'The old program' }).boundingBox())!, (await page.locator('.phone-slot').boundingBox())!];
      expect(old.x + old.width, 'the phone covers no part of the old program').toBeLessThanOrEqual(phone.x + 1);
      // Now with the lines of the glass. In a part of one colour every row of letters must be as light as the next one.
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const at = await glass(page);
      const letter = at.down / 25;
      await expect(async () => {
        const { rows } = await dots(page, { x: at.x + at.width * 0.5, y: at.y + at.height * 0.3, width: at.width * 0.3, height: at.height * 0.55 });
        // The lines themselves are there, or this looks at a picture without them.
        expect(Math.max(...rows.slice(0, letter)) - Math.min(...rows.slice(0, letter)), 'the lines of the glass').toBeGreaterThan(0.5);
        const smooth = rows.slice(0, -letter).map((_, y) => rows.slice(y, y + letter).reduce((a, b) => a + b, 0) / letter);
        const steps = smooth.slice(letter).map((v, i) => v - smooth[i]!);
        // The light falls off slowly to the edges. A ripple would go up and down again.
        expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(1.5);
      }).toPass({ timeout: 6000 });
    });
  });
}

test('check 5, fast: a slow phone can type into the form within 1.5 s, and no 3D is loaded', { tag: '@alone' }, async ({ page, shop, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can slow the line and the processor down');
  const wire = await page.context().newCDPSession(page);
  // 4G and a phone of the middle: a processor four times slower than this one. A hosted runner is that slow already.
  await wire.send('Network.enable');
  await wire.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
  await wire.send('Emulation.setCPUThrottlingRate', { rate: process.env.CI ? 1 : 4 });
  const three: string[] = [];
  page.on('request', (r) => { if (/\/assets\/scene|room\.glb/.test(r.url())) three.push(r.url()); });
  await page.route(/\/assets\/scene|room\.glb/, (r) => r.abort());
  // A visitor who has seen the example gets the empty form at once. For a first one it is a press away, on a button that has to answer as fast.
  await page.addInitScript(() => {
    const look = () => {
      const box = document.querySelector<HTMLInputElement>('.ph input:not([type=radio])');
      if (!box || box.disabled) return void requestAnimationFrame(look);
      box.focus();
      document.execCommand('insertText', false, 'A');
      // The page has taken the letter when it still stands there after it has drawn twice.
      requestAnimationFrame(() => requestAnimationFrame(() => { if (box.isConnected && box.value === 'A') Object.assign(window, { typed: performance.now() }); else look(); }));
    };
    requestAnimationFrame(look);
  });
  await shop.set({ start: 60000 });
  await page.goto('/');
  const typed = await page.waitForFunction(() => (window as unknown as { typed?: number }).typed);
  const ms = Math.round((await typed.jsonValue())!);
  test.info().annotations.push({ type: 'measured', description: `${ms} ms` });
  expect(ms).toBeLessThan(1500);
  expect(three).toEqual([]);
});

/** Tab until the keyboard is on something with this name. Every stop on the way must show where the keyboard is. */
async function tabTo(page: Page, name: string | RegExp) {
  for (let i = 0; i < 80; i++) {
    const at = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el.tabIndex < 0 || el === document.body) return undefined; // a heading that was given the place to go on from is no stop
      const own = getComputedStyle(el);
      const ring = (s: CSSStyleDeclaration) => s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && !/, 0\)|transparent/.test(s.outlineColor);
      const label = (el as HTMLInputElement).labels?.[0]?.textContent;
      const row = el.closest('.row');
      const inside = [...el.querySelectorAll('*')].some((c) => ring(getComputedStyle(c)) || (getComputedStyle(c).backgroundColor === getComputedStyle(el.closest('.desk') ?? el).getPropertyValue('--ink')));
      return { name: (el.getAttribute('aria-label') ?? label ?? el.textContent).replace(/[\u2066-\u2069]/g, '').trim(), shown: ring(own) || inside || (!!row && (ring(getComputedStyle(row)) || getComputedStyle(row).boxShadow.includes('inset'))), html: el.outerHTML.slice(0, 120) };
    });
    if (at) expect.soft(at.shown, `the keyboard can be seen on ${at.html}`).toBe(true);
    if (at && (typeof name === 'string' ? at.name === name : name.test(at.name))) return;
    await page.keyboard.press('Tab');
  }
  throw Error(`Tab never came to ${String(name)}`);
}
for (const [width, height] of [[1280, 800], [390, 844]] as const) {
  test(`check 9, keyboard only: fill, save, cut the power, open the shop files and read the receipt at ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    /** An entry of a menu, with the arrows. */
    const choose = async (menu: string, entry: string) => {
      await tabTo(page, menu);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menu').locator(':focus')).toHaveCount(1);
      for (let i = 0; i < 20 && !(await page.evaluate((name) => document.activeElement?.textContent?.startsWith(name), entry)); i++) await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
    };
    await page.goto('/');
    await expect(shop.answer).toContainText('Saved');
    await tabTo(page, 'Your turn');
    await page.keyboard.press('Enter');
    // However slow this computer is: the entry stays open until the power is cut.
    await shop.set({ letter: 60, hold: true });
    await tabTo(page, 'Name');
    for (const words of ['Sample, Ann', '1 Way', '50010000', 'PE']) { await page.keyboard.type(words); await page.keyboard.press('Enter'); }
    await expect(shop.answer).toContainText('is typing');
    if (width > 700) await tabTo(page, 'Power');
    else await choose('Desk', 'Power');
    if (width > 700) await page.keyboard.press('Enter');
    await expect(shop.button('Leave it on')).toBeFocused();
    await tabTo(page, 'Cut it');
    // It takes an answer only after the question could be read.
    await expect(shop.button('Cut it')).toBeEnabled();
    await page.keyboard.press('Enter');
    await expect(shop.answer).toContainText('Power is off');
    await shop.set({ hold: false });
    await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
    await tabTo(page, 'Receipt');
    await page.keyboard.press('Enter');
    await expect(page.locator('.checks li').first()).toBeVisible();
    if (width > 700) { await tabTo(page, 'Disk drawer'); await page.keyboard.press('Enter'); }
    else await choose('Windows', 'Shop files');
    const files = page.getByRole(width > 700 ? 'region' : 'dialog', { name: 'Shop files' });
    await expect(files).toContainText('24');
    await expect(page.locator(':focus')).toHaveCount(1);
  });
}

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`check 10, less movement: two pictures three seconds apart are the same at ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await shop.afterExample();
    // The hands of the clock go on once a minute. That is the time, no decoration.
    await expect.poll(() => new Date().getSeconds(), { timeout: 12000 }).toBeLessThan(50);
    await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running'));
    await page.evaluate(() => document.fonts.ready);
    const settled = async () => { const a = await page.screenshot(); return a.equals(await page.screenshot()); };
    await expect.poll(settled).toBe(true);
    const first = await page.screenshot({ animations: 'allow', caret: 'initial' });
    await page.waitForTimeout(3000);
    expect(first.equals(await page.screenshot({ animations: 'allow', caret: 'initial' }))).toBe(true);
  });
}

// The states that access.spec.ts does not reach. How a screen reader says them is for a person to hear.
for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`check 11, access: axe finds nothing in the other states at ${width}`, async ({ page, shop }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height });
    await shop.afterExample();
    await shop.act('pause');
    await shop.person();
    await shop.save.click();
    await expect(shop.answer).toContainText('The line is paused');
    await clean(page, 'the line is paused');
    await shop.set({ hold: true });
    await shop.act('go');
    await expect(shop.answer).toContainText('Checking');
    await clean(page, 'checking');
    await shop.button('Add another').click();
    await shop.person('Sample, Ben');
    await shop.save.click();
    await expect(shop.answer).toContainText('Waiting');
    await clean(page, 'waiting');
    if (width > 700) await shop.button('Power').click(); else { await shop.button('Desk').click(); await page.getByRole('menuitem', { name: 'Power' }).click(); }
    await clean(page, 'the question before the power goes');
    await shop.button('Cut it').click();
    await expect(shop.answer).toContainText('Power is off');
    await clean(page, 'the power is off');
    await shop.set({ hold: false });
    await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
    for (const [end, words, next] of [['refused', 'said no', 'Change it'], ['unsure', 'Could not tell', 'It is there'], ['set_aside', 'Set aside', undefined]] as const) {
      await shop.set({ end });
      if (await shop.button('Add another').isVisible()) await shop.button('Add another').click();
      await shop.person(`Sample, ${end}`);
      await shop.save.click();
      await expect(shop.answer).toContainText(words);
      await clean(page, end);
      if (next) await shop.button(next).click();
    }
    // The same record was changed by somebody else.
    await shop.set({ end: 'saved' });
    await page.reload();
    await shop.button('More').click();
    await shop.button('Find a record').click();
    await page.keyboard.type('maria');
    await page.keyboard.press('Enter');
    await expect(page.locator('.found button').first()).toBeVisible();
    await clean(page, 'a record was found');
    await page.locator('.found button').first().click();
    const { key } = (await shop.see()).records[0]!;
    await shop.act('change', { key });
    await shop.field('Address').fill('9 Rua Nova');
    await shop.save.click();
    await expect(shop.answer).toContainText('Someone changed this');
    await clean(page, 'someone changed this');
  });
}

test('the screen saver comes to an empty desk and goes at a touch', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.install();
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  await shop.sitDown();
  await page.clock.runFor(46000);
  await expect(page.locator('.saver'), 'windows are open').toHaveCount(0);
  for (const close of await page.locator('.win-close').all()) await close.first().press('Enter');
  await expect(page.locator('.win')).toHaveCount(0);
  await page.clock.runFor(46000);
  await expect(page.locator('.saver')).toBeVisible();
  await expect(shop.save.or(shop.button('Your turn'))).toBeVisible();
  // Never over the phone.
  const [saver, phone] = [(await page.locator('.saver').boundingBox())!, (await page.locator('.phone-slot').boundingBox())!];
  expect(saver.x + saver.width).toBeLessThanOrEqual(phone.x + 1);
  await page.mouse.move(300, 300);
  await expect(page.locator('.saver')).toHaveCount(0);
});

test('a chosen desk has its colours at once, also after a reload and before the desk itself has come', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await shop.afterExample();
  const paint = () => page.locator('.desk').evaluate((el) => { const s = getComputedStyle(el, '::before'); return [s.backgroundColor, getComputedStyle(el).getPropertyValue('--ink')]; });
  expect(await paint()).toEqual(['rgb(134, 184, 179)', '#12263f']);
  await page.keyboard.press('t');
  await page.getByRole('menuitemcheckbox', { name: 'Blueprint' }).click();
  expect(await paint()).toEqual(['rgb(42, 90, 156)', '#0f2f5e']);
  let kept = 0;
  await page.route(/\/assets\/WithDesk-/, () => { kept++; return new Promise(() => undefined); }); // the desk never comes
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('.desk .office')).toBeAttached();
  await expect.poll(() => kept, 'the page asked for the desk').toBeGreaterThan(0);
  await expect(page.locator('.win')).toHaveCount(0);
  expect(await paint()).toEqual(['rgb(42, 90, 156)', '#0f2f5e']);
});

test('a stalled Desk leaves the short phone usable', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.route('**/assets/WithDesk-*.js', () => new Promise(() => undefined));
  const requested = page.waitForRequest('**/assets/WithDesk-*.js');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await requested;
  await page.locator('.strip-wait').waitFor();
  await expect(page.locator('.ph')).toBeVisible();
  await expect(page.locator('.ph-main')).toBeAttached();
  await page.locator('.ph-main').scrollIntoViewIfNeeded();
  await expect(page.locator('.ph-main')).toBeInViewport({ ratio: 1 });
});
