// These two lean on what a browser can do: 3D drawing, WebAssembly, workers and storage. So they run in Chromium, Firefox and WebKit.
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
