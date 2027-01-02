// /by-hand: a person types one card into the real old program with its own keys, and then sends the same card from the form.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const GOAL = 'Put this person into the program.';
const HELP = 'Show me the next key';
/** The one line over the screen: the goal, or the next step when somebody asked for it. */
const line = (page: Page) => page.locator('.vs-say p');
const cell = (page: Page, row: string, side: 'hand' | 'form') => page.locator(`[data-row="${row}"] [data-side="${side}"]`);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const noFaults = async (page: Page) => { expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.failureSummary}`).join()}`)).toEqual([]); };
/** The names of everything that this browser keeps. */
const kept = (page: Page) => page.evaluate(async () => [...Object.keys(localStorage), ...(await indexedDB.databases()).map((d) => d.name!)].sort());

const NAME = 'Sample, Rosa';
/** Every key of the whole entry, in the order of the old program. The marks of a number are written by the program. */
const entry = (name = NAME) => ['Enter', ...'23', 'Enter', 'S', ...name, 'Enter', ...'12 Rua do Exemplo', 'Enter', ...'Campinas', 'Enter', ...'13010000', ...'SP', ...'00195550140', 'Enter', 'Enter', 'Enter', 'Enter', 'N', 'S', 'N'];
async function type(page: Page, keys: string[], delay = 30) { for (const key of keys) await page.keyboard.press(key === ' ' ? 'Space' : key, { delay }); }

async function open(page: Page, where = '/by-hand/') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(where);
  await button(page, 'Start').click();
  await expect(line(page)).toHaveText(GOAL, { timeout: 60000 });
  await expect(page.getByPlaceholder('Type here')).toBeFocused();
  return errors;
}
async function byForm(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now the form');
  await button(page, 'Start').click();
  const box = (name: string) => page.getByRole('textbox', { name, exact: true });
  await expect(box('Name')).toBeFocused({ timeout: 60000 });
  await expect(line(page)).toHaveText(GOAL);
  await button(page, HELP).click();
  await expect(line(page)).toContainText('SAMPLE, ROSA');
  await expect(box('Name')).toBeFocused();
  await page.keyboard.type(NAME, { delay: 20 });
  await expect(line(page)).toHaveText(GOAL);
  await button(page, 'More').click();
  for (const [name, value] of [['Address', '12 Rua do Exemplo'], ['City', 'Campinas'], ['Postcode', '13010-000'], ['Phone', '0019 555-0140']] as const) { await box(name).click(); await page.keyboard.type(value, { delay: 20 }); }
  await page.getByRole('combobox', { name: 'State' }).selectOption('SP');
  await shot(page, `form-${page.viewportSize()!.width}`);
}

for (const width of [390, 1440]) test(`one card by hand and then from the form, and one judge finds both in the file, at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width > 1000 ? 900 : 844 });
  test.setTimeout(180000);
  const errors = await open(page);
  // Nobody asked, so nothing is told: no step, and no frame around a box.
  await expect(page.locator('.vs-glass .old-box')).toHaveCount(0);
  await type(page, entry().slice(0, 5));
  await expect(line(page)).toHaveText(GOAL);
  await button(page, HELP).click();
  await expect(line(page)).toContainText('Name');
  await expect(page.getByPlaceholder('Type here')).toBeFocused();
  await type(page, entry().slice(5, 14));
  await expect(line(page)).toContainText('Name');
  await shot(page, `help-${page.viewportSize()!.width}`);
  await type(page, entry().slice(14, 19));
  await expect(line(page)).toHaveText(GOAL);
  await shot(page, `hand-${page.viewportSize()!.width}`);
  await noFaults(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await type(page, entry().slice(19));
  await byForm(page);
  await noFaults(page);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await button(page, 'Save').click();
  await expect(page.locator('.vs-glass .crt')).toBeVisible();
  await expect(page.locator('.vs-glass .old-box path')).toHaveAttribute('d', /^M/, { timeout: 20000 });
  await shot(page, `machine-${page.viewportSize()!.width}`);
  await expect(page.locator('.vs-result')).toBeVisible({ timeout: 90000 });
  await shot(page, `result-${page.viewportSize()!.width}`);
  await expect(cell(page, 'keys', 'hand')).toHaveText(String(entry().length));
  await expect(cell(page, 'helps', 'hand')).toHaveText('1');
  await expect(cell(page, 'helps', 'form')).toHaveText('1');
  await page.getByText('How is this measured?').click();
  await expect(page.locator('.vs-how')).toContainText('On both sides the clock starts when the start screen is in front of you');
  await expect(cell(page, 'same', 'hand')).toHaveText('Yes');
  await expect(cell(page, 'same', 'form')).toHaveText('Yes');
  await expect(page.locator('.vs-result')).toContainText('one person, one card');
  await noFaults(page);
  // Nothing of it is in the person's own practice book, and no word of it stays.
  const names = await kept(page);
  expect(names).not.toContain('1994:practice');
  expect(names.filter((n) => n !== '1994:versus')).toEqual([]);
  const file = page.waitForEvent('download');
  await button(page, 'Save this run as a file').click();
  const saved = await file;
  const { what, runs } = JSON.parse(readFileSync(await saved.path(), 'utf8')) as { what: string; runs: { card: number; hand: { check: string; seconds: number }; form: { check: string; seconds: number; until: number } }[] };
  expect(what).toBe('1994 by hand');
  expect(runs).toHaveLength(1);
  expect(runs[0]).toMatchObject({ card: 0, first: 'hand', hand: { right: true, check: 'accepted', stopped: false }, form: { right: true, check: 'accepted', stopped: false } });
  expect(runs[0]!.form.until).toBeGreaterThan(runs[0]!.form.seconds);
  expect(errors).toEqual([]);
});

test('a letter that stays wrong is found in the file, and both are shown', async ({ page }) => {
  test.setTimeout(180000);
  await open(page);
  await type(page, entry('Sample, Rosi'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now the form', { timeout: 20000 });
  await button(page, 'Start').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible({ timeout: 60000 });
  await button(page, 'Stop').click();
  await expect(page.locator('.vs-result')).toBeVisible({ timeout: 90000 });
  await expect(cell(page, 'same', 'hand')).toHaveText('No');
  await expect(page.locator('.vs-result')).toContainText(/Name\W+the file says \W?SAMPLE, ROSI\W+the card says \W?SAMPLE, ROSA/);
  await expect(cell(page, 'until', 'form')).toHaveText('Stopped');
  await expect(cell(page, 'same', 'form')).toHaveText('No');
});

/** Asks for the next key. A key that is still on its way takes the line away again, so then the person asks once more. */
const asks = (page: Page, says: string) => expect(async () => {
  if (await line(page).textContent() === GOAL) await button(page, HELP).click({ timeout: 1000 });
  await expect(line(page)).toContainText(says, { timeout: 1000 });
}).toPass({ timeout: 15000 });
test('a person who is lost gets the way back, and can stop in the middle', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  await type(page, ['Enter', '2', '3', 'Enter', 'S', 'X']);
  await asks(page, 'Name');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(line(page)).toHaveText(GOAL);
  await asks(page, 'the next free number');
  await page.keyboard.press('Escape');
  await expect(line(page)).toHaveText(GOAL);
  await asks(page, 'Press Enter to open the customers.');
  await button(page, 'Stop').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now the form');
});

const CUSTOMERS = 'Press Enter to open the customers.';
/** What a person without help may press, what the help says there, and the keys that it asks for. At the end the main menu is there again. */
const LOST: [pressed: string[], says: string, back: string[]][] = [
  [['ArrowRight'], 'Press the left arrow until Clientes is open.', ['ArrowLeft']],
  [['ArrowLeft'], 'Press the left arrow until Clientes is open.', ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']],
  [['ArrowDown'], 'Press the up arrow until Manuten\u00e7\u00e3o is marked.', ['ArrowUp']],
  [['ArrowDown', 'Enter'], 'This is not on the way. Esc goes back.', ['Escape']],
  // The employees have a number of their own, at the same place on the screen.
  [['ArrowRight', 'Enter'], 'This is not on the way. Esc goes back.', ['Escape', 'ArrowLeft']],
  // The space on the disk, which the program offers in its last line. It harms nothing.
  [['F1'], 'Press Enter to open the customers.', ['Escape']],
  [['Enter', 'F1'], ', the next free number. Then press Enter.', ['Escape']],
  // Enter without a number opens the program's own list of the customers.
  [['Enter', 'Enter'], 'This is not on the way. Esc goes back.', ['Escape', 'Escape']],
];
test('a person who looks around in the old program is led back by the help', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  for (const [pressed, says, back] of LOST) {
    for (const key of pressed) { await page.keyboard.press(key); await page.waitForTimeout(700); }
    await asks(page, says);
    await shot(page, `lost-${pressed.join('-')}`);
    for (const key of back) { await page.keyboard.press(key); await page.waitForTimeout(700); }
    await asks(page, CUSTOMERS);
    // The line goes with the next place, so the next round starts without it.
    await page.keyboard.press('Enter');
    await expect(line(page)).toHaveText(GOAL);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
  }
});

test('the calculator and the end of the program are kept out, and the page says so', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  const says = page.locator('.vs-side > p[role=status]');
  await page.keyboard.press('F2');
  await expect(says).toHaveText('\u2068F2\u2069 leads out of this entry, so it does nothing here.');
  await page.keyboard.press('Alt+KeyX');
  await expect(says).toHaveText('\u2068Alt+X\u2069 leads out of this entry, so it does nothing here.');
  await expect(page.locator('.vs-keys input')).toHaveValue('');
  await page.keyboard.press('Enter');
  await expect(says).toHaveCount(0);
  await asks(page, 'the next free number');
});

/** The page is hidden, or seen again, as far as it can know. */
const seen = (page: Page, is: boolean) => page.evaluate((state) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); }, is ? 'visible' : 'hidden');
const clock = (page: Page) => page.locator('[data-count="seconds"]');
test('the clock waits until the page is seen, and a page that was hidden is marked', async ({ page }) => {
  test.setTimeout(180000);
  await page.goto('/by-hand/');
  await seen(page, false);
  await button(page, 'Start').click();
  await expect(line(page)).toHaveText(GOAL, { timeout: 60000 });
  await page.waitForTimeout(2500);
  await expect(clock(page)).toHaveText('0');
  await seen(page, true);
  await expect(clock(page)).toHaveText('1', { timeout: 5000 });
  await button(page, 'Stop').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now the form');
  await seen(page, false);
  await button(page, 'Start').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(2500);
  await expect(clock(page)).toHaveText('0');
  await seen(page, true);
  await expect(clock(page)).toHaveText('1', { timeout: 5000 });
  await seen(page, false);
  await seen(page, true);
  await button(page, 'Stop').click();
  await expect(page.locator('.vs-result')).toContainText('The clock went on.', { timeout: 60000 });
  const file = page.waitForEvent('download');
  await button(page, 'Save this run as a file').click();
  const { runs } = JSON.parse(readFileSync(await (await file).path(), 'utf8')) as { runs: object[] };
  expect(runs[0]).toMatchObject({ hand: { away: false }, form: { away: true } });
});

test('a save that fails has no time in the file', async ({ page }) => {
  test.setTimeout(180000);
  await page.addInitScript(() => {
    // The old computer breaks once, right after it was told to type the entry.
    window.Worker = class extends Worker {
      override postMessage(message: unknown, ...more: unknown[]) {
        (super.postMessage as (...a: unknown[]) => void)(message, ...more);
        if ((message as { op?: string }).op === 'type') setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data: { t: 'stop', how: 'broken', reason: 'this test' } })), 300);
      }
    };
  });
  await open(page);
  await button(page, 'Stop').click();
  await byForm(page);
  await button(page, 'Save').click();
  await expect(cell(page, 'until', 'form')).toHaveText('Not in the file', { timeout: 90000 });
  await expect(cell(page, 'same', 'form')).toHaveText('No');
  await expect(cell(page, 'seconds', 'form')).not.toHaveText('Stopped');
});

const firstForm = async (page: Page) => {
  await page.goto('/by-hand/?series');
  await expect(page.locator('.vs-card')).toContainText('Card 1 of 20');
  await expect(button(page, 'Start')).toBeDisabled();
  await page.getByRole('radio', { name: 'No' }).check();
  await button(page, 'Start').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused({ timeout: 60000 });
};
const savedRuns = async (page: Page) => {
  const file = page.waitForEvent('download');
  await button(page, 'Save this run as a file').click();
  return (JSON.parse(readFileSync(await (await file).path(), 'utf8')) as { runs: Record<string, unknown>[] }).runs;
};
test('in a series a side that was left in the middle stays in the file and does not come again', async ({ page }) => {
  test.setTimeout(180000);
  await firstForm(page);
  await page.reload();
  // The same card goes on with its other side.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now by hand');
  await expect(page.locator('.vs-card')).toContainText('Card 1 of 20');
  const runs = await savedRuns(page);
  expect(runs).toHaveLength(1);
  expect(runs[0]).toMatchObject({ card: 13, left: ['form'] });
  expect(Object.keys(runs[0]!).sort()).toEqual(['card', 'day', 'first', 'id', 'knew', 'left', 'touch']);
  await button(page, 'Start').click();
  await expect(line(page)).toHaveText(GOAL, { timeout: 60000 });
  await page.reload();
  // Both sides were begun, so the next card comes.
  await expect(page.locator('.vs-card')).toContainText('Card 2 of 20');
  expect((await savedRuns(page))[0]).toMatchObject({ card: 13, left: ['form', 'hand'] });
});
test('a side that is over is written down at once, also when it was stopped and the page is closed right then', async ({ page }) => {
  test.setTimeout(180000);
  await firstForm(page);
  await page.keyboard.type('Sam', { delay: 30 });
  // The page is loaded again in the same moment in which the side was written down, before the judge is done.
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) { set.call(this, name, value); if (name.endsWith(':ended')) location.reload(); };
  });
  await button(page, 'Stop').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now by hand', { timeout: 60000 });
  expect((await savedRuns(page))[0]).toMatchObject({ card: 13, left: [], form: { keys: 3, stopped: true, there: false } });
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now by hand');
  await button(page, 'Start').click();
  await expect(line(page)).toHaveText(GOAL, { timeout: 60000 });
  await button(page, 'Stop').click();
  await expect(page.locator('.vs-result')).toBeVisible({ timeout: 60000 });
  await page.reload();
  await expect(page.locator('.vs-card')).toContainText('Card 2 of 20');
  expect((await savedRuns(page))[0]).toMatchObject({ left: [], form: { keys: 3, stopped: true }, hand: { stopped: true } });
});
test('a browser without room for the series begins no side, and one that fills up later still has the end in the file', async ({ page }) => {
  test.setTimeout(180000);
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) { if (Object.hasOwn(window, 'full') && name.startsWith('1994:by-hand')) throw new DOMException('full', 'QuotaExceededError'); set.call(this, name, value); };
  });
  const full = (is: boolean) => page.evaluate((f) => { if (f) Object.assign(window, { full: f }); else delete (window as { full?: boolean }).full; }, is);
  await page.goto('/by-hand/?series');
  await page.getByRole('radio', { name: 'No' }).check();
  await full(true);
  await button(page, 'Start').click();
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('.vs-side')).toHaveCount(0);
  await full(false);
  await button(page, 'Start').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused({ timeout: 60000 });
  await full(true);
  await button(page, 'Stop').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now by hand', { timeout: 60000 });
  expect((await savedRuns(page))[0]).toMatchObject({ left: [], form: { stopped: true } });
});
test('a series is open in one tab, from before its first card, and the other tab says so', async ({ page, context }) => {
  await page.goto('/by-hand/?series');
  await expect(button(page, 'Start')).toBeVisible();
  const other = await context.newPage();
  await other.goto('/by-hand/?series');
  await expect(other.getByRole('alert')).toHaveText('It is open in another tab.');
  await expect(button(other, 'Start')).toHaveCount(0);
  await noFaults(other);
  await page.close();
  await other.reload();
  await expect(button(other, 'Start')).toBeVisible();
});
test('the form of one card is open in one tab, and the other tab says so', async ({ page, context }) => {
  test.setTimeout(180000);
  const form = async (tab: Page) => { await open(tab); await button(tab, 'Stop').click(); await button(tab, 'Start').click(); };
  await form(page);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible({ timeout: 60000 });
  const other = await context.newPage();
  await form(other);
  await expect(other.getByRole('alert')).toHaveText('It is open in another tab.', { timeout: 60000 });
});

for (const [lang, width] of [['de', 390], ['ar', 390], ['ar', 1440], ['fr', 1280]] as const) {
  test(`${lang} at ${width}: nothing sticks out`, async ({ page }) => {
    test.setTimeout(90000);
    await page.addInitScript((l) => localStorage.setItem('phone.language', l), lang);
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/by-hand/');
    await page.locator('.vs-main').click();
    await expect(page.locator('.vs-keys input')).toBeFocused({ timeout: 60000 });
    await type(page, ['Enter', '2', '3', 'Enter', 'S', 'S']);
    await page.locator('.vs-say button').click();
    await expect(line(page)).toContainText('SAMPLE, ROSA');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await shot(page, `hand-${lang}-${width}`);
    await noFaults(page);
  });
}
