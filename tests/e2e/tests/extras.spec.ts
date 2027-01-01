import type { Page } from '@playwright/test';
import { clean, expect, NO_ADDRESS, test, type Shop } from './shop.ts';

const sheet = (page: Page) => page.getByRole('dialog');
const more = async (page: Page, shop: Shop, item?: string) => {
  await shop.button('More').click();
  await expect(sheet(page)).toBeVisible();
  if (item) await sheet(page).getByRole('button', { name: item, exact: true }).click();
};
const saved = async (shop: Shop, name?: string) => {
  await shop.person(name);
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
};
/** The words on the replay's own glass. */
const glass = (page: Page) => sheet(page).locator('.crt-words');

/** A browser with these voices. It keeps what it was asked to say. */
const voices = (page: Page, all: { lang: string; localService: boolean }[]) => page.addInitScript((list) => {
  const said: string[] = [];
  const target = new EventTarget();
  let queue: SpeechSynthesisUtterance[] = [];
  const next = () => { const one = queue[0]; if (!one) return; said.push(one.text); one.onstart?.({} as SpeechSynthesisEvent); setTimeout(() => { if (queue[0] !== one) return; queue.shift(); one.onend?.({} as SpeechSynthesisEvent); next(); }, 150); };
  const engine = Object.assign(target, { getVoices: () => made(), speak(one: SpeechSynthesisUtterance) { queue.push(one); if (queue.length === 1) next(); }, cancel() { queue = []; } });
  // New objects at each call, as a browser may do.
  const made = () => list.map((v) => ({ ...v, name: v.lang, voiceURI: v.lang, default: false }));
  class Utterance { text: string; constructor(text: string) { this.text = text; } }
  Object.defineProperty(window, 'speechSynthesis', { value: engine });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance });
  Object.assign(window, { said });
}, all);
const heard = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

test('watch it again plays what this page received, marked as a replay, and is gone after a reload', async ({ page, shop }) => {
  await shop.set({ letter: 40 });
  await shop.afterExample();
  await saved(shop);
  await more(page, shop, 'Watch it again');
  await expect(sheet(page).getByRole('heading', { name: 'Replay of your entry' })).toBeFocused();
  await expect(sheet(page)).toContainText(/Typed at .+, in .+/);
  await expect(sheet(page).locator('.x-step')).toHaveText(/Typing in .*Name/);
  // By hand to the end and back to the start: the same letters come and go.
  const place = sheet(page).getByRole('slider', { name: 'Place in the replay' });
  await place.press('End');
  await expect(glass(page)).toContainText('SAMPLE, ANN');
  await expect(sheet(page).locator('.x-step')).toHaveText('Saved');
  // The number of the customer stood in this picture. Nobody on a phone sees it, here too.
  await expect(glass(page)).toContainText(/Codigo.*\*{5}/);
  await expect(glass(page)).not.toContainText('924');
  await place.press('Home');
  await expect(glass(page)).not.toContainText('SAMPLE, ANN');
  await expect(glass(page)).toContainText('S.C.C.V');
  await sheet(page).getByRole('button', { name: 'Play' }).click();
  await expect(sheet(page).locator('.x-step')).toHaveText('Saved');
  const { jobs } = await shop.see();
  expect(jobs, 'nothing was typed again').toHaveLength(2);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(shop.button('More')).toBeFocused();

  await page.reload();
  await page.locator('.last button').filter({ hasText: 'Sample, Ann' }).click();
  await expect(shop.answer).toContainText('Saved');
  await more(page, shop);
  await expect(sheet(page).getByRole('button', { name: 'Send this to my helper' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Watch it again' })).toHaveCount(0);
});

test('the replay follows the typed box on a phone that reads from right to left', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.set({ letter: 30 });
  await shop.person();
  await shop.button('More').click();
  await page.locator('select:has(option[value=ar])').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await shop.button('\u062d\u0641\u0638').click();
  await page.locator('.x-more').click();
  await page.locator('.x-menu button').first().click();
  const place = page.locator('.x-play input');
  await place.press('Home');
  // To the first moment in which a box has its frame.
  const frame = page.locator('.x .old-box path');
  for (let i = 0; i < 12 && !(await frame.count()); i++) await place.fill(String((i + 1) * 100));
  const box = await frame.boundingBox();
  expect(box!.width).toBeGreaterThan(20);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x).toBeLessThan(200);
});

test('the replay goes away with the guest shop, also while it is on the screen', async ({ page, shop }) => {
  await shop.afterExample();
  await saved(shop);
  await more(page, shop, 'Watch it again');
  await expect(glass(page)).toBeAttached();
  await shop.set({ door: 'ended' });
  await shop.act('drop');
  await expect(sheet(page).locator('.x-replay')).toHaveCount(0);
});

test('without motion the replay waits for the tap and goes box by box', async ({ page, shop }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await shop.afterExample();
  await saved(shop);
  await more(page, shop, 'Watch it again');
  const place = sheet(page).getByRole('slider');
  await expect(place).toHaveValue('0');
  await page.waitForTimeout(500);
  await expect(place).toHaveValue('0');
  await sheet(page).getByRole('button', { name: 'Play' }).click();
  await expect(sheet(page).locator('.x-step')).toHaveText(/Typing in .*Name/);
  await expect(sheet(page).locator('.x-step')).toHaveText('Saved', { timeout: 12000 });
});

test('the real program can be watched again in the practice copy', async ({ page, shop }) => {
  test.setTimeout(90000);
  await page.goto(NO_ADDRESS);
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.button('Your turn').click();
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
  await expect(shop.answer).toContainText('is typing');
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await more(page, shop, 'Watch it again');
  await expect(sheet(page).locator('.x-step')).toHaveText(/Typing in .*Name/);
  await expect(sheet(page)).not.toContainText('is missing');
  await expect(sheet(page)).toContainText(/Typed at .+, in .+/);
  await expect(glass(page)).toContainText('SAMPLE, ANN', { timeout: 20000 });
  // The program had the example before it still open. The replay begins with the empty form all the same.
  await sheet(page).getByRole('slider').press('Home');
  await expect(glass(page)).toContainText('S.C.C.V');
  await expect(glass(page)).not.toContainText('SAMPLE');
});

test('reads the saved record from the file, not from what was typed', async ({ page, shop }) => {
  await voices(page, [{ lang: 'en-US', localService: true }]);
  await shop.afterExample();
  await saved(shop);
  await more(page, shop, 'Read it aloud');
  await expect(sheet(page).locator('[data-now]')).toHaveCount(1);
  await expect.poll(() => heard(page)).toEqual(['Name: SAMPLE, ANN.', 'Postcode: 5 0 0 1 0 0 0 0.', 'State: PE.']);
  await expect(sheet(page).getByRole('button', { name: 'Read again' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Read again' }).click();
  await sheet(page).getByRole('button', { name: 'Stop' }).click();
  await page.waitForTimeout(500);
  expect(await heard(page), 'silent after Stop').toHaveLength(4);
});

test('without a voice of this device for the language there is no button to read aloud', async ({ page, shop }) => {
  await voices(page, [{ lang: 'en-US', localService: false }, { lang: 'fr-FR', localService: true }]);
  await shop.afterExample();
  await saved(shop);
  await more(page, shop);
  await expect(sheet(page).getByRole('button', { name: 'Watch it again' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Read it aloud' })).toHaveCount(0);
});

test('the helper gets the text that the person saw, without the hidden boxes', async ({ page, shop, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => Object.assign(navigator, { share: async (what: object) => { Object.assign(window, { shared: what }); } }));
  await shop.afterExample();
  await shop.set({ end: 'refused' });
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('said no');
  await more(page, shop, 'Send this to my helper');
  const text = await sheet(page).getByRole('textbox').inputValue();
  expect(text).toMatch(/State: The old program said no, CODIGO JA CADASTRADO/);
  expect(text).toMatch(/Last step: Typing in State, then a hidden box/);
  expect(text).toContain('SAMPLE, ANN');
  // The number of the customer is a box that nobody on the phone sees. The program had 924 in it.
  await expect(page.locator('.old .crt-words').first()).toContainText('924');
  expect(text).toMatch(/Codigo.*\*{5}/);
  expect(text).not.toContain('924');
  await sheet(page).getByRole('button', { name: 'Copy the text' }).click();
  await expect(sheet(page).getByRole('status').filter({ hasText: 'Copied.' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  await sheet(page).getByRole('button', { name: 'Share' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: object }).shared)).toEqual({ text });
});

test('the closing list has the true states and the age of the oldest that waits, on one page of paper', async ({ page, shop }) => {
  await page.clock.install();
  const came: string[] = [];
  page.on('requestfinished', (request) => came.push(request.url()));
  await shop.afterExample();
  await saved(shop, 'Sample, Ann');
  // The next one never leaves the phone. Nobody opened the sheet before, but its files came when the browser had nothing else to do.
  await expect.poll(() => ['js', 'css'].map((end) => came.some((url) => new RegExp(`/Sheet-[^/]+\\.${end}$`).test(url)))).toEqual([true, true]);
  await shop.button('Add another').click();
  await page.context().setOffline(true);
  await shop.person('Sample, Bea');
  await shop.save.click();
  await expect(shop.answer).toContainText('waiting on this phone');
  await page.clock.fastForward('12:00');
  await shop.button('Add another').click();
  await page.locator('.last button').filter({ hasText: 'Sample, Ann' }).click();
  await more(page, shop, 'Entries of today');
  await expect(sheet(page)).toContainText('The oldest waits for \u206812 minutes\u2069.');
  const rows = sheet(page).getByRole('row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(/Sample, Bea.*waiting on this phone/);
  await expect(rows.nth(1)).toContainText('Sample, Ann');
  await expect(sheet(page)).toContainText(/Only entries from this phone\. Times: .+ Time/);

  await page.evaluate(() => { window.print = () => { Object.assign(window, { printed: true }); }; });
  await sheet(page).getByRole('button', { name: 'Print' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed?: boolean }).printed)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.x-print')).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  const paper = (await page.pdf({ format: 'A4' })).toString('latin1');
  expect(paper.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

for (const [lang, save, part] of [['nl', 'Opslaan', 1], ['el', 'Αποθήκευση', 0]] as const) {
  test(`long words and large letters stay inside their places on a narrow phone: ${lang}`, async ({ page, shop }) => {
    await voices(page, [{ lang, localService: true }]);
    await shop.afterExample();
    await shop.person();
    await shop.button('More').click();
    await shop.field('Tax number').fill('11122233344');
    await page.locator('select:has(option[value=ar])').selectOption(lang);
    await shop.button(save).click();
    await page.setViewportSize({ width: 320, height: 700 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.locator('.x-more').click();
    await page.locator('.x-menu button').nth(part).click();
    await expect(page.locator(part ? '.x-aloud dt' : '.x-play input').last()).toBeVisible();
    const tooWide = await page.locator('.x').evaluate((all) => [...all.querySelectorAll('dt, dd, button, .x-in')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
    expect(tooWide).toEqual([]);
    if (part) return;
    const [button, place] = [await page.locator('.x-play button').boundingBox(), await page.locator('.x-play input').boundingBox()];
    expect(place!.width).toBeGreaterThan(150);
    expect(button!.x + button!.width <= place!.x || button!.y + button!.height <= place!.y, 'the button and the slider lie apart').toBe(true);
  });
}

test('names the box that lost letters, from the receipt', async ({ page, shop }) => {
  // The check of this shop finds a shorter name in the file than the one that was asked for.
  await page.routeWebSocket(/.*/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => socket.send(String(message).replace(/("asked":"SAMPLE, ANNABELLA"[^}]*"found":")[^"]*/g, '$1SAMPLE, ANNA')));
  });
  await shop.afterExample();
  await shop.person('Sample, Annabella');
  await shop.save.click();
  await expect(shop.answer).toContainText('Could not tell');
  await more(page, shop);
  const lost = sheet(page).getByRole('region', { name: 'The file holds something else' });
  await expect(lost.locator('[data-box]')).toHaveCount(1);
  await expect(lost.locator('[data-box=name]')).toContainText('Letters missing: 5');
  await expect(lost.locator('s')).toHaveText('BELLA');
  await expect(sheet(page).getByRole('button', { name: 'Watch it again' })).toHaveCount(0);
});

test('axe finds nothing in the extras, and an entry that is saved well has no word of loss', async ({ page, shop }) => {
  await voices(page, [{ lang: 'en-US', localService: true }]);
  await shop.afterExample();
  await saved(shop);
  await more(page, shop);
  await expect(sheet(page)).not.toContainText('something else');
  // The colours are measured when the sheet stands, not while it fades in.
  await sheet(page).evaluate((all) => Promise.all(all.getAnimations().map((one) => one.finished)).then(() => undefined));
  await clean(page, 'the menu of the extras');
  for (const item of ['Watch it again', 'Read it aloud', 'Send this to my helper', 'Entries of today']) {
    await sheet(page).getByRole('button', { name: item, exact: true }).click();
    await page.waitForTimeout(300);
    await clean(page, item);
    await sheet(page).getByRole('button', { name: 'Back' }).click();
  }
});
