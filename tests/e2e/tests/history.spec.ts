import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { clean, expect, test, type Shop } from './shop.ts';

test.use({ viewport: { width: 1440, height: 900 } });

/** Two copies: the example, and one entry of this visitor. */
async function twoCopies(shop: Shop) {
  await shop.afterExample();
  await shop.person('Test, Two');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
}
async function history(page: Page) {
  await page.getByRole('button', { name: 'What changed' }).click();
  return page.getByRole('dialog', { name: 'Shop history' });
}

test('the history compares any two copies, by keyboard too', async ({ page, shop }) => {
  await twoCopies(shop);
  await shop.sitDown();
  const all = await history(page);
  await expect(all.getByRole('radio')).toHaveCount(2);
  await expect(all.getByRole('radio').first()).toBeChecked();
  await expect(all.getByRole('heading', { level: 4 })).toHaveText([/New: .*TEST, TWO/]);
  await expect(all.getByRole('row', { name: /^Postcode/ })).toContainText('50010000');
  await all.getByLabel('Compare with').selectOption({ label: 'Copy 1' });
  await expect(all.getByRole('heading', { level: 4 })).toHaveCount(2);
  await clean(page, 'the history');
  await all.getByRole('radio').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(all.getByRole('heading', { level: 3 })).toHaveText('Copy 2');
  await page.keyboard.press('Escape');
  await expect(all).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'What changed' })).toBeFocused();
});

test('an undo shows what goes first, and an outdated answer is asked for again', async ({ page, shop }) => {
  await twoCopies(shop);
  await shop.sitDown();
  const all = await history(page);
  await all.getByRole('radio').nth(1).check();
  await all.getByRole('button', { name: 'Undo this entry' }).click();
  const group = all.getByRole('group', { name: 'Undo this entry?' });
  await expect(group).toContainText('SAMPLE');
  await expect(group).toContainText('Later entries that stay: 1');
  await clean(page, 'the question before an undo');
  // The shop's files get a newer copy from somewhere else while the person thinks.
  await shop.act('restore', { rev: 3 });
  await shop.act('drop');
  await expect(group).toHaveCount(0);
  await expect(all).toContainText('Something changed since then.');
  expect((await shop.see()).jobs.filter((j) => j.kind === 'undo')).toEqual([]);
  await all.getByRole('button', { name: 'Look again' }).click();
  await group.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(all).toContainText('Undo: SAMPLE');
  await expect(all.locator('.hist-jobs')).toContainText('Entry undone.');
  const { jobs } = await shop.see();
  expect(jobs.map((j) => [j.kind, j.state])).toEqual([['add', 'undone'], ['add', 'saved'], ['undo', 'saved']]);
});

test('the keyboard stays in the history while an undo is open', async ({ page, shop }) => {
  await twoCopies(shop);
  await shop.sitDown();
  const all = await history(page);
  await all.getByRole('radio').nth(1).check();
  await all.getByRole('button', { name: 'Undo this entry' }).click();
  const group = all.getByRole('group', { name: 'Undo this entry?' });
  await group.getByRole('button', { name: 'Undo', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(all.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(group.getByRole('button', { name: 'Undo', exact: true })).toBeFocused();
});

test('the long wait for an undo can be left at once, and the late answer shows nothing', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.sitDown();
  let answer: () => void = () => undefined;
  const late = new Promise<void>((done) => { answer = done; });
  await page.route(/preview_undo/, async (route) => { await late; await route.continue().catch(() => undefined); });
  const all = await history(page);
  await all.getByRole('button', { name: 'Undo this entry' }).click();
  await expect(all).toContainText('Looking what would go');
  const no = all.getByRole('button', { name: 'Keep it' });
  await expect(no).toBeInViewport({ ratio: 1 });
  await clean(page, 'the wait for an undo');
  await no.click();
  await expect(all.getByRole('button', { name: 'Undo this entry' })).toBeFocused();
  const came = page.waitForResponse(/preview_undo/);
  answer();
  await came;
  await expect(all).not.toContainText('Looking what would go');
  await expect(all.getByRole('group', { name: 'Undo this entry?' })).toHaveCount(0);
});

test('a copy goes back after one question', async ({ page, shop }) => {
  await twoCopies(shop);
  await shop.sitDown();
  const all = await history(page);
  await all.getByRole('radio').nth(1).check();
  await all.getByRole('button', { name: 'Put it back' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Copy 2');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Put it back' }).click();
  await expect(all).toContainText('Put it back: Copy 2. Copy restored.');
  expect((await shop.see()).jobs.map((j) => [j.kind, j.state])).toEqual([['add', 'saved'], ['add', 'undone'], ['restore', 'saved']]);
});

test('the visitor picks the moment of the power cut, and that moment goes to the gate', async ({ page, shop }) => {
  await shop.set({ stand: true });
  const asked: unknown[] = [];
  // The stand-in shop cuts at once, whatever moment is asked for. So the gate itself is played here: it takes the request and waits.
  const cutId = '7d7d7d7d-42b8-4e89-b572-3596e1c9cede';
  await page.route('**/gate/cut', async (route) => { asked.push(route.request().postDataJSON()); await route.fulfill({ status: 202, json: { cutId } }); });
  await page.route(`**/gate/cut/${cutId}`, (route) => route.fulfill({ json: { cutId, state: 'asked' } }));
  await page.goto('/');
  await expect(shop.answer).toContainText('is typing');
  await shop.button('Power').click();
  await page.getByRole('radio', { name: 'Right after Save' }).check();
  await clean(page, 'the question about the power');
  await shop.button('Cut it').click();
  await expect(page.getByText(/The power goes off: .*Right after Save/)).toBeVisible();
  const [job] = (await shop.see()).jobs;
  expect(asked).toEqual([expect.objectContaining({ when: 'after_save_key', jobId: job!.id })]);
});

test('without an entry only "Now" can be picked', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.button('Power').click();
  await expect(page.getByRole('radio', { name: 'Now' })).toBeChecked();
  for (const name of ['While it types', 'Right after Save', 'Before the copy']) await expect(page.getByRole('radio', { name })).toBeDisabled();
});

test('after a power cut the card tells how far the one entry of the question is', async ({ page, shop }) => {
  await shop.set({ stand: true });
  await page.goto('/');
  await page.locator('.ph [data-phase="matched"]').first().waitFor();
  await shop.button('Power').click();
  await shop.button('Cut it').click();
  await shop.set({ letter: 40, stand: false });
  const card = page.getByRole('region', { name: 'Power' });
  await expect(card).toContainText('SAMPLE');
  await expect(card).not.toContainText('It is in the file.');
  await clean(page, 'the card about the power');
  await expect(card).toContainText('It is in the file.', { timeout: 30000 });
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
});

test('on a phone the history is a whole page, and nothing is wider than the screen', async ({ page, shop }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await twoCopies(shop);
  await shop.button('Windows').click();
  await page.getByRole('menuitem', { name: 'Shop files' }).click();
  const all = await history(page);
  await expect(all.getByRole('heading', { level: 4 })).toHaveCount(1);
  expect(await all.evaluate((el) => [el.getBoundingClientRect().width, el.scrollWidth <= el.clientWidth])).toEqual([390, true]);
  const low = await all.locator('button:visible, select, label').evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent));
  expect(low).toEqual([]);
  await clean(page, 'the history on a phone');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Shop files' })).toBeVisible();
});

for (const [lang, width, height] of [['en', 1440, 900], ['ar', 1440, 900], ['de', 1440, 900], ['en', 1920, 1080], ['de', 1280, 800], ['ar', 820, 1180], ['en', 1000, 1400]] as const) {
  test(`what is said about the power covers neither the form nor anything that can be pressed: ${lang} ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((l) => localStorage.setItem('phone.language', l), lang);
    await shop.set({ stand: true });
    await page.goto('/');
    await page.locator('.ph [data-phase="matched"]').first().waitFor();
    await page.locator('[data-tape=power]').click();
    await page.locator('.ask button + button').click();
    const said = page.locator('.cut-card, .cut-line');
    await said.waitFor();
    await page.locator('[data-tape=power]:enabled').waitFor();
    await page.locator('.thing:enabled').first().waitFor();
    const over = await said.evaluate((el) => {
      const a = el.getBoundingClientRect();
      const inside = a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight;
      return [...document.querySelectorAll('.phone-slot, .tapes button, .tapes a, .thing')].filter((e) => { const b = e.getBoundingClientRect(); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map((e) => e.getAttribute('data-thing') ?? (e.className || e.textContent)).concat(inside ? [] : ['outside the window']);
    });
    expect(over).toEqual([]);
  });
}

const LANGUAGES = readdirSync(join(import.meta.dirname, '../../../apps/web/src/desk/history/words')).map((f) => f.replace('.ts', ''));
/** What of it a person cannot see whole, because it goes over an edge of the window or of its own box. */
const lost = (inside: Locator) => inside.evaluate((top) => [top, ...top.querySelectorAll('*')].flatMap((e) => {
  const b = e.getBoundingClientRect();
  if (!b.width || e.closest('.sr-only') || e.tagName === 'OPTION') return [];
  const cut = e.matches('button, h2, h3, h4, p, th, td') && e.scrollWidth > e.clientWidth + 1;
  return b.left < -1 || b.right > innerWidth + 1 || cut ? [`${e.tagName} ${e.textContent?.slice(0, 30)}`] : [];
}));
/** All letters of the desk twice as large, as when a browser makes only the text larger. */
const TWICE = ':is(.hist, .ask), :is(.hist, .ask) * { font-size: 40px !important; line-height: 48px !important } .hist h2, .hist-one > h3 { font-size: 60px !important; line-height: 64px !important } .ask h2 { font-size: 80px !important; line-height: 80px !important }';
for (const zoom of [1, 2]) for (let i = 0; i < LANGUAGES.length; i += 3) {
  const some = LANGUAGES.slice(i, i + 3);
  test(`at 320 no answer and no way out is over the edge, text x${zoom}: ${some.join(', ')}`, async ({ page, shop }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await twoCopies(shop);
    for (const lang of some) {
      await page.evaluate((l) => localStorage.setItem('phone.language', l), lang);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      if (zoom === 2) await page.evaluate((css) => { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); document.adoptedStyleSheets = [sheet]; }, TWICE);
      const fits = async (what: Locator, name: string) => expect.soft(await lost(what), `${lang}, ${name}`).toEqual([]);
      await page.locator('.under-room .tapes button').first().click();
      await page.locator('.win-buttons button:not([aria-disabled=true])').last().click();
      const all = page.locator('.hist');
      await all.getByRole('radio').nth(1).check();
      await fits(all, 'the history');
      await expect.soft(all.locator('.hist-head button'), lang).toBeInViewport({ ratio: 1 });
      await all.locator('.hist-undo button').click();
      const undo = all.locator('.hist-undo[role=group]');
      await undo.waitFor();
      await fits(all, 'what an undo takes');
      for (const answer of await undo.getByRole('button').all()) { await answer.scrollIntoViewIfNeeded(); await expect.soft(answer, lang).toBeInViewport({ ratio: 1 }); }
      await undo.getByRole('button').first().click();
      const ask = page.getByRole('alertdialog');
      const whole = async (name: string) => {
        await fits(ask, name);
        for (const answer of await ask.getByRole('button').all()) { await answer.scrollIntoViewIfNeeded(); await expect.soft(answer, `${lang}, ${name}`).toBeInViewport({ ratio: 1 }); }
        await ask.getByRole('button').first().click();
      };
      await all.locator('.hist-acts > button').click();
      await whole('the question about a copy');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.locator('.under-room [data-tape=power]').click();
      await ask.locator('.cut-when').waitFor();
      await whole('the question about the power');
    }
  });
}

for (const [lang, width, height] of [['en', 390, 844], ['hu', 320, 640], ['ar', 320, 640]] as const) {
  test(`on a phone the line about the power comes where the strip was pulled, and moves nothing: ${lang} ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((l) => localStorage.setItem('phone.language', l), lang);
    await shop.set({ stand: true });
    await page.goto('/');
    await page.locator('.ph [data-phase="matched"]').first().waitFor();
    const strip = page.locator('.under-room [data-tape=power]');
    await strip.scrollIntoViewIfNeeded();
    const places = () => page.locator('.ph :is(input, select, button)').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top + scrollY)));
    const before = await places();
    await strip.click();
    await page.locator('.ask button + button').click();
    const line = page.locator('.cut-line');
    await expect(line).toBeInViewport({ ratio: 1 });
    expect(await line.evaluate((el) => {
      const a = el.getBoundingClientRect();
      const under = [...document.querySelectorAll('button, a, input, select')].filter((e) => { const b = e.getBoundingClientRect(); return !el.contains(e) && b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; });
      return [...under.map((e) => e.textContent), ...[...el.querySelectorAll('p')].filter((p) => p.scrollHeight > p.clientHeight + 1).map(() => 'the words are cut off')];
    })).toEqual([]);
    expect(await places()).toEqual(before);
    await expect(strip).toBeEnabled();
    // Asked from the top of the page it stands there, above the form.
    await page.evaluate(() => { scrollTo(0, 0); });
    await page.locator('.bar [aria-haspopup]').last().click();
    await page.getByRole('menuitem').filter({ hasText: (await strip.textContent())! }).click();
    await page.locator('.ask button + button').click();
    await expect(page.locator('.desk > .cut-line')).toBeInViewport({ ratio: 1 });
  });
}

for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1440, 900]] as const) {
  test(`when the question about the power ends under the finger, the tap goes to nothing: ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await shop.set({ stand: true });
    await page.goto('/');
    await page.locator('.ph [data-phase="matched"]').first().waitFor();
    await page.locator('[data-tape=power]').click();
    const ask = page.getByRole('alertdialog');
    await ask.locator('.cut-when').waitFor();
    const yes = (await ask.getByRole('button', { name: 'Cut it' }).boundingBox())!;
    await shop.set({ stand: false });
    await expect(ask).toContainText('Something changed since then.', { timeout: 15000 });
    await page.mouse.click(yes.x + yes.width / 2, yes.y + yes.height / 2);
    await expect(ask).toContainText('Something changed since then.');
    // Too late for the cut, and the page says what became of the entry.
    await expect(ask).toContainText('It is in the file.', { timeout: 15000 });
    await expect(page.locator('.desk')).toHaveAttribute('data-layout', width < 600 ? 'phone' : width < 900 ? 'stack' : 'room');
    await ask.getByRole('button', { name: 'Close' }).click();
    await expect(ask).toHaveCount(0);
    expect((await shop.see()).jobs).toHaveLength(1);
  });
}
