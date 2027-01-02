// "Try to fool it": the real old program in a real browser, and a visitor who changes its files behind its back.
import type { Page } from '@playwright/test';
import { clean, expect, NO_ADDRESS, test, type Shop } from './shop.ts';

const SHOTS = process.env.SHOTS;
type Files = [name: string, bytes: number[]][];
/** The book as this browser keeps it. */
const kept = (page: Page) => page.evaluate(() => new Promise<Files>((done, fail) => {
  const ask = indexedDB.open('1994:practice');
  ask.onerror = () => fail(ask.error!);
  ask.onsuccess = () => {
    const head = ask.result.transaction('book').objectStore('book').get('head') as IDBRequest<{ files: [string, Uint8Array][] }>;
    head.onsuccess = () => { ask.result.close(); done(head.result.files.map(([name, bytes]) => [name, [...bytes]])); };
  };
}));
/** Every word that the answer says, one after another, so that nothing between two looks is missed. */
const listen = (page: Page) => page.evaluate(() => {
  const all: string[] = [];
  Object.assign(window, { heard: all });
  // It begins with the press. Before that the line for a screen reader can still change, and the answer of the entry before is right.
  document.addEventListener('click', () => { all.length = 0; }, { capture: true, once: true });
  new MutationObserver(() => {
    const [title, told] = ['.answer-say', '.trick-told'].map((s) => document.querySelector<HTMLElement>(s)?.innerText.replace(/\s+/g, ' ').trim() ?? '');
    const line = `${title} | ${told}`;
    if (all.at(-1) !== line) all.push(line);
  }).observe(document.querySelector('.ph')!, { subtree: true, childList: true, characterData: true });
});
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard);

/** The first entry of this person, saved for real. */
async function first(page: Page, shop: Shop) {
  await page.goto(NO_ADDRESS);
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await shop.button(/^Start practice/).first().click();
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE', { timeout: 40000 });
  await expect(page.getByRole('button', { name: 'Try to fool it' })).toHaveCount(0);
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
}
const told = (page: Page) => page.locator('.trick-told');
async function fool(page: Page, shop: Shop, way: string) {
  await shop.button('Try to fool it').click();
  await page.getByRole('radio', { name: way }).check();
  await listen(page);
  await shop.save.click();
}

const WAYS = [
  ['Change one letter of the new name', /Byte [\d,]+ of CVBCLIEN\.DBF.*53 S.*54 T.*This check found it\. The file says TAMPLE, .*You asked for SAMPLE, /],
  ['Take the new record out of the file', /Bytes taken out of CVBCLIEN\.DBF: 178.*This check found it\. The new record is not in the file\./],
  ["Change another customer's record", /Byte 425 of CVBCLIEN\.DBF.*53 S.*54 T.*This check found it\. The record of customer 1 is not as before\./],
  ['Cut the power while it types', /The power went out in the box Postcode.*Nothing of that try was kept\./],
] as const;

for (const [way, finding] of WAYS) {
  test(`the real program, and a visitor who tries to: ${way}`, async ({ page, shop }) => {
    test.setTimeout(120000);
    await first(page, shop);
    await fool(page, shop, way);
    await expect(told(page)).toContainText('That try was not saved.', { timeout: 40000 });
    await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
    expect((await told(page).innerText()).replace(/\p{Bidi_Control}/gu, '').replace(/\s+/g, ' ')).toMatch(finding);
    const said = await heard(page);
    // It was called saved once, at the end, after it was found. In between it was typed a second time.
    const saved = said.findIndex((line) => line.startsWith('Saved'));
    expect(said.findIndex((line) => line.includes('not saved')), said.join('\n')).toBeLessThan(saved);
    expect(said.slice(saved).every((line) => line.startsWith('Saved') && line.includes('not saved')), said.join('\n')).toBe(true);
    const attacked = await kept(page);

    // The same two entries without any attack give the same book, byte for byte.
    const other = await page.context().newPage();
    await page.close();
    await other.goto(NO_ADDRESS);
    await other.evaluate(() => { localStorage.clear(); return new Promise((done) => { const ask = indexedDB.deleteDatabase('1994:practice'); ask.onsuccess = done; }); });
    const again = new (shop.constructor as typeof Shop)(other);
    await first(other, again);
    await again.button('Add another').click();
    // The second person of the page's own examples, as the visitor above sent it.
    await again.field('Name').fill('Sample, Jo\u00e3o');
    await again.field('Address').fill('8 Rua da Amostra');
    await again.field('Postcode').fill('80010-000');
    await other.getByRole('combobox', { name: 'State' }).selectOption('PR');
    await again.save.click();
    await expect(again.answer).toContainText('Saved in this browser', { timeout: 40000 });
    expect(await kept(other)).toEqual(attacked);
  });
}

test('a first visit: the example goes in, and one tap on Save types the trick', async ({ page, shop }) => {
  test.setTimeout(120000);
  await page.goto(NO_ADDRESS);
  await shop.button(/^Start practice/).first().click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.button('Try to fool it').click();
  await shop.save.click();
  await expect(told(page)).toContainText('That try was not saved.', { timeout: 40000 });
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await expect(told(page)).toContainText('This check found it');
});

test('by keyboard, and without a fault that axe can find', async ({ page, shop }) => {
  test.setTimeout(90000);
  await first(page, shop);
  await shop.button('Try to fool it').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Try to fool it' })).toBeFocused();
  await clean(page, 'the choice');
  await page.keyboard.press('Escape');
  await expect(shop.button('Try to fool it')).toBeFocused();
  await expect(shop.answer).toContainText('Saved in this browser');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Take the new record out of the file' })).toBeChecked();
  await page.keyboard.press('Enter');
  await expect(told(page)).toContainText('The new record is not in the file', { timeout: 40000 });
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await clean(page, 'what came of it');
});

test('a shop in the cloud has no such button, and fetches nothing of it', async ({ page, shop }) => {
  const parts: string[] = [];
  page.on('request', (r) => { if (/Trick|tricks|practice/i.test(new URL(r.url()).pathname)) parts.push(r.url()); });
  await shop.afterExample();
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Try to fool it' })).toHaveCount(0);
  expect(parts).toEqual([]);
});

// Pictures for a person to look at. SHOTS names the folder.
for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const lang of ['en-US', 'ar']) {
  test(`pictures ${width} ${lang}`, async ({ browser }) => {
    test.skip(!SHOTS, 'only when a folder is named');
    test.setTimeout(120000);
    const context = await browser.newContext({ locale: lang, viewport: { width, height }, ignoreHTTPSErrors: true });
    const page = await context.newPage();
    const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${name}-${width}-${lang}.png` });
    await page.goto(NO_ADDRESS);
    await page.locator('input[name=name]').fill('Sample, Ann');
    await page.locator('input[name=postcode]').fill('50010000');
    await page.locator('.offer-start').first().click();
    await page.locator('select[name=state]').selectOption('PE', { timeout: 40000 });
    await page.locator('.ph-main').click();
    await page.locator('.trick-open').waitFor({ timeout: 40000 });
    await page.waitForTimeout(700);
    await shot('1-offer');
    for (const way of ['byte', 'gone', 'old', 'power']) {
      await page.locator('.trick-open').click();
      await page.locator(`.trick-ways input[value=${way}]`).check();
      await page.waitForTimeout(300);
      if (way === 'byte') await shot('2-choice');
      await page.locator('.trick-choice .ph-main').click();
      await page.locator('.trick-found').waitFor({ timeout: 40000 });
      await page.waitForTimeout(400);
      await shot(`3-${way}-found`);
      await page.locator('[data-key=saved_in_browser] .trick-found').waitFor({ timeout: 40000 });
      await page.waitForTimeout(700);
      await shot(`4-${way}-after`);
    }
    await context.close();
  });
}
