// /setup in a real browser, with real old programs from this repo. The files are only read, never run.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const repo = join(import.meta.dirname, '../../..');
const temp = mkdtempSync(join(tmpdir(), 'setup-'));
/** The folder as a shop has it: the program and its files together. */
const shop = (id: string) => {
  const to = join(temp, id.toUpperCase());
  mkdirSync(to, { recursive: true });
  for (const part of ['files', 'book']) cpSync(join(repo, 'programs', id, part), to, { recursive: true });
  return to;
};
const folder = (page: Page) => page.locator('input[type=file][webkitdirectory]');
const file = (page: Page) => page.locator('input[type=file]:not([webkitdirectory])');
const verdict = (page: Page) => page.locator('.verdict');
const row = (page: Page, point: string) => page.locator(`.grid [data-point="${point}"]`);
const GOOD = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no' };
async function answer(page: Page, change: Partial<typeof GOOD> = {}, letters = 'pt') {
  for (const [point, value] of Object.entries({ ...GOOD, ...change })) await page.locator(`[data-point="${point}"] input[value="${value}"]`).check();
  await page.locator('.questions select').selectOption(letters);
}
const noFaults = async (page: Page) => { expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join()}`)).toEqual([]); };
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Who sticks out, for the message of a failed test. */
const outside = (page: Page) => page.evaluate(() => [...document.querySelectorAll('main *, .top *')].filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; }).slice(0, 6).map((e) => `${e.tagName}.${e.className} ${e.textContent?.slice(0, 30)}`).join(' | '));
const pagesOf = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length;

test('a real program folder is read on this computer, and nothing of it is sent', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/setup/');
  await expect(verdict(page)).toHaveText('Questions left: 7');
  await answer(page);
  // Without the folder it never says a plain yes.
  await expect(verdict(page)).toHaveText('Works with limits');
  await expect(row(page, 'files')).toHaveAttribute('data-mark', 'notTried');
  const asked: { url: string; method: string; body: string | null }[] = [];
  page.on('request', (r) => asked.push({ url: new URL(r.url()).pathname, method: r.method(), body: r.postData() }));
  await folder(page).setInputFiles(shop('sccv'));
  await expect(verdict(page)).toHaveText('Works');
  await expect(row(page, 'files')).toContainText('We can read all dBase tables in the folder: 23.');
  await expect(row(page, 'system')).toContainText('SCCV.EXE');
  await expect(page.locator('.not-seen')).toContainText('Runtime error 200');
  await expect(page.locator('.person')).toContainText('Nobody has run your program here yet.');
  // The worker and our own reader were fetched, and that was all.
  expect(asked.length).toBeGreaterThan(0);
  for (const { url, method, body } of asked) { expect(url).toMatch(/^\/assets\/(doctor\.worker|watch_bg)/); expect([method, body]).toEqual(['GET', null]); }
  await noFaults(page);
  expect(errors).toEqual([]);
  await page.getByRole('button', { name: 'Take out' }).click();
  await expect(verdict(page)).toHaveText('Works with limits');
});

test('the cash register gets its limits, each with a reason', async ({ page }) => {
  await page.goto('/setup/');
  await answer(page, {}, 'en');
  await folder(page).setInputFiles(shop('dhpos'));
  await expect(row(page, 'serial')).toContainText('COM1');
  await expect(row(page, 'files')).toContainText('No dBase table.');
  await expect(verdict(page)).toHaveText('Works with limits');
});

test('rented_program_upload_stops', async ({ page }) => {
  await page.goto('/setup/');
  await answer(page);
  await folder(page).setInputFiles(shop('sccv'));
  await page.getByLabel('Maker of the program').fill('Sample Software');
  await page.getByLabel('Country of the shop').selectOption('BR');
  await page.getByLabel('Drive letter it lived on').selectOption('C');
  await expect(page.locator('.step')).toContainText('The upload is not open yet, so nothing was sent.');
  await expect(page.locator('.sheet dl')).toContainText('Sample Software');
  await page.getByRole('radio', { name: 'We rent it' }).check();
  await expect(verdict(page)).toHaveText('Leave it alone, or replace it');
  await expect(row(page, 'own')).toContainText('Ask its maker.');
  await expect(page.locator('.step')).toHaveText('This stops here. This program will not be uploaded.');
  await expect(page.getByLabel('Maker of the program')).toHaveCount(0);
  await noFaults(page);
});

test('one screen saved as text answers for the screens and shows its keys, and a picture is refused', async ({ page }) => {
  await page.goto('/setup/');
  const { screens } = JSON.parse(readFileSync(join(repo, 'apps/web/test/look/frames/sccv.json'), 'utf8')) as { screens: { step: string; cells: string }[] };
  const cells = Buffer.from(screens.find((s) => s.step === 'main-menu')!.cells, 'base64');
  const text = Buffer.concat(Array.from({ length: 25 }, (_, r) => Buffer.concat([cells.subarray(r * 80, r * 80 + 80), Buffer.from('\r\n')])));
  await file(page).setInputFiles({ name: 'MENU.TXT', mimeType: 'text/plain', buffer: text });
  await expect(row(page, 'keys')).toContainText('F1 Espaco de Disco, F2 Calculadora');
  await expect(page.locator('[data-point="screen"] input[value="letters"]')).toBeChecked();
  await expect(verdict(page)).toHaveText('Questions left: 6');
  await file(page).setInputFiles({ name: 'ERROR.TXT', mimeType: 'text/plain', buffer: Buffer.from('C:\\SHOP>GO\r\nRuntime error 200 at 0D3A:0091.\r\n') });
  await expect(row(page, 'error200')).toContainText('the computer is too fast');
  await file(page).setInputFiles(join(repo, 'apps/web/public/room/room-day-phone.avif'));
  await expect(page.getByText('This is not text.')).toBeVisible();
  await expect(row(page, 'error200')).toHaveCount(0);
});

test('a folder over 20 MB is not read', async ({ page }) => {
  const big = join(temp, 'BIG');
  mkdirSync(big, { recursive: true });
  writeFileSync(join(big, 'A.DAT'), Buffer.alloc(20_000_001));
  await page.goto('/setup/');
  await folder(page).setInputFiles(big);
  await expect(page.getByText(/^This folder has more than .20 MB./)).toBeVisible();
  await expect(row(page, 'files')).toHaveAttribute('data-mark', 'notTried');
});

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
  await expect(row(page, 'system')).toContainText('POS.EXE');
});

test('all of it works with the keyboard alone', async ({ page }) => {
  await page.goto('/setup/');
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Choose folder' })).toBeFocused();
  await page.keyboard.press('Enter');
  await (await chooser).setFiles(shop('sccv'));
  await expect(page.getByRole('button', { name: 'Take out' })).toBeVisible();
  await page.keyboard.press('Tab'); // take out
  await page.keyboard.press('Tab'); // choose text file
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); await page.keyboard.press('Space'); }
  await expect(verdict(page)).toHaveText('Questions left: 1');
  await page.keyboard.press('Tab');
  await expect(page.locator('.questions select')).toBeFocused();
});

for (const lang of ['en', 'ar'] as const) for (const scheme of ['light', 'dark'] as const) {
  test(`no fault and no sideways scroll: ${lang}, ${scheme}`, async ({ browser }) => {
    const context = await browser.newContext({ locale: lang, colorScheme: scheme, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    await page.goto('/setup/');
    await answer(page, { job: 'change' });
    await folder(page).setInputFiles(shop('dhpos'));
    await expect(row(page, 'serial')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    await noFaults(page);
    for (const width of [320, 390, 768, 1024, 1440]) { await page.setViewportSize({ width, height: 844 }); expect(await sideways(page), String(width)).toBe(0); }
    for (const target of await page.locator('button:visible, .choices label, select, .field input').all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'));
    for (const width of [390, 1280]) { await page.setViewportSize({ width, height: 844 }); expect(await sideways(page), `${width}, large letters: ${await outside(page)}`).toBeLessThanOrEqual(0); }
    await context.close();
  });
}

test('the sheet prints on one page in every language, also with the most on it', async ({ browser }) => {
  test.setTimeout(120_000);
  const worst = join(temp, 'WORST');
  mkdirSync(worst, { recursive: true });
  cpSync(shop('dhpos'), worst, { recursive: true });
  writeFileSync(join(worst, 'GO.BAT'), 'SET KEY=HASP\r\nCOPY BILL.TXT LPT1\r\n');
  writeFileSync(join(worst, 'HASPDOS.SYS'), 'x');
  writeFileSync(join(worst, 'CRT.EXE'), Buffer.from('MZ' + '\0'.repeat(40) + '\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1', 'latin1'));
  const langs = readdirSync(join(repo, 'apps/web/src/setup/words')).map((f) => f.replace('.ts', ''));
  expect(langs.length).toBeGreaterThan(0);
  for (const locale of langs) {
    const context = await browser.newContext({ locale, colorScheme: 'dark', ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/setup/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await answer(page, { screen: 'unsure', key: 'unsure', pcs: 'unsure', own: 'unsure', job: 'change', years: 'yes' }, 'he');
    await folder(page).setInputFiles(worst);
    for (const point of ['error200', 'serial', 'print', 'key'] as const) await expect(row(page, point).last()).toBeVisible();
    await page.locator('.owner input').fill('Sample Software and Sons, Limited');
    await page.locator('.owner select').nth(0).selectOption('BA');
    await page.locator('.owner select').nth(2).selectOption('C');
    for (const format of ['A4', 'Letter'] as const) expect(pagesOf(await page.pdf({ format, preferCSSPageSize: false })), `${locale} ${format}`).toBe(1);
    await context.close();
  }
});
