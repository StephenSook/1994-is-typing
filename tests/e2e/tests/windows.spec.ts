// Every window of the old desktop, by keyboard alone: open it, use it, see where the keyboard is, close it, and be back where it began.
import type { Page } from '@playwright/test';
import { expect, test } from './shop.ts';

/** The name of the thing that has the keyboard, as a person who listens hears it. */
const holder = (page: Page) => page.evaluate(() => {
  const el = document.activeElement;
  return !el || el === document.body ? 'nothing' : (el.getAttribute('aria-label') ?? el.closest('label')?.textContent ?? el.textContent ?? '').replace(/[\u2066-\u2069]/g, '').trim();
});

/** Is there a ring or a change of colour, and is the thing on the screen with nothing over it? */
const seen = (page: Page) => page.evaluate(() => {
  const el = document.activeElement!;
  const ring = [getComputedStyle(el), getComputedStyle(el, '::after')].some((s) => (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || (s.content !== 'none' && parseFloat(s.borderTopWidth) >= 3));
  const inked = el.matches('.menu-list button:focus');
  const { left, top, width, height } = el.getBoundingClientRect();
  const over = document.elementFromPoint(Math.min(innerWidth - 2, Math.max(1, left + width / 2)), Math.min(innerHeight - 2, Math.max(1, top + height / 2)));
  return (ring || inked) && !!over && (el.contains(over) || over.contains(el));
});

async function tabTo(page: Page, name: string | RegExp) {
  for (let i = 0; i < 60; i++) {
    const has = await holder(page);
    if (typeof name === 'string' ? has === name : name.test(has)) return expect(await seen(page), `${has} can be seen`).toBe(true);
    await page.keyboard.press('Tab');
  }
  throw Error(`Tab never came to ${String(name)}`);
}

/** Opens a window from the menu, with the arrow keys. */
async function open(page: Page, title: string) {
  await tabTo(page, 'Windows');
  await page.keyboard.press('Enter');
  for (let i = 0; await holder(page) !== title; i++) {
    expect(i, `${title} is in the menu`).toBeLessThan(10);
    await page.keyboard.press('ArrowDown');
  }
  expect(await seen(page)).toBe(true);
  await page.keyboard.press('Enter');
}

/** What a person comes for, in each window. The three without a button are there to be read. */
const JOBS: Record<string, (page: Page, own: string) => Promise<void>> = {
  'The line': async (page, own) => { await expect(page.locator(own)).toContainText('Sample, Ann'); },
  'Shop files': async (page, own) => {
    await tabTo(page, /^\d$/);
    await expect(page.locator(own).getByRole('radio').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator(own).getByRole('radio').nth(1)).toBeChecked();
    await tabTo(page, 'Put it back');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alertdialog')).toBeVisible();
    // The words do not stand on the buttons.
    const at = (what: string) => page.getByRole('alertdialog').locator(what).first().boundingBox();
    const [line, button] = [(await at('p'))!, (await at('button'))!];
    expect(button.y - line.y - line.height).toBeGreaterThanOrEqual(12);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toBeHidden();
    expect(await holder(page)).toBe('Put it back');
  },
  'Learn a program': async (page) => {
    await tabTo(page, /^Nome/);
    await page.keyboard.press('Enter');
    await expect(page.locator(':focus')).toHaveAttribute('aria-pressed', 'true');
  },
  'Proof': async (page, own) => {
    await expect(page.locator(own)).toContainText('SAMPLE, ANN');
    await expect(page.locator(own)).toContainText('This part types.');
  },
  'Will not work if': async (page, own) => { await expect(page.locator(own)).toContainText('It needs a hardware key.'); },
  'Trash': async (page, own) => {
    await tabTo(page, 'Empty the trash');
    await page.keyboard.press('Enter');
    await expect(page.locator(own).getByRole('status')).toHaveText('The trash is empty.');
    await expect(page.locator(own).getByRole('status')).not.toHaveText('The trash is empty.');
    expect(await holder(page)).toBe('Empty the trash');
  },
};

const PROGRAM = async (page: Page, own: string) => {
  await tabTo(page, 'Take the keyboard');
  await page.keyboard.press('Enter');
  const mine = page.getByRole('textbox', { name: 'You have the keyboard' });
  await expect(mine).toBeFocused();
  expect(await seen(page)).toBe(true);
  // Now this key is the old program's own. It must not close the window as well.
  await page.keyboard.press('Escape');
  await expect(mine).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(mine).toBeHidden();
  await expect(page.locator(own).getByRole('button', { name: 'Take the keyboard' })).toBeFocused();
};

/** Two saves, so there is an older copy of the files to go back to. */
async function twoSaves(shop: { afterExample: () => Promise<void>; person: () => Promise<void>; save: { click: () => Promise<void> }; answer: ReturnType<Page['locator']> }) {
  await shop.afterExample();
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
}

test('every window of the desk works by keyboard', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await twoSaves(shop);
  await shop.sitDown();
  const jobs: typeof JOBS = { 'The old program': PROGRAM, ...JOBS };
  await expect(page.locator('.icons button')).toHaveText(Object.keys(jobs));
  for (const [title, job] of Object.entries(jobs)) {
    const own = `.win[aria-label="${title}"]`;
    await test.step(title, async () => {
      await open(page, title);
      await expect(page.locator(own), `${title} takes the keyboard`).toBeFocused();
      expect(await seen(page), `${title} shows it`).toBe(true);
      await job(page, own);
      await page.keyboard.press('Escape');
      await expect(page.locator(own)).toBeHidden();
      expect(await holder(page), `after ${title}`).toBe('Windows');
      // The same from its icon on the desk.
      await tabTo(page, title);
      await page.keyboard.press('Enter');
      await expect(page.locator(own)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator(own)).toBeHidden();
      expect(await holder(page), `after the icon of ${title}`).toBe(title);
    });
  }
  expect((await shop.see()).pressed).toEqual([{ key: 'Esc' }]);
});

test('every window works by keyboard on a phone too, where each one is a page', async ({ page, shop }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoSaves(shop);
  for (const [title, job] of Object.entries(JOBS)) {
    const own = `.sheet[aria-label="${title}"]`;
    await test.step(title, async () => {
      await open(page, title);
      await expect(page.locator(own), `${title} takes the keyboard`).toBeFocused();
      await job(page, own);
      await page.keyboard.press('Escape');
      await expect(page.locator(own)).toBeHidden();
      expect(await holder(page), `after ${title}`).toBe('Windows');
    });
  }
});

test('a copy that is put back says so, and never Saved', async ({ page, shop }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await twoSaves(shop);
  await shop.sitDown();
  const files = await shop.window('Shop files');
  await files.getByRole('radio').nth(1).check();
  await files.getByRole('button', { name: 'Put it back' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Put it back' }).click();
  // The list of the copies has one more, and the line says what it was.
  await expect(files.getByRole('radio')).toHaveCount(3);
  const line = await shop.window('The line');
  await expect(line).toContainText('Copy restored.');
});
