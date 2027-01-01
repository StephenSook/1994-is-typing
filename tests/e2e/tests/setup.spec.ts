// The two things of /setup that a test can only do in Chromium: drop a real folder from the disk, and print to a file.
// Everything else is in setup.every-browser.spec.ts.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { fillAll, pick, repo, row, shop } from './setup-shop';

const pagesOf = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length;

test('a folder can be dropped too, with every file in it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const from = shop('dhpos');
  // Chrome gives the names of a folder in parts of 100.
  for (let i = 0; i < 230; i++) writeFileSync(join(from, `OLD${i}.TMP`), 'x');
  await page.goto('/setup/');
  const box = (await page.locator('.drop').first().boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: box.x + 40, y: box.y + 20, data: { items: [], files: [from], dragOperationsMask: 1 } });
  await expect(page.locator('.said').first()).toContainText(`${readdirSync(from).length} files`);
  await pick(page, 'POS.EXE');
  await expect(row(page, 'system')).toContainText('POS.EXE');
});

test('the sheet prints on one page in every language, also with the most on it', async ({ browser }) => {
  test.setTimeout(120_000);
  const langs = readdirSync(join(repo, 'apps/web/src/setup/words')).map((f) => f.replace('.ts', ''));
  expect(langs.length).toBeGreaterThan(0);
  for (const locale of langs) {
    const context = await browser.newContext({ locale, colorScheme: 'dark', ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/setup/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await fillAll(page);
    for (const format of ['A4', 'Letter'] as const) expect(pagesOf(await page.pdf({ format, preferCSSPageSize: false })), `${locale} ${format}`).toBe(1);
    await context.close();
  }
});
