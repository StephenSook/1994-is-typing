import { readdirSync } from 'node:fs';
import { expect, test, type Shop } from './shop.ts';

const LANGUAGES = ['en', ...readdirSync(new URL('../../../apps/web/src/words/locales', import.meta.url)).filter((file) => file.endsWith('.ts')).map((file) => file.slice(0, -3))];

test.use({ viewport: { width: 360, height: 800 } });

test('Tab reaches Proof and wraps in both directions', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.window('Proof');
  const sheet = page.getByRole('dialog', { name: 'Proof' });
  const close = sheet.getByRole('button', { name: 'Close' });
  const table = sheet.getByRole('group', { name: 'Proof' });
  await expect(table).toBeVisible();
  await close.press('Tab');
  await expect(table).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(table).toBeFocused();
});

test('a question in Shop files keeps the keyboard, and then the sheet has it again', async ({ page, shop }) => {
  await shop.afterExample();
  // A second save, so there is an older copy to go back to.
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  await shop.window('Shop files');
  const sheet = page.getByRole('dialog', { name: 'Shop files' });
  await sheet.getByRole('radio').nth(1).check();
  const restore = sheet.getByRole('button', { name: 'Put it back' }).first();
  await restore.press('Enter');
  const question = page.getByRole('alertdialog');
  const keep = question.getByRole('button', { name: 'Keep it' });
  const yes = question.getByRole('button', { name: 'Put it back' });
  await expect(keep).toBeFocused();
  for (const [key, there] of [['Shift+Tab', yes], ['Tab', keep], ['Tab', yes], ['Tab', keep], ['Shift+Tab', yes], ['Shift+Tab', keep]] as const) {
    await page.keyboard.press(key);
    await expect(there, key).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(restore).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(sheet.getByRole('button', { name: 'Close' })).toBeFocused();
});

async function take(shop: Shop) {
  await shop.afterExample();
  const desk = shop.button('Desk');
  await desk.click();
  await desk.page().getByRole('menuitem', { name: 'Take the keyboard' }).click();
  return shop.button('Give it back');
}

test('giving back the keyboard returns focus to Desk', async ({ shop }) => {
  const give = await take(shop);
  await give.press('Enter');
  await expect(give).toHaveCount(0);
  await expect(shop.button('Desk')).toBeFocused();
});

test('giving back the keyboard leaves focus on a form field', async ({ shop }) => {
  const give = await take(shop);
  await expect(give).toBeVisible();
  const name = shop.field('Name');
  await name.focus();
  await expect(name).toBeFocused();
  await give.evaluate(el => (el as HTMLElement).click());
  await expect(give).toHaveCount(0);
  await expect(name).toBeFocused();
});

test('phone users can turn off letter keys', async ({ page, shop }) => {
  await shop.afterExample();
  const sound = shop.button('Sound');
  const next = (await sound.getAttribute('aria-pressed')) === 'true' ? 'false' : 'true';
  await sound.press('m');
  await expect(sound).toHaveAttribute('aria-pressed', next);
  await shop.button('Desk').click();
  const keys = page.getByRole('menuitemcheckbox', { name: 'Letter keys' });
  await expect(keys).toBeChecked();
  await keys.click();
  await sound.press('m');
  await expect(sound).toHaveAttribute('aria-pressed', next);
});

test('Give it back describes the seconds without a live region', async ({ shop }) => {
  const give = await take(shop);
  await expect(give).toHaveAccessibleDescription(/^\d+ seconds?$/);
  expect(await give.evaluate(el => !!el.closest('[aria-live]:not([aria-live=off]), [role=status], [role=alert]'))).toBe(false);
});

test('both menus fit at 360 pixels with normal and double text', async ({ page, shop }) => {
  await shop.afterExample();
  const normal = 20;
  for (const size of [normal, 2 * normal]) {
    // The bar has a size of its own, so larger letters at the root do not reach it. A browser that makes only the words larger does.
    await page.evaluate((letters) => {
      const larger = new CSSStyleSheet();
      larger.replaceSync(`.bar { font-size: ${letters}px !important; line-height: 1.2 !important; }`);
      document.adoptedStyleSheets = letters === 20 ? [] : [larger];
      window.dispatchEvent(new Event('resize'));
    }, size);
    for (const name of ['Desk', 'Windows']) {
      await shop.button(name).click();
      const menu = page.getByRole('menu', { name });
      await expect(menu).toBeVisible();
      const rows = await menu.locator('button').evaluateAll((all) => all.map((el) => ({ size: getComputedStyle(el).fontSize, cut: el.scrollWidth - el.clientWidth })));
      expect(rows.length, name).toBeGreaterThan(2);
      for (const row of rows) expect.soft(row, `${name} ${size}`).toEqual({ size: `${size}px`, cut: 0 });
      const box = (await menu.boundingBox())!;
      expect.soft(box.x, `${name} ${size}`).toBeGreaterThanOrEqual(0);
      expect.soft(box.x + box.width, `${name} ${size}`).toBeLessThanOrEqual(360);
      expect.soft(box.y + box.height, `${name} ${size}`).toBeLessThanOrEqual(800);
      await page.keyboard.press('Escape');
    }
  }
});

// Only larger letters may take a second line.
test('the bar is one line at 360 pixels in every language', async ({ browser }) => {
  expect(LANGUAGES.length).toBeGreaterThan(10);
  for (const locale of LANGUAGES) {
    const page = await browser.newPage({ locale });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('.bar .menu')).toHaveCount(2);
    await page.evaluate(() => document.fonts.ready);
    expect.soft((await page.locator('.bar').boundingBox())!.height, locale).toBe(48);
    await page.close();
  }
});

for (const locale of LANGUAGES) {
  test(`the last line of each menu can be reached on a short phone with double text: ${locale}`, async ({ browser }) => {
    const page = await browser.newPage({ locale, viewport: { width: 360, height: 568 } });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('.bar .menu')).toHaveCount(2);
    await page.evaluate(() => {
      const larger = new CSSStyleSheet();
      larger.replaceSync('.bar { font-size: 40px !important; line-height: 1.2 !important; }');
      document.adoptedStyleSheets = [larger];
    });
    for (const height of [568, 640]) {
      await page.setViewportSize({ width: 360, height });
      for (const which of [0, 1]) {
        await page.locator('.bar .menu > button').nth(which).click();
        const list = page.locator('.menu-list');
        const at = `${height} menu ${which}`;
        const box = (await list.boundingBox())!;
        expect.soft(box.y + box.height, at).toBeLessThanOrEqual(height);
        // A finger draws the list up, and then the last line is there to be pressed. The example goes on meanwhile, and the list can get one more line.
        await list.hover();
        await expect.soft.poll(async () => {
          await page.mouse.wheel(0, 5000);
          return list.locator('button').last().evaluate((el) => {
            const r = el.getBoundingClientRect();
            return r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 4));
          });
        }, { message: at, timeout: 2000 }).toBe(true);
        await page.keyboard.press('Escape');
        await expect(list).toHaveCount(0);
      }
    }
    await page.close();
  });
}

test.describe('room', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('reduced motion stops a running saver', async ({ page, shop }) => {
    await page.clock.install();
    await shop.afterExample();
    await shop.sitDown();
    while (await page.locator('.win-close').count()) await page.locator('.win-close').first().press('Enter');
    await page.clock.fastForward(46000);
    const saver = page.locator('.saver');
    await expect(saver).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(saver).toHaveCount(0);
    await page.clock.fastForward(46000);
    await expect(saver).toHaveCount(0);
    // The answer changes at once, but the page hears of it with the next picture. Time may only go on after that, or nobody waits for the saver yet.
    await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { document.body.dataset.heard = 'yes'; }));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(page.locator('body')).toHaveAttribute('data-heard', 'yes');
    await page.clock.fastForward(46000);
    await expect(saver).toBeVisible();
  });

  test('Sound tape changes its icon', async ({ shop }) => {
    await shop.afterExample();
    const sound = shop.button('Sound');
    const next = (await sound.getAttribute('aria-pressed')) === 'true' ? 'false' : 'true';
    const icon = sound.locator('svg');
    await expect(icon).toBeVisible();
    const before = await icon.innerHTML();
    await sound.click();
    await expect(sound).toHaveAttribute('aria-pressed', next);
    expect(await icon.innerHTML()).not.toBe(before);
  });

  test('the byte strip reads the visible hex pairs in order', async ({ page, shop }) => {
    await shop.afterExample();
    await shop.sitDown();
    const bytes = page.locator('.bytes');
    await expect(bytes).toBeVisible();
    const pairs = await bytes.locator('i').allTextContents();
    expect(pairs.length).toBeGreaterThan(0);
    expect(await bytes.ariaSnapshot()).toContain(pairs.join(' '));
  });

  test('Proof supersedes the pending drawer', async ({ page, shop }) => {
    await shop.afterExample();
    await page.locator('[data-thing=drawer]').evaluate(el => {
      (el as HTMLElement).click();
      document.querySelector<HTMLElement>('[data-thing=receipt]')!.click();
    });
    await shop.button('Stand up').waitFor();
    await page.waitForTimeout(500);
    await expect(page.locator('.win[data-front]')).toHaveId('win-proof');
  });

  test('while a question is open nothing behind it can be pressed', async ({ page, shop }) => {
    await shop.afterExample();
    const drawer = page.locator('[data-thing=drawer]');
    const at = (await drawer.boundingBox())!;
    const middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    await page.locator('[data-thing=power]').click();
    const question = page.getByRole('alertdialog');
    const box = (await question.boundingBox())!;
    expect(middle.x < box.x || middle.x > box.x + box.width || middle.y < box.y || middle.y > box.y + box.height, 'the drawer is beside the question').toBe(true);
    await page.mouse.click(middle.x, middle.y);
    // The press took the keyboard from the question. Single keys still sleep, and Tab only finds the question.
    await page.keyboard.press('z');
    await page.waitForTimeout(600);
    await expect(page.locator('#win-files')).toHaveCount(0);
    await expect(shop.button('Stand up')).toHaveCount(0);
    await expect(question).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(question.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(page.locator('[data-thing=power]')).toBeFocused();
    await page.mouse.click(middle.x, middle.y);
    await expect(page.locator('#win-files')).toBeVisible();
  });

  // The power strip can be pressed in two places: the thing in the room, and its tape under the monitor.
  for (const place of ['[data-thing=power]', '[data-tape=power]']) {
    test(`Power cancels the pending drawer, so nothing opens behind its question: ${place}`, async ({ page, shop }) => {
      await shop.afterExample();
      await page.locator('[data-thing=drawer]').evaluate((el, power) => {
        (el as HTMLElement).click();
        document.querySelector<HTMLElement>(power)!.click();
      }, place);
      await page.waitForTimeout(500);
      await expect(page.locator('#win-files')).toHaveCount(0);
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expect(page.getByRole('alertdialog').getByRole('button').first()).toBeFocused();
    });
  }

  test('sitting down cancels the drawer and it can be opened again', async ({ page, shop }) => {
    await shop.afterExample();
    const drawer = page.locator('[data-thing=drawer]');
    await drawer.evaluate(el => {
      (el as HTMLElement).click();
      document.querySelector<HTMLElement>('[data-tape=sit]')!.click();
    });
    await shop.button('Stand up').waitFor();
    await page.waitForTimeout(500);
    const front = page.locator('.win[data-front]');
    await expect(front).toHaveId('win-program');
    await shop.button('Stand up').click();
    await drawer.click();
    await expect(front).toHaveId('win-files');
  });
});
