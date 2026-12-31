// Is the public page alive? Opens it like a stranger, types two entries through the real old program, and reads the other pages.
//   ADDRESS=https://... pnpm --filter e2e run alive
/* eslint-disable no-console */
import { chromium, expect } from '@playwright/test';

const address = (process.env.ADDRESS ?? '').replace(/\/$/, '');
if (!/^https:\/\/[\w.-]+$/.test(address)) throw Error('ADDRESS must be https://name, with nothing behind it');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const wrong: string[] = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  page.on('console', (line) => { if (line.type() === 'error') wrong.push(line.text()); });

  const answer = page.locator('.ph-foot').getByRole('status');
  const first = await page.goto(address + '/');
  expect(first?.status(), 'the first page').toBe(200);
  const start = Date.now();
  await page.getByRole('button', { name: 'Start practice' }).first().click({ timeout: 30000 });
  await expect(answer, 'the example').toContainText('Saved in this browser', { timeout: 60000 });
  await page.getByRole('button', { name: 'Your turn' }).click();
  await page.getByRole('button', { name: 'Use an example' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  // The answer of the example is gone first, so the next one belongs to this entry.
  await expect(answer, 'the second entry goes').not.toContainText('Saved', { timeout: 30000 });
  await expect(answer, 'the second entry').toContainText('Saved in this browser', { timeout: 60000 });
  console.log(`two entries went through the old program in ${((Date.now() - start) / 1000).toFixed(1)} s`);

  for (const [path, words] of [['/proof/', 'Does it really work'], ['/join', 'invitation']] as const) {
    const reply = await page.goto(address + path);
    expect(reply?.status(), path).toBe(200);
    await expect(page.getByRole('heading').first(), path).toContainText(words);
  }
  expect(wrong, 'errors in the browser').toEqual([]);
  console.log(`alive: ${address}`);
} finally {
  await browser.close();
}
