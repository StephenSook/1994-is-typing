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
  await expect(cell(page, 'wrong', 'hand')).toHaveText('0');
  await expect(cell(page, 'wrong', 'form')).toHaveText('0');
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

test('a letter that stays wrong is counted, and the file is called what it is', async ({ page }) => {
  test.setTimeout(180000);
  await open(page);
  await type(page, entry('Sample, Rosi'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Now the form', { timeout: 20000 });
  await button(page, 'Start').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible({ timeout: 60000 });
  await button(page, 'Stop').click();
  await expect(page.locator('.vs-result')).toBeVisible({ timeout: 90000 });
  // The letter, and the Enter that left it there.
  await expect(cell(page, 'wrong', 'hand')).toHaveText('2');
  await expect(cell(page, 'same', 'hand')).toHaveText('No');
  await expect(page.locator('.vs-result')).toContainText(/Name\W+the file says \W?SAMPLE, ROSI\W+the card says \W?SAMPLE, ROSA/);
  await expect(cell(page, 'until', 'form')).toHaveText('Stopped');
  await expect(cell(page, 'same', 'form')).toHaveText('No');
});

test('a person who is lost gets the way back, and can stop in the middle', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  const asks = async (text: string) => { await button(page, HELP).click(); await expect(line(page)).toContainText(text); };
  await type(page, ['Enter', '2', '3', 'Enter', 'S', 'X']);
  await asks('Name');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(line(page)).toHaveText(GOAL);
  await asks('the next free number');
  await page.keyboard.press('Escape');
  await expect(line(page)).toHaveText(GOAL);
  await asks('Press Enter to open the customers.');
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
  // Enter without a number opens the program's own list of the customers.
  [['Enter', 'Enter'], 'This is not on the way. Esc goes back.', ['Escape', 'Escape']],
];
test('a person who looks around in the old program is led back by the help', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  for (const [pressed, says, back] of LOST) {
    for (const key of pressed) { await page.keyboard.press(key); await page.waitForTimeout(700); }
    await button(page, HELP).click();
    await expect(line(page), pressed.join(' ')).toHaveText(says);
    await shot(page, `lost-${pressed.join('-')}`);
    for (const key of back) { await page.keyboard.press(key); await page.waitForTimeout(700); }
    await button(page, HELP).click();
    await expect(line(page), back.join(' ')).toHaveText(CUSTOMERS);
    // The line goes with the next place, so the next round starts without it.
    await page.keyboard.press('Enter');
    await expect(line(page)).toHaveText(GOAL);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
  }
});

test('in a series a run that was left in the middle stays in the file, and the next card comes', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/by-hand/?series');
  await expect(page.locator('.vs-card')).toContainText('Card 1 of 20');
  await expect(button(page, 'Start')).toBeDisabled();
  await page.getByRole('radio', { name: 'No' }).check();
  await button(page, 'Start').click();
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused({ timeout: 60000 });
  await page.reload();
  await expect(page.locator('.vs-card')).toContainText('Card 2 of 20');
  const file = page.waitForEvent('download');
  await button(page, 'Save this run as a file').click();
  const { runs } = JSON.parse(readFileSync(await (await file).path(), 'utf8')) as { runs: object[] };
  expect(runs).toHaveLength(1);
  expect(Object.keys(runs[0]!).sort()).toEqual(['card', 'day', 'first', 'id', 'knew', 'touch']);
});

test('the form is open in one tab, and the other tab says so', async ({ page, context }) => {
  test.setTimeout(120000);
  const form = async (tab: Page) => { await tab.goto('/by-hand/?series'); await tab.getByRole('radio', { name: 'Yes' }).check(); await button(tab, 'Start').click(); };
  await form(page);
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeVisible({ timeout: 60000 });
  const other = await context.newPage();
  await other.addInitScript(() => localStorage.clear());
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
