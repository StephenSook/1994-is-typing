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
const whileTyping = (page: Page, act: 'ask' | 'cut' | 'reload') => page.evaluate((what) => new Promise<void>((done) => {
  const press = (words: string) => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === words && !b.disabled && b.ariaDisabled !== 'true');
    button?.click();
    return !!button;
  };
  let asked = false;
  const look = () => {
    if (!asked && !document.querySelector('.answer-say')?.textContent.includes('is typing')) return;
    // So that there is something on the screen.
    if (what === 'ask' && !document.querySelector('.ph [data-phase="matched"]')) return;
    if (what === 'reload') { seen.disconnect(); done(); location.reload(); return; }
    asked ||= press('Power strip');
    if (asked && (what === 'ask' || press('Cut it'))) { seen.disconnect(); done(); }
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
  // Now the page itself goes away in the middle. Nobody can look at that computer any more, so nothing is typed before the person taps.
  // The reload can be faster than the answer of `whileTyping`. The load event is what shows that it came.
  const gone = (error: Error) => { if (!error.message.includes('Execution context was destroyed')) throw error; };
  await Promise.all([page.waitForEvent('load'), whileTyping(page, 'reload').catch(gone)]);
  // The page says so before anything of the copy is loaded.
  await expect(page.locator('.ph-note')).toContainText('1 waiting on this phone');
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Could not tell', { timeout: 40000 });
  await shop.button('Try again').click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.sitDown();
  // 22 old rows and this one: typed four times, and in the file once.
  await expect(await shop.window('Shop files')).toContainText('23');
  await expect(await shop.window('The line')).toContainText('Ann');
});

test('the program stands still while a person is asked about its power, and goes on from there', async ({ page, shop }) => {
  await page.goto(NO_ADDRESS);
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await shop.button(/^Start practice/).click();
  await expect(shop.button('Power strip')).toBeEnabled({ timeout: 40000 });
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  // Enough to type after the name, also when the page is slow to ask.
  await page.locator('.ph').getByRole('button', { name: /^More/ }).click();
  await shop.field('Address').fill('12 Rua do Exemplo Comprido de Cima');
  await shop.field('City').fill('Campinas do Norte');
  await shop.save.click();
  await whileTyping(page, 'ask');
  const screen = page.locator('.crt-words').filter({ hasText: 'Ann' }).first();
  const before = await screen.textContent();
  // Longer than the program may take for one letter.
  await page.waitForTimeout(3000);
  expect(await screen.textContent()).toBe(before);
  await expect(shop.answer).toContainText('The line is paused');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Leave it on' }).click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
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
  // It is quiet, and does not ask for the book.
  await expect(other.getByRole('button', { name: 'Use it here' })).toBeVisible();
  await expect(other.getByRole('button', { name: /^Start practice/ })).toHaveCount(0);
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

/** A tab that does nothing and hears nothing, as one in the background of a phone. In Chromium its scripts stand still. In the other two it is kept busy for a while. */
async function asleep(page: Page, browserName: string) {
  if (browserName === 'chromium') {
    const tools = await page.context().newCDPSession(page);
    await tools.send('Debugger.enable');
    await tools.send('Debugger.pause');
    return () => tools.send('Debugger.resume');
  }
  const over = page.evaluate(() => { const end = performance.now() + 45000; while (performance.now() < end); });
  return () => over;
}

test('the book is in a tab that is asleep: a tap takes it over, the entry of that tab is in doubt and goes in once, and it can be taken back', async ({ page, shop, context, browserName }) => {
  test.setTimeout(180000);
  await page.goto(NO_ADDRESS);
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await shop.button('Your turn').click();
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
  await expect(shop.answer).toContainText('is typing', { timeout: 20000 });
  const wake = await asleep(page, browserName);

  const second = await context.newPage();
  const other = new (shop.constructor as new (page: Page) => typeof shop)(second);
  await second.goto(NO_ADDRESS);
  await other.button('Use it here').click();
  await other.button(/^Start practice/).click();
  await expect(second.locator('.offer')).toContainText('It is open in another tab.', { timeout: 20000 });
  await second.locator('.offer').getByRole('button', { name: 'Use it here' }).click();
  await expect(other.answer).toContainText('Could not tell', { timeout: 40000 });
  await other.button('Try again').click();
  await expect(other.answer).toContainText('Saved in this browser', { timeout: 40000 });

  // The first tab wakes up in the middle of its typing. It says what it is, and nothing of it reaches the book.
  await wake();
  await expect(page.getByText('Open in another tab')).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(3000);
  await expect(page.getByText('Saved in this browser')).toHaveCount(0);
  await expect(other.answer).toContainText('Saved in this browser');

  // The same way back, and the copy goes on there by itself. 22 old rows, the example and this one.
  await shop.button('Use it here').click();
  await expect(second.getByText('Open in another tab')).toBeVisible();
  await expect(page.locator('.last')).toContainText('Saved in this browser', { timeout: 40000 });
  await expect(page.locator('.last')).toContainText('Sample, Ann');
  await shop.sitDown();
  await expect(await shop.window('Shop files')).toContainText('24');
});

test('the book is taken over while the other tab asks about the power: the question goes, and the entry goes in once', async ({ page, shop, context }) => {
  test.setTimeout(150000);
  await page.goto(NO_ADDRESS);
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await shop.button(/^Start practice/).click();
  await expect(shop.button('Power strip')).toBeEnabled({ timeout: 40000 });
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
  await whileTyping(page, 'ask');
  await expect(shop.answer).toContainText('The line is paused');

  const second = await context.newPage();
  const other = new (shop.constructor as new (page: Page) => typeof shop)(second);
  await second.goto(NO_ADDRESS);
  await other.button('Use it here').click();
  await expect(page.getByText('Open in another tab')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await other.button(/^Start practice/).click();
  const offer = second.locator('.offer').getByRole('button', { name: 'Use it here' });
  await expect(other.answer.filter({ hasText: 'Could not tell' }).or(offer)).toBeVisible({ timeout: 40000 });
  if (await offer.isVisible()) await offer.click();
  await expect(other.answer).toContainText('Could not tell', { timeout: 40000 });
  await other.button('Try again').click();
  await expect(other.answer).toContainText('Saved in this browser', { timeout: 40000 });
  await expect(page.getByText('Saved in this browser')).toHaveCount(0);
  await other.sitDown();
  // 22 old rows and this one.
  await expect(await other.window('Shop files')).toContainText('23');
});

test('somebody deletes the data of this site under an open page: nothing says Saved any more, and a new copy can begin', async ({ page, shop, context, browserName }) => {
  test.setTimeout(150000);
  await page.goto(NO_ADDRESS);
  const begin = async () => {
    await shop.button(/^Start practice/).click();
    await expect(shop.answer).toContainText('Saved in this browser', { timeout: 40000 });
    await page.keyboard.press('Shift');
  };
  await begin();
  if (browserName === 'chromium') {
    // What the button of the browser itself does: it closes the database and asks nobody.
    const tools = await context.newCDPSession(page);
    const clear = (storageTypes: string) => tools.send('Storage.clearDataForOrigin', { origin: new URL(page.url()).origin, storageTypes });
    // With everything gone the page begins like for a new visitor.
    await clear('all');
    await expect(page.getByText('Saved in this browser')).toHaveCount(0);
    await begin();
    await clear('indexeddb');
  } else {
    await page.evaluate(() => new Promise<void>((done, fail) => {
      const ask = indexedDB.deleteDatabase('1994:practice');
      ask.onsuccess = () => { done(); };
      ask.onerror = ask.onblocked = () => { fail(Error('not deleted')); };
    }));
  }
  await expect(shop.button(/^Start practice/)).toBeVisible();
  await expect(page.getByText('Saved in this browser')).toHaveCount(0);
  await shop.button(/^Start practice/).click();
  await expect(page.locator('.offer')).toHaveCount(0, { timeout: 40000 });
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
  await expect(page.locator('.ph-foot > .ph-note')).toHaveText('This entry cannot be undone.');
  await expect(undo).toBeFocused();
  await shop.set({ preview: 'made' });
  await page.keyboard.press('Enter');
  const group = page.getByRole('group', { name: 'Undo this entry?' });
  await expect(group).toContainText('SAMPLE, ANN');
  await expect(group.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await expect(shop.answer).toContainText('Saved');
  await group.getByRole('button', { name: 'Undo' }).focus();
  // The question has to stand there long enough to be read.
  await expect(group.getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('Enter');
  await expect(shop.answer).toContainText('This entry was undone');
});

/** The files that do not come for now, until the signal is back. */
async function without(page: Page, missing: (path: string, html: string) => boolean) {
  const html = await (await page.context().request.get('/')).text();
  const state = { down: true, refused: 0 };
  await page.route('**/assets/*.js', async (route) => {
    if (state.down && missing(new URL(route.request().url()).pathname, html)) { state.refused++; return route.abort(); }
    return route.continue();
  });
  return state;
}

test('without any later file the form is filled, sent and answered, and "Try again" brings the rest', async ({ page, shop }) => {
  const files = await without(page, (path, html) => !html.includes(path));
  test.setTimeout(60000);
  await page.goto('/');
  const form = page.locator('.ph');
  await form.locator('[name=name]').fill('Sample, Ann');
  await form.locator('[name=postcode]').fill('50010000');
  await form.locator('[name=state]').fill('PE');
  await form.locator('.ph-main').click();
  await expect(form.locator('.answer-title')).toHaveText(/\S/);
  // Every next step is there: another one, and another try.
  await expect(form.getByRole('button', { name: 'Add another' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
  // Without the file of the line it is still on this phone, and the page says so.
  await expect(form.locator('.answer-title')).not.toHaveText('Saved');
  expect((await shop.see()).jobs.filter((j) => j.values?.name === 'SAMPLE, ANN')).toEqual([]);
  expect(files.refused).toBeGreaterThan(0);

  files.down = false;
  await form.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(async () => (await shop.see()).jobs.find((j) => j.values?.name === 'SAMPLE, ANN')?.state, { timeout: 20000 }).toBe('saved');
  // Either the whole answer comes in its place, or the page is loaded anew and has the entry in its list. Only the later files know both.
  await expect(form.locator('.answer, .last button').first()).toBeVisible({ timeout: 15000 });
  await expect(form).toContainText('Saved', { timeout: 15000 });
});

test.describe('another language whose words do not come', () => {
  test.use({ locale: 'pt-BR' });
  test('the page is there in English, says so, and speaks the language when the words come', async ({ page }) => {
    const files = await without(page, (path) => /\/pt-BR-/.test(path));
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    await expect(page.locator('.ph').getByRole('button', { name: 'Try again' })).toBeVisible();
    files.down = false;
    await page.locator('.ph').getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR', { timeout: 15000 });
    await expect(page.locator('.ph').getByRole('button', { name: 'Salvar', exact: true })).toBeVisible();
  });
  test('without the file that says who read a translation, the translation is there all the same', async ({ page }) => {
    await without(page, (path) => /\/review-/.test(path));
    await page.goto('/');
    await expect(page.locator('.ph').getByRole('button', { name: 'Salvar', exact: true })).toBeVisible();
  });
});
