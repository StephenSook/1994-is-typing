// These lean on what a browser can do: 3D drawing, WebAssembly, workers and storage. So they run in Chromium, Firefox and WebKit.
import type { Page } from '@playwright/test';
import { expect, NO_ADDRESS, test } from './shop.ts';

test.use({ viewport: { width: 1280, height: 800 } });

test('the room stands around the real old screen and the real form', async ({ page, shop }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(shop.answer).toContainText('Saved');
  const room = page.locator('.backroom-still img').first();
  expect(await room.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(1000);
  await expect(shop.old).toBeVisible();
  // The old screen lies inside the glass of the monitor, left of the phone.
  const glass = (await page.locator('.room-glass').boundingBox())!;
  const phone = (await page.locator('.ph').boundingBox())!;
  expect(glass.x).toBeGreaterThan(20);
  expect(glass.x + glass.width).toBeLessThan(phone.x);
  await shop.button('Night').click();
  await expect(shop.button('Night')).toHaveAttribute('aria-pressed', 'true');
  await shop.sitDown();
  await expect(await shop.window('Shop files')).toContainText('23');
  await shop.button('Stand up').click();
  await expect(shop.button('Sit down')).toBeFocused();
  await expect(page.locator('.room-place')).not.toHaveAttribute('inert');
});

test('the real old program runs in this browser, and says so', async ({ page, shop }) => {
  test.setTimeout(90000);
  const parts: string[] = [];
  page.on('request', (r) => { if (/wdosbox|sccv|web_bg|worker/.test(r.url())) parts.push(r.url()); });
  await page.goto(NO_ADDRESS);
  await expect(page.getByRole('heading', { name: 'The old computer is not connected yet.' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(parts, 'before the tap').toEqual([]);
  await shop.button(/^Start practice/).click();
  // First the example of the page, then an entry of this person. Each is typed for real and read back from the real file.
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  expect(parts.length).toBeGreaterThan(2);
  await shop.button('Your turn').click();
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
  await expect(shop.answer).toContainText('is typing');
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await expect(shop.answer).toContainText('No shop has it');
  // Nowhere on the page does it say Saved alone.
  expect(await page.getByText('Saved', { exact: true }).count()).toBe(0);
  await shop.sitDown();
  await expect(await shop.window('Shop files')).toContainText('24');
});

/** Acts in the same moment in which the page says "is typing". On a slow computer a look from outside can miss the whole entry. */
const whileTyping = (page: Page, act: 'cut' | 'reload') => page.evaluate((what) => new Promise<void>((done) => {
  const press = (words: string) => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === words && !b.disabled);
    button?.click();
    return !!button;
  };
  let asked = false;
  const look = () => {
    if (!asked && !document.querySelector('.ph-foot [role=status]')?.textContent.includes('is typing')) return;
    if (what === 'reload') { seen.disconnect(); done(); location.reload(); return; }
    asked ||= press('Power strip');
    if (asked && press('Cut it')) { seen.disconnect(); done(); }
  };
  const seen = new MutationObserver(look);
  seen.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  look();
}), act);

test('the power strip cuts the real program in this browser, and the entry is typed again from clean files', async ({ page, shop }) => {
  test.setTimeout(120000);
  const workers: string[] = [];
  page.on('worker', (w) => workers.push(w.url()));
  await page.goto(NO_ADDRESS);
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await expect(shop.button('Power strip')).toBeDisabled();
  await shop.button(/^Start practice/).click();
  await expect(shop.button('Power strip')).toBeEnabled({ timeout: 40000 });
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
  // Twice, because an entry that fails twice by itself is set aside. A person who pulls the plug takes no try away.
  for (const time of [1, 2]) {
    const before = workers.length;
    await whileTyping(page, 'cut');
    await expect(shop.answer).toContainText('Power is off');
    await expect(shop.button('Power strip')).toBeDisabled();
    // The computer itself is gone, and another one comes. This is no picture of a cut.
    await expect.poll(() => workers.length, { message: `a new computer after cut ${time}`, timeout: 40000 }).toBe(before + 1);
  }
  // Now the page itself goes away in the middle. Only this one counts as a try, so there is one more.
  await Promise.all([page.waitForEvent('load'), whileTyping(page, 'reload')]);
  await shop.button(/^Start practice/).click();
  await expect(page.locator('.last')).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.sitDown();
  // 22 old rows and this one: typed four times, and in the file once.
  await expect(await shop.window('Shop files')).toContainText('23');
  await expect(await shop.window('The line')).toContainText('Ann');
});

test('a second tab leaves the practice book alone, and a tab whose book is gone no longer says Saved', async ({ page, shop, context }) => {
  test.setTimeout(90000);
  await page.goto(NO_ADDRESS);
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  // The example leaves by itself after some seconds, and the second tab can take longer. A key keeps it on the page.
  await page.keyboard.press('Shift');
  const other = await context.newPage();
  await other.goto(NO_ADDRESS);
  await other.getByRole('button', { name: /^Start practice/ }).click();
  await expect(other.locator('.offer')).toContainText('It is open in another tab.');
  await expect(shop.answer).toContainText('Saved in this browser');
  // A browser that cannot lock would let the other tab begin a new book. This is what the page writes then.
  await other.evaluate(() => new Promise<void>((done) => {
    const ask = indexedDB.open('1994:practice');
    ask.onsuccess = () => {
      const tx = ask.result.transaction(['shop', 'book', 'line'], 'readwrite');
      for (const name of ['shop', 'book', 'line']) tx.objectStore(name).clear();
      tx.oncomplete = () => { ask.result.close(); localStorage.setItem('1994:practice:set:book', JSON.stringify(crypto.randomUUID())); done(); };
    };
  }));
  await expect(page.locator('.offer')).toContainText('It is open in another tab.');
  await expect(page.getByText('Saved in this browser')).toHaveCount(0);
});

test('an undo waits for its preview, and the keyboard alone is enough', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  await shop.set({ preview: 'never' });
  const undo = page.locator('.answer > .ph-quiet');
  const rings = async () => (await shop.see()).asked.filter((a) => a === 'wake').length;
  const before = await rings();
  await undo.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.undo-say')).toHaveText('This takes a moment.');
  await expect(shop.button('Keep it')).toBeFocused();
  // The bell rang for the machine. Somebody who says no goes on where they were.
  await expect.poll(rings).toBeGreaterThan(before);
  await page.keyboard.press('Enter');
  await expect(undo).toBeFocused();
  await expect(page.locator('.undo-say')).toBeEmpty();
  await shop.set({ preview: 'cannot' });
  await page.keyboard.press('Enter');
  await expect(page.locator('.ph-foot').getByRole('alert')).toHaveText('This entry cannot be undone.');
  await expect(undo).toBeFocused();
  await shop.set({ preview: 'made' });
  await page.keyboard.press('Enter');
  const group = page.getByRole('group', { name: 'Undo this entry?' });
  await expect(group).toContainText('SAMPLE, ANN');
  await expect(group.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await expect(shop.answer).toContainText('Saved');
  await group.getByRole('button', { name: 'Undo' }).focus();
  await page.keyboard.press('Enter');
  await expect(shop.answer).toContainText('This entry was undone');
});
