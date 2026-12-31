import { clean, expect, NO_ADDRESS, test } from './shop.ts';

test('axe finds nothing on a phone, in every state', async ({ page, shop }) => {
  await shop.set({ letter: 30, start: 2500 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Starting the old computer' })).toBeVisible();
  await clean(page, 'a slow start');
  await expect(shop.answer).toContainText('is typing');
  await clean(page, 'typing');
  await expect(shop.answer).toContainText('Saved');
  await clean(page, 'saved');
  await shop.answer.locator('..').getByRole('button', { name: 'Receipt' }).click();
  await clean(page, 'the four checks');
  await shop.button('Your turn').click();
  await clean(page, 'the empty form');
  await shop.field('Name').fill('\u0141');
  await shop.button('More').click();
  await shop.button('Find a record').click();
  await clean(page, 'a wrong letter, and all tools');
  await shop.button('Windows').click();
  await clean(page, 'the menu');
  await page.getByRole('menuitem', { name: 'Shop files' }).click();
  await clean(page, 'a window as a page');
});

test('on a phone each button that can be seen has a name of its own, after Saved', async ({ page, shop }) => {
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  await page.locator('.under-room').scrollIntoViewIfNeeded();
  await expect(page.locator('.under-room .tapes button')).toHaveCount(4);
  const names = await page.locator('button:visible').evaluateAll((all) => all.map((el) => (el.getAttribute('aria-label') ?? el.textContent).trim()));
  expect(names).toEqual(expect.arrayContaining(['Receipt', 'Proof']));
  // The cat is on the bar and again on the picture under the form. It is one cat, and both do the same: it purrs.
  expect(names.filter((name, i) => names.indexOf(name) !== i && name !== 'Shop cat')).toEqual([]);
});

test('axe finds nothing on the desk, with every window', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await shop.afterExample();
  await clean(page, 'the room');
  await shop.sitDown();
  await clean(page, 'the desk');
  for (const name of ['Learn a program', 'Will not work if', 'Trash']) {
    await shop.button('Windows').click();
    await page.getByRole('menuitem', { name }).click();
    await clean(page, name);
    await page.keyboard.press('Escape');
  }
  await shop.button('Take the keyboard').click();
  await expect(page.getByRole('textbox', { name: 'You have the keyboard' })).toBeFocused();
  await clean(page, 'the borrowed keyboard');
});

test('axe finds nothing where the practice copy is offered', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(NO_ADDRESS);
  await expect(shop.button(/^Start practice/)).toBeVisible();
  await clean(page, 'the offer in the room');
  await shop.button('Night').click();
  await clean(page, 'the offer at night');
  await shop.sitDown();
  await clean(page, 'the offer on the desk');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.strip')).toBeVisible();
  await clean(page, 'the offer on a phone');
});

test('everything by keyboard only', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(shop.answer).toContainText('Saved');
  const go = async (name: string | RegExp) => {
    for (let i = 0; i < 60; i++) {
      if (await page.evaluate(([source]) => new RegExp(source!).test((document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').trim()), [name instanceof RegExp ? name.source : `^${name}$`])) return;
      await page.keyboard.press('Tab');
    }
    throw Error(`Tab never came to ${String(name)}`);
  };
  await go('Your turn');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'New customer' })).toBeFocused();
  await go('Use an example');
  await page.keyboard.press('Tab');
  for (const words of ['Sample, Ann', '1 Way', '50010000', 'PE']) { await page.keyboard.type(words); await page.keyboard.press('Enter'); }
  await expect(shop.answer).toContainText('Saved');
  // The place in the page is now the answer, so the next Tab goes on from there.
  await page.keyboard.press('Tab');
  await expect(shop.button('Receipt')).toBeFocused();
  await go('Sit down');
  await page.keyboard.press('Enter');
  await go('Take the keyboard');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'You have the keyboard' })).toBeFocused();
  await page.keyboard.press('x');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'You have the keyboard' })).toBeHidden();
  expect((await shop.see()).pressed).toEqual([{ text: 'x' }]);
});

test('with less movement nothing moves by itself', async ({ page, shop }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await shop.set({ letter: 30 });
  await page.goto('/');
  await expect(shop.answer).toContainText('is typing');
  const moving = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getComputedTiming().duration) > 1).map((a) => (a as CSSAnimation).animationName ?? 'transition'));
  expect(await moving()).toEqual([]);
  await expect(shop.answer).toContainText('Saved');
  expect(await moving()).toEqual([]);
});

test('every place to touch on a phone is 48 pixels high', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.button('More').click();
  const small = await page.locator('button:visible, select:visible, .ph input:visible').evaluateAll((all) => all.flatMap((el) => {
    const { width, height } = el.getBoundingClientRect();
    const area = getComputedStyle(el, '::before');
    const extra = area.content !== 'none' && area.position === 'absolute' ? -parseFloat(area.top) - parseFloat(area.bottom) || 0 : 0;
    return height + extra < 47.5 || width < 44 ? [`${el.getAttribute('aria-label') ?? el.textContent} ${width}x${height + extra}`] : [];
  }));
  expect(small).toEqual([]);
});

test('the page of the proof opens with scripts off, and without its slash', async ({ page, shop, browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, ignoreHTTPSErrors: true });
  const quiet = await context.newPage();
  await quiet.goto('/proof/');
  await expect(quiet.getByRole('heading', { level: 1 })).toHaveText('Does it really work, and how do you know?');
  await context.close();
  await page.goto('/proof');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Does it really work, and how do you know?');
  await clean(page, 'the page of the proof');
  void shop;
});

test('one line can be read without scripts', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1994 Is Typing');
  expect((await page.locator('body').innerText()).length).toBeGreaterThan(40);
  await context.close();
});
