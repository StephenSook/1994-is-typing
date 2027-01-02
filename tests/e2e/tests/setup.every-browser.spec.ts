// /setup in every browser, with real old programs from this repo. The files are only read, never run.
import { chmodSync, mkdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { answer, brittle, crash, file, fillAll, folder, pick, repo, row, shop, stopAll, temp, verdict } from './setup-shop';

const ONLY = 'Only a try can tell';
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
/** The page with everything that it ever fetches. From here on a request could only tell something about the person. */
const opened = async (page: Page) => {
  const asked = outgoing(page);
  await page.goto('/setup/');
  await expect(verdict(page)).toHaveText(ONLY);
  await page.waitForLoadState('networkidle');
  return asked;
};

test('a real program folder is read on this computer, and nothing of it is sent', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const asked = await opened(page);
  const before = asked.length;
  await expect(page.locator('.missing')).toContainText("Your program's folder");
  await folder(page).setInputFiles(shop('sccv'));
  await expect(page.locator('.said').first()).toContainText('SCCV');
  await answer(page);
  await expect(page.locator('.missing')).toHaveCount(0);
  // All was read, every answer is there, and the headline is the one of the empty page.
  await expect(verdict(page)).toHaveText(ONLY);
  await expect(page.locator('.sheet [role="status"]')).toContainText('The next step is a try with a copy.');
  await expect(row(page, 'known')).toContainText('These are the files of \u2068S.C.C.V.\u2069, a program we tested.');
  await expect(row(page, 'files')).toContainText('CVBCLIEN.DBF');
  await expect(row(page, 'system')).toContainText('SCCV.EXE');
  await expect(page.locator('.sheet [role="status"] .never li')).toHaveCount(4);
  expect(asked.slice(before)).toEqual([]);
  await noFaults(page);
  expect(errors).toEqual([]);
  // Another folder is another shop. What was said before it is gone.
  await folder(page).setInputFiles(shop('alankar'));
  await expect(page.locator('.said').first()).toContainText('ALANKAR');
  await expect(page.locator('.missing')).toContainText('Hardware key');
  await expect(page.locator('.questions input:checked')).toHaveCount(0);
  await expect(page.locator('.said').first()).toContainText('Your earlier entries were cleared.');
});

test('what the page fetches is the same for every folder, and tells nothing about it', async ({ browser }) => {
  test.setTimeout(90_000);
  const big = join(temp, 'HUGE');
  const odd = join(temp, 'SHOP\u2192B');
  const limit = join(temp, 'LIMIT');
  for (const to of [big, odd, limit]) mkdirSync(to, { recursive: true });
  writeFileSync(join(big, 'A.DAT'), Buffer.alloc(20_000_001));
  writeFileSync(join(limit, 'A.DAT'), Buffer.alloc(20_000_000));
  // Letters of parts of our fonts that no word of the English page needs.
  for (const name of ['\u0141\u00d3D\u0179.EXE', '\u0416\u0423\u041a.EXE', '\u1ea0\u1ed8.EXE', '\u03a9\u2192\u221e.EXE']) writeFileSync(join(odd, name), 'x');
  const cases: [name: string, folder: string, then: (page: Page) => Promise<unknown>][] = [
    ['normal', shop('sccv'), async (page) => { await expect(row(page, 'system').first()).toContainText('SCCV.EXE'); await answer(page, {}, 'de'); await page.getByLabel('Country of the shop').selectOption('PL'); }],
    ['too large', big, (page) => expect(page.locator('.said').getByText(/^This folder has more than/)).toBeVisible()],
    ['at the limit', limit, (page) => expect(row(page, 'system')).toContainText('We did not find a DOS program')],
    ['damaged', shop('fluxo'), (page) => expect(row(page, 'files', 'open')).toContainText('IMPRESS.DBF')],
    ['odd names', odd, async (page) => { await page.locator('.which select').selectOption({ index: 1 }); await expect(row(page, 'system')).toContainText('.EXE'); }],
  ];
  const lists: Record<string, string[]> = {};
  for (const [name, from, then] of cases) {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const asked = await opened(page);
    const before = asked.length;
    await folder(page).setInputFiles(from);
    await then(page);
    await file(page).setInputFiles({ name: '\u0141\u2192.TXT', mimeType: 'text/plain', buffer: Buffer.from('F1 \u0141\u00f3d\u017a\r\n') });
    await expect(page.locator('.said').nth(1)).toContainText('.TXT');
    await page.waitForLoadState('networkidle');
    expect(asked.slice(before), name).toEqual([]);
    lists[name] = asked.map(({ url, method, body }) => `${method} ${new URL(url).pathname} ${body}`).sort();
    await context.close();
  }
  // The ear does hear: our reader and our fonts came, before the folder.
  for (const part of [/doctor\.worker/, /watch_bg/, /web_bg/, /\.woff2/]) expect(lists.normal!.some((l) => part.test(l)), String(part)).toBe(true);
  for (const [name, list] of Object.entries(lists)) expect(list, name).toEqual(lists.normal);
});

test('the cash register is known by its files, and a folder that lacks one of them is told which', async ({ page }) => {
  await page.goto('/setup/');
  await folder(page).setInputFiles(shop('dhpos'));
  // It has fourteen programs, and only the person knows which one they start.
  await expect(row(page, 'system')).toContainText('This folder has 14 programs.');
  await pick(page, 'POS.EXE');
  await answer(page, {}, 'en');
  await expect(row(page, 'serial')).toContainText('COM1');
  await expect(row(page, 'known')).toContainText('a program we tested.');
  await expect(verdict(page)).toHaveText(ONLY);
  const less = shop('sccv', 'LESS');
  rmSync(join(less, 'CVBCLIEN.DBF'));
  await folder(page).setInputFiles(less);
  await expect(row(page, 'known')).toContainText('In our copy of \u2068S.C.C.V.\u2069, but not here: \u2068CVBCLIEN.DBF\u2069.');
  await expect(page.locator('.sheet')).not.toContainText('a program we tested');
  await expect(verdict(page)).toHaveText(ONLY);
});

test('rented_program_upload_stops', async ({ page }) => {
  await page.goto('/setup/');
  await folder(page).setInputFiles(shop('sccv'));
  await expect(row(page, 'system')).toContainText('SCCV.EXE');
  await answer(page);
  await page.getByLabel('Maker of the program').fill('Sample Software');
  await page.getByLabel('Country of the shop').selectOption('BR');
  await page.getByLabel('Drive letter it lived on').selectOption('C');
  await expect(page.locator('.step')).toContainText('The upload is not open yet, so nothing was sent.');
  await expect(page.locator('.sheet dl')).toContainText('Sample Software');
  await page.getByRole('radio', { name: 'We rent it' }).check();
  await expect(verdict(page)).toHaveText('This stops it');
  await expect(row(page, 'own')).toContainText('Ask its maker.');
  await expect(page.locator('.step')).toHaveText('This stops here. This program will not be uploaded.');
  await expect(page.getByLabel('Maker of the program')).toHaveCount(0);
  await noFaults(page);
});

test('one screen saved as text shows its keys and answers nothing for the owner, and a picture is refused', async ({ page }) => {
  await page.goto('/setup/');
  const { screens } = JSON.parse(readFileSync(join(repo, 'apps/web/test/look/frames/sccv.json'), 'utf8')) as { screens: { step: string; cells: string }[] };
  const cells = Buffer.from(screens.find((s) => s.step === 'main-menu')!.cells, 'base64');
  const text = Buffer.concat(Array.from({ length: 25 }, (_, r) => Buffer.concat([cells.subarray(r * 80, r * 80 + 80), Buffer.from('\r\n')])));
  await file(page).setInputFiles({ name: 'MENU.TXT', mimeType: 'text/plain', buffer: text });
  await expect(row(page, 'keys')).toContainText('F1 Espaco de Disco, F2 Calculadora');
  await expect(row(page, 'screen')).toContainText('One saved screen');
  await expect(page.locator('.questions input:checked')).toHaveCount(0);
  await expect(page.locator('.missing')).toContainText('Screens');
  await file(page).setInputFiles({ name: 'ERROR.TXT', mimeType: 'text/plain', buffer: Buffer.from('C:\\SHOP>GO\r\nRuntime error 200 at 0D3A:0091.\r\n') });
  await expect(row(page, 'screen', 'open')).toContainText('Your saved screen says: \u2068Runtime error 200\u2069.');
  await expect(verdict(page)).toHaveText(ONLY);
  await file(page).setInputFiles(join(repo, 'apps/web/public/room/room-day-phone.avif'));
  await expect(page.getByText('This is not text.')).toBeVisible();
  await expect(page.locator('[data-mark="stops"]')).toHaveCount(0);
  // Something was there that we could not read, and the sheet says that too.
  await expect(row(page, 'screen', 'open')).toContainText('could not be read');
});

test('a folder over 20 MB is not read', async ({ page }) => {
  const big = join(temp, 'BIG');
  mkdirSync(big, { recursive: true });
  writeFileSync(join(big, 'A.DAT'), Buffer.alloc(20_000_001));
  await page.goto('/setup/');
  await folder(page).setInputFiles(big);
  await expect(page.locator('.said').getByText(/^This folder has more than .20 MB./)).toBeVisible();
  await expect(row(page, 'files')).toHaveCount(0);
  // What the person answers can still stop the program, and the reason stays beside it.
  const sheet = page.locator('.sheet [role="status"]');
  await expect(sheet.locator('.verdict')).toHaveCount(0);
  await page.locator('.questions [data-point="screen"] input[value="pictures"]').check();
  await expect(sheet.locator('[data-mark="stops"]')).toContainText('Pictures');
  await expect(sheet.locator('.note')).toContainText('This folder has more than');
  await page.getByRole('button', { name: 'Take out the folder' }).click();
  await expect(sheet.locator('.note')).toHaveCount(0);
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
  for (const name of ['S.C.C.V.', 'Fluxo de Caixa', 'DH Cash Register']) { await page.keyboard.press(tab); await expect(page.locator('.samples button', { hasText: name })).toBeFocused(); }
  // On a phone the way to the answer comes next.
  const jump = page.locator('.jump a');
  if (await jump.isVisible()) { await page.keyboard.press(tab); await expect(jump).toBeFocused(); }
  await page.keyboard.press(tab); // choose text file
  for (let i = 0; i < 6; i++) { await page.keyboard.press(tab); await page.keyboard.press('Space'); }
  await expect(page.locator('.missing')).toHaveText('Still missing: \u2068Language\u2069');
  await page.keyboard.press(tab);
  await expect(page.locator('.questions select')).toBeFocused();
  await page.keyboard.type('Port');
  await expect(page.locator('.questions select')).toHaveValue('pt');
  await expect(page.locator('.missing')).toHaveCount(0);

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
  await expect(page.locator('.step')).toContainText('No answer is missing here.');

  await file(page).setInputFiles({ name: 'MENU.TXT', mimeType: 'text/plain', buffer: Buffer.from('F1 Help\r\n') });
  await expect(row(page, 'keys')).toContainText('F1 Help');
  for (const name of ['Take out the screen', 'Start again']) {
    // From the top of the page, as a person who starts over does.
    await page.evaluate(() => { const top = document.querySelector('h1')!; top.focus(); });
    await reach(page.getByRole('button', { name }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }
  await expect(page.locator('.grid')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await folder(page).setInputFiles(shop('sccv'));
  await reach(page.getByRole('button', { name: 'Take out the folder' }));
  await page.keyboard.press('Enter');
  await expect(page.locator('.grid')).toHaveCount(0);
});

for (const lang of ['en', 'ar'] as const) for (const scheme of ['light', 'dark'] as const) {
  test(`no fault and no sideways scroll: ${lang}, ${scheme}`, async ({ browser }) => {
    const context = await browser.newContext({ locale: lang, colorScheme: scheme, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    await page.goto('/setup/');
    await folder(page).setInputFiles(shop('dhpos'));
    await pick(page, 'POS.EXE');
    await answer(page);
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

test('a damaged table is named first', async ({ page }) => {
  await page.goto('/setup/');
  await folder(page).setInputFiles(shop('fluxo'));
  // We have it in this state since we got it. So it is damaged, and the files are still the ones that we tested.
  await expect(row(page, 'files', 'open')).toContainText('IMPRESS.DBF');
  await expect(row(page, 'known')).toContainText('a program we tested.');
  const broken = shop('fluxo', 'BROKEN');
  truncateSync(join(broken, 'BANCO.DBF'), 100);
  await folder(page).setInputFiles(broken);
  await expect(row(page, 'files', 'open').locator('p')).toHaveText('Damaged table: \u2068BANCO.DBF, IMPRESS.DBF\u2069. Please try a fresh copy.');
  await expect(row(page, 'known')).toContainText('Not the same as in our copy of');
  await expect(verdict(page)).toHaveText(ONLY);
});

test('a file that the browser cannot open is named, and so is a table that breaks our reader. What the program tells by itself stays', async ({ page }) => {
  let broke = 0;
  await page.route(/doctor\.worker.*\.js$/, async (route) => { broke++; const got = await route.fetch(); await route.fulfill({ response: got, body: `(${brittle})(WebAssembly);${await got.text()}` }); });
  await page.goto('/setup/');
  const to = shop('fluxo', 'SHUT');
  writeFileSync(join(to, 'AAA.DBF'), crash());
  chmodSync(join(to, 'HISTORIC.DBF'), 0o000);
  await folder(page).setInputFiles(to);
  await expect(row(page, 'files', 'open')).toContainText('We could not read: \u2068AAA.DBF, HISTORIC.DBF\u2069.');
  expect(broke).toBeGreaterThan(0);
  await expect(row(page, 'files', 'open')).toContainText('We did not check the rest');
  await expect(row(page, 'files', 'looked')).toHaveCount(0);
  await expect(row(page, 'system', 'looked')).toContainText('FCAIXA.EXE');
  await expect(page.locator('.sheet')).not.toContainText('a program we tested');
  // Now the program itself too. That is the first thing under the answer.
  chmodSync(join(to, 'FCAIXA.EXE'), 0o000);
  await folder(page).setInputFiles(to);
  await expect(page.locator('.sheet .closed')).toHaveText('We could not read: \u2068FCAIXA.EXE\u2069. Please try a fresh copy.');
  await expect(row(page, 'files', 'open')).toContainText('We did not check the rest');
  await expect(row(page, 'files', 'looked')).toHaveCount(0);
  // The reader still works for a screen.
  await file(page).setInputFiles({ name: 'MENU.TXT', mimeType: 'text/plain', buffer: Buffer.from('F1 Help\r\n') });
  await expect(row(page, 'keys')).toContainText('F1 Help');
});

test('a visitor without an old program can try one of ours', async ({ page }) => {
  const asked = await opened(page);
  const before = asked.length;
  expect(asked.some(({ url }) => url.endsWith('.pack') && /sccv|fluxo|dhpos/.test(url))).toBe(false);
  await page.getByRole('button', { name: 'Fluxo de Caixa' }).click();
  await expect(row(page, 'files', 'open')).toContainText('IMPRESS.DBF');
  await expect(row(page, 'known')).toContainText('a program we tested.');
  expect(asked.slice(before).map(({ url }) => new URL(url).pathname)).toEqual([expect.stringMatching(/fluxo.*\.pack$/)]);
  const ours = page.locator('.sheet .sample');
  await expect(ours).toContainText('Our sample, not your program: \u2068Fluxo de Caixa\u2069.');
  await noFaults(page);
  // On paper too, and on one page.
  await page.setViewportSize({ width: 703, height: 1031 });
  await page.emulateMedia({ media: 'print' });
  await expect(ours).toBeVisible();
  expect(await page.locator('.sheet').evaluate((s) => s.getBoundingClientRect().height)).toBeLessThanOrEqual(1031);
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'S.C.C.V.' }).click();
  await expect(row(page, 'files', 'looked')).toContainText('CVBCLIEN.DBF');
  await expect(ours).toContainText('Our sample, not your program: \u2068S.C.C.V\u2069. Wilson');
  const large = page.getByRole('button', { name: 'DH Cash Register' });
  await expect(large).toContainText(/\(1\.\d MB\)/);
  await large.click();
  await pick(page, 'POS.EXE');
  await expect(row(page, 'known')).toContainText('a program we tested.');
  await expect(ours).toContainText('DH Cash Register');
  // The same files as from a folder give the same sheet.
  const lines = () => page.locator('.sheet [data-mark] li').allInnerTexts();
  const sample = await lines();
  await folder(page).setInputFiles(shop('dhpos', 'MINE'));
  await pick(page, 'POS.EXE');
  await expect(ours).toHaveCount(0);
  expect(await lines()).toEqual(sample);
});

test('a licence that only the owner has read is their word, not our check', async ({ page }) => {
  await page.goto('/setup/');
  await answer(page);
  await expect(page.locator('[data-mark="said"]')).toContainText('What you answered');
  await expect(row(page, 'own', 'said')).toBeVisible();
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
  await expect(row(page, 'screen', 'open')).toContainText('Your saved screen says: \u2068Runtime error 200\u2069.');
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
  await expect(row(page, 'files', 'open')).toContainText('IMPRESS.DBF');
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
    for (const more of [undefined, stopAll]) {
      if (more) { await page.emulateMedia({ media: 'screen' }); await more(page); await page.emulateMedia({ media: 'print' }); }
      const height = await page.locator('.sheet').evaluate((s) => s.getBoundingClientRect().height);
      expect(height).toBeGreaterThan(400);
      expect(height, more ? 'with what stops it' : 'without').toBeLessThanOrEqual(1031);
    }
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

test('on a phone a line under the folder tells the answer, and its link leads to the sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/setup/');
  const jump = page.locator('.jump');
  await expect(jump).toHaveCount(0);
  await page.getByRole('button', { name: 'Fluxo de Caixa' }).click();
  await expect(jump).toContainText('Only a try can tell');
  // It stands right there, and the page did not move by itself.
  await expect(jump).toBeInViewport();
  await expect(page.locator('#answer')).not.toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const link = jump.getByRole('link', { name: 'The answer' });
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await noFaults(page);
  await link.click();
  await expect(page.locator('#answer')).toBeFocused();
  await expect(page.locator('#answer')).toBeInViewport();
  await expect(page.locator('.sheet .verdict')).toBeInViewport();
  // Beside the sheet nobody needs it.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(jump).toBeHidden();
});
