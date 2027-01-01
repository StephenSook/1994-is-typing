// /setup in every browser, with real old programs from this repo. The files are only read, never run.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { answer, file, fillAll, folder, repo, row, shop, temp, verdict } from './setup-shop';

const noFaults = async (page: Page) => { expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join()}`)).toEqual([]); };
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** Who sticks out, for the message of a failed test. */
const outside = (page: Page) => page.evaluate(() => [...document.querySelectorAll('main *, .top *')].filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; }).slice(0, 6).map((e) => `${e.tagName}.${e.className} ${e.textContent?.slice(0, 30)}`).join(' | '));

/** Everything that leaves the page from now on, with its whole address. Safari reads a chosen file through an address in its own memory, blob:, which no other computer has. */
const outgoing = (page: Page) => {
  const asked: { url: string; method: string; body: string | null }[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('blob:')) asked.push({ url: r.url(), method: r.method(), body: r.postData() }); });
  return asked;
};
/** Our worker and both parts of our reader, each by its plain address on our own site. Nothing else, and the same for every folder. */
const onlyOurReader = (page: Page, asked: ReturnType<typeof outgoing>) => {
  const home = new URL(page.url()).origin;
  const names = asked.map(({ url, method, body }) => {
    expect([method, body]).toEqual(['GET', null]);
    const name = /^\/assets\/(doctor\.worker|watch_bg|web_bg)[\w.-]*$/.exec(url.startsWith(home + '/') ? url.slice(home.length) : '')?.[1];
    expect(name, url).toBeTruthy();
    return name;
  });
  expect([...new Set(names)].sort()).toEqual(['doctor.worker', 'watch_bg', 'web_bg']);
};

test('a real program folder is read on this computer, and nothing of it is sent', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/setup/');
  await expect(verdict(page)).toHaveText('Questions left: 7');
  await answer(page);
  // Without the folder it says no kind of yes, and names what is missing.
  await expect(verdict(page)).toHaveText('We cannot say yet');
  await expect(page.locator('.person')).toHaveText(/^Still missing: \u2068Your program's folder\u2069$/);
  await expect(row(page, 'files')).toHaveAttribute('data-mark', 'notTried');
  const asked = outgoing(page);
  await folder(page).setInputFiles(shop('sccv'));
  await expect(verdict(page)).toHaveText('Should work');
  await expect(row(page, 'files')).toContainText('We can read all dBase tables in the folder: 23.');
  await expect(row(page, 'system')).toContainText('SCCV.EXE');
  await expect(page.locator('.not-seen')).toContainText('Runtime error 200');
  await expect(page.locator('.person')).toContainText('Nobody has run your program here yet.');
  onlyOurReader(page, asked);
  await noFaults(page);
  expect(errors).toEqual([]);
  await page.getByRole('button', { name: 'Take out the folder' }).click();
  await expect(verdict(page)).toHaveText('We cannot say yet');
});

test('the cash register gets no yes, for nobody has read its own kind of files', async ({ page }) => {
  await page.goto('/setup/');
  await answer(page, {}, 'en');
  await folder(page).setInputFiles(shop('dhpos'));
  await expect(row(page, 'serial')).toContainText('COM1');
  await expect(row(page, 'files')).toContainText('No dBase table.');
  await expect(verdict(page)).toHaveText('We cannot say yet');
  await expect(page.locator('.person')).toHaveText(/^Still missing: \u2068Files\u2069$/);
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

test('all of it works with the keyboard alone', async ({ page, browserName }) => {
  // Safari walks over buttons and choices only with Option held down, unless the setting of the Mac says otherwise.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.goto('/setup/');
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press(tab);
  await page.keyboard.press(tab);
  await expect(page.getByRole('button', { name: 'Choose folder' })).toBeFocused();
  await page.keyboard.press('Enter');
  await (await chooser).setFiles(shop('sccv'));
  await expect(page.getByRole('button', { name: 'Take out the folder' })).toBeVisible();
  await page.keyboard.press(tab); // take out
  await page.keyboard.press(tab); // choose text file
  for (let i = 0; i < 6; i++) { await page.keyboard.press(tab); await page.keyboard.press('Space'); }
  await expect(verdict(page)).toHaveText('Questions left: 1');
  await page.keyboard.press(tab);
  await expect(page.locator('.questions select')).toBeFocused();
  await page.keyboard.type('Port');
  await expect(page.locator('.questions select')).toHaveValue('pt');
  await expect(verdict(page)).toHaveText('Should work');

  // On to a control, never with the mouse. The links of the sheet stand between.
  const reach = async (target: Locator) => {
    for (let i = 0; i < 40; i++) { await page.keyboard.press(tab); if (await target.evaluate((e) => e === document.activeElement)) return; }
    throw new Error(`the keyboard does not reach ${target}`);
  };
  await page.evaluate(() => { Object.assign(window, { printed: 0, print: () => { (window as unknown as { printed: number }).printed++; } }); });
  await reach(page.getByRole('button', { name: 'Print this sheet' }));
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await reach(page.getByLabel('Maker of the program'));
  await page.keyboard.type('Sample Software');
  await reach(page.getByLabel('Country of the shop'));
  await page.keyboard.type('Braz');
  await expect(page.getByLabel('Country of the shop')).toHaveValue('BR');
  await reach(page.getByLabel('Drive letter it lived on'));
  await page.keyboard.type('C');
  await expect(page.locator('.step')).toContainText('Everything is here.');

  await file(page).setInputFiles({ name: 'MENU.TXT', mimeType: 'text/plain', buffer: Buffer.from('F1 Help\r\n') });
  await expect(row(page, 'keys')).toContainText('F1 Help');
  for (const name of ['Take out the folder', 'Take out the screen', 'Start again']) {
    // From the top of the page, as a person who starts over does.
    await page.evaluate(() => { const top = document.querySelector('h1')!; top.focus(); });
    await reach(page.getByRole('button', { name }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }
  await expect(verdict(page)).toHaveText('Questions left: 7');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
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

test('a damaged table is named, with what our reader has against it', async ({ page }) => {
  await page.goto('/setup/');
  await answer(page);
  const asked = outgoing(page);
  await folder(page).setInputFiles(shop('fluxo'));
  await expect(row(page, 'files')).toContainText('We can read 6 of 7 dBase tables. Our reader finds damage in: \u2068IMPRESS.DBF\u2069.');
  await expect(verdict(page)).toHaveText('Should work, with limits');
  // The same is fetched as for a whole folder, so it tells nobody that a table is damaged.
  onlyOurReader(page, asked);
});

test('a licence that only the owner has read is their word, not our check', async ({ page }) => {
  await page.goto('/setup/');
  await answer(page);
  await expect(row(page, 'own')).toContainText('your word');
  await expect(row(page, 'own')).toHaveAttribute('data-mark', 'yourWord');
});

test('a page that cannot start its worker says so, and does not wait for ever', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { Worker: function Worker() { throw new Error('not allowed'); } }); });
  await page.goto('/setup/');
  await folder(page).setInputFiles(shop('sccv'));
  await expect(page.locator('.said').first()).toHaveText(/^Our reader did not start\. Load this page again/);
});

test('a reader that does not arrive is said too', async ({ page }) => {
  await page.route(/web_bg/, (r) => r.abort());
  await page.goto('/setup/');
  await folder(page).setInputFiles(shop('sccv'));
  await expect(page.locator('.said').first()).toHaveText(/^Our reader did not start\./);
});

test('the page comes in English when the words of another language do not arrive', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de', ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.route(/\/assets\/de[-.]/, (r) => r.abort());
  await page.goto('/setup/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Will it work for my shop?');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await context.close();
});

test('a screen can be dropped as a file', async ({ page }) => {
  await page.goto('/setup/');
  await page.locator('.drop').nth(1).evaluate((drop) => {
    const data = new DataTransfer();
    data.items.add(new File(['C:\\SHOP>GO\r\nRuntime error 200 at 0D3A:0091.\r\n'], 'ERROR.TXT', { type: 'text/plain' }));
    drop.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await expect(row(page, 'error200')).toContainText('the computer is too fast');
});

test('the policy of the page stops nothing that the page does', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    document.addEventListener('securitypolicyviolation', (e) => seen.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  await page.goto('/setup/');
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  for (const rule of ["default-src 'none'", "style-src 'self'", "style-src-attr 'none'", "connect-src 'self'", "form-action 'none'"]) expect(policy!.split('; ')).toContain(rule);
  await fillAll(page);
  await expect(row(page, 'files')).toContainText('IMPRESS.DBF');
  await file(page).setInputFiles({ name: 'MENU.TXT', mimeType: 'text/plain', buffer: Buffer.from('NAME: SAMPLE\r\n') });
  await expect(row(page, 'keys')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await page.emulateMedia({ media: 'screen' });
  expect(await seen()).toEqual([]);
  // The ear does hear: one forbidden style is reported.
  await page.evaluate(() => document.body.setAttribute('style', 'color: red'));
  await expect.poll(async () => (await seen()).length).toBeGreaterThan(0);
});

for (const locale of ['en', 'de', 'el', 'hi', 'ar']) {
  test(`the longest sheet is not higher than a page of A4: ${locale}`, async ({ browser }) => {
    const context = await browser.newContext({ locale, ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/setup/');
    await fillAll(page);
    // A4 without the 12 mm on each side, at 96 dots to the inch.
    await page.setViewportSize({ width: 703, height: 1031 });
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.ask')).toBeHidden();
    const height = await page.locator('.sheet').evaluate((s) => s.getBoundingClientRect().height);
    expect(height).toBeGreaterThan(400);
    expect(height).toBeLessThanOrEqual(1031);
    await context.close();
  });
}

// The longest words, and a window as narrow as the room allows. The label must not slip under the phone.
for (const locale of ['fr', 'ru', 'ar']) {
  test(`the label in the room is in sight and opens this page: ${locale}`, async ({ browser }) => {
    const context = await browser.newContext({ locale, ignoreHTTPSErrors: true, viewport: { width: 1100, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/');
    const label = page.locator('.tapes a[href="/setup/"]');
    await expect(label).toBeVisible();
    const free = () => label.evaluate((a) => {
      const b = a.getBoundingClientRect();
      return [b.left + 3, (b.left + b.right) / 2, b.right - 3].every((x) => a.contains(document.elementFromPoint(x, b.top + 12)));
    });
    await expect.poll(free).toBe(true);
    const [opened] = await Promise.all([context.waitForEvent('page'), label.click()]);
    await expect(opened).toHaveURL(/\/setup\/$/);
    await expect(opened.locator('.verdict')).toBeVisible();
    await context.close();
  });
}
