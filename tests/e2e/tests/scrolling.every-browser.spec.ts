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
  const failed = fail && page.waitForEvent('requestfailed', r => /\/assets\/WithDesk-.*\.js$/.test(r.url()));
  await page.route('**/assets/WithDesk-*.js', route => {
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

for (const [width, height, scale] of [[768,720,100],[844,390,100],[390,844,100],[320,480,200],[320,480,100]] as const) test('4 the result reaches the screen while later is held at ' + width + ' scale ' + scale, async ({ page, shop }) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }));
  let held = false;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/assets/later-*.js', async route => { held = true; await pending; await route.continue(); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => held).toBe(true);
  await page.locator('.bar-sound').waitFor();
  await page.evaluate(size => { document.documentElement.style.fontSize = size + '%'; }, scale);
  const long = width === 320 && scale === 100;
  const groups = (n: number) => Array(n).fill('WWWWW').join(' ');
  await shop.person(long ? groups(6) : 'Silva');
  if (long) {
    await page.locator('.ph-more').click();
    for (const [name, count] of [['address',7],['city',3]] as const)
      await page.locator('[name=' + name + ']').fill(groups(count));
  }
  await page.evaluate(() => { Reflect.deleteProperty(document, 'visibilityState'); document.dispatchEvent(new Event('visibilitychange')); });
  await shop.save.evaluate(el => el.addEventListener('click', () => scrollTo(0, 0), { once: true }));
  await shop.save.click();
  await expect(shop.answer.locator('.answer-title')).toHaveText('Saved');
  await expect(page.locator('.answer-line')).toHaveText("Found in the shop's file. 1 new row. 22 old rows the same.");
  await settle(page);
  const measure = () => page.locator('.answer-title').evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return { key: el.closest('.answer')?.getAttribute('data-key') ?? null, top: r.top, bottom: r.bottom,
      hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
  });
  const sizes = () => page.locator('.ph-rows .row-value').evaluateAll(values =>
    values.map(value => [value.clientWidth, value.clientHeight]));
  const rows = await sizes();
  const result = await measure();
  console.warn('MEASURE 4', width, JSON.stringify(result));
  expect(result).toMatchObject({ key: 'saved', hit: true });
  expect(result.top >= 0 && result.bottom <= height).toBe(true);
  expect(await page.locator('.checks-open').count()).toBe(0);
  expect.soft(await page.locator('.ph-rows .row').count()).toBe(long ? 5 : 3);
  release();
  await page.locator('.checks-open').waitFor();
  await settle(page);
  const loaded = await measure();
  console.warn('RELEASE', width, result.top, loaded.top);
  expect(loaded).toEqual(result);
  if (long) expect(await sizes()).toEqual(rows);
});

test('the small viewport cannot put Save over State', async ({ page, shop }) => {
  await page.setViewportSize({ width: 768, height: 575 });
  await shop.afterExample();
  await keyboard(page, 640);
  await shop.field('State').focus();
  await settle(page);
  const result = await state(page);
  console.warn('SMALL', JSON.stringify(result));
  expect(result.visible && result.bottom <= result.save).toBe(true);
  expect(await page.locator('.ph-foot').evaluate(e => getComputedStyle(e).position)).not.toBe('sticky');
});

test('a focused Save button is never followed', async ({ page, shop }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await shop.afterExample();
  await shop.save.focus();
  await page.evaluate(() => window.scrollTo(0, 0));
  await keyboard(page, 190);
  await expect(shop.save).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

for (const action of ['touch', 'scroll', 'type', 'scrollbar', 'inner']) test('a pending save respects ' + action, async ({ page, shop }) => {
  if (action !== 'inner') await page.setViewportSize({ width: 844, height: 390 });
  await shop.afterExample();
  await shop.set({ hold: true });
  await shop.person('Silva');
  await shop.save.click();
  await page.locator('.answer[data-key=checking]').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  if (action === 'touch') await page.dispatchEvent('.bar', 'pointerdown', { pointerType: 'touch' });
  if (action === 'type') await page.keyboard.press('x');
  if (action === 'scroll') await page.mouse.wheel(0, 42);
  await settle(page);
  const position = () => page.evaluate(() => [scrollY, document.querySelector('.ph')!.scrollTop]);
  if (action === 'scrollbar' || action === 'inner') {
    await page.evaluate(inner => (inner ? document.querySelector('.ph')! : window).scrollTo(0, 25), action === 'inner');
    await settle(page);
    expect((await position())[action === 'inner' ? 1 : 0]).toBe(25);
  }
  const before = await position();
  await shop.set({ hold: false });
  await page.locator('.answer[data-key=saved]').waitFor();
  await settle(page);
  expect(await position()).toEqual(before);
});

test('a repeated result after reconnect is not another reveal', async ({ page, shop }) => {
  const { enter, snapshot } = await import('../grid/run.ts');
  await shop.set({ hold: true });
  await enter(page);
  await page.evaluate(() => {
    const scroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function(options) {
      if (this.matches('.answer-say')) document.body.dataset.reveals =
        (document.body.dataset.reveals ?? '') + this.closest('.answer')!.getAttribute('data-key') + ' ';
      scroll.call(this, options);
    };
  });
  await shop.set({ hold: true });
  await shop.save.click();
  await page.locator('.answer[data-key=checking]').waitFor();
  await shop.set({ hold: false });
  await page.locator('.checks-open').waitFor();
  const received = page.waitForEvent('websocket').then(socket => socket.waitForEvent('framereceived', event => String(event.payload).includes('"t":"keyboard"')));
  await shop.act('drop');
  await received;
  await page.locator('.checks-open').waitFor();
  await settle(page);
  for (const state of ['checking', 'saved', 'unsure', 'checking', 'unsure']) {
    await snapshot(page, state);
    // A previously proved job whose proof went away says Checking again.
    const expected = state === 'checking' ? 'refreshing' : state;
    await page.locator('.answer[data-key=' + expected + ']').waitFor();
  }
  expect(await page.locator('body').getAttribute('data-reveals')).toBe('saved unsure ');
});

test('typing P in State leaves the layout alone', async ({ page, shop }) => {
  await shop.afterExample();
  const field = shop.field('State');
  await field.focus();
  await settle(page);
  const measure = () => field.evaluate(el => {
    const form = el.closest('form')!;
    return [getComputedStyle(form).overflowY, form.clientHeight, el.getBoundingClientRect().top];
  });
  const before = await measure();
  await field.press('P');
  await settle(page);
  await expect(page.locator('.ph-note')).not.toBeEmpty();
  expect(await measure()).toEqual(before);
});

for (const selector of ['.find input', '.tool-language select']) test('shorten at ' + selector, async ({ page, shop }) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await shop.afterExample();
  await page.locator('.ph-more').click();
  await page.locator('.extras button.tool').last().click();
  const field = page.locator(selector);
  await field.focus();
  await settle(page);
  await page.setViewportSize({ width: 768, height: 720 });
  await settle(page);
  const result = await field.evaluate(el => {
    const r = el.getBoundingClientRect(), footer = el.closest('form')!.querySelector('footer')!;
    return { focused: el === document.activeElement, top: r.top, bottom: r.bottom, save: footer.getBoundingClientRect().top,
      position: getComputedStyle(footer).position,
      clear: [r.top+1,r.bottom-1].every(y => el.contains(document.elementFromPoint(r.x+r.width/2,y))) };
  });
  console.warn('SHORT', selector, JSON.stringify(result));
  expect(result).toMatchObject({ focused: true, position: 'static', clear: true });
  expect(result.bottom).toBeLessThanOrEqual(result.save);
});
