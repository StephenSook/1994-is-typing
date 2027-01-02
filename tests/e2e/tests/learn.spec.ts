// One real run of the learner, in the browser, from the first copy to the last test. Nothing here is recorded: the old program runs for real.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const repo = join(import.meta.dirname, '../../..');
const map = JSON.parse(readFileSync(join(repo, 'programs/sccv/map.json'), 'utf8')) as { boxes: { at: number[]; column: string }[] };
const truth = map.boxes.map((b) => `${b.at.join()} ${b.column}`).sort();

// A run takes about a minute. Several at once on one computer take longer.
test.setTimeout(240000);

const main = (page: Page) => page.locator('main');
/** A run that did not end says where it stood. */
const ended = async (page: Page) => {
  try { await expect(main(page)).toHaveAttribute('data-now', 'ended', { timeout: 200000 }); } catch (error) {
    const at = await main(page).evaluate((m) => [m.dataset.stage, ...[...m.querySelectorAll('.now, .copy p, .tests dd')].map((e) => e.textContent.trim())].join(' | '));
    throw new Error(`The run stood here: ${at}`, { cause: error });
  }
};
const found = (page: Page) => page.locator('.phone button[data-column]').evaluateAll((all) => all.map((b) => `${(b as HTMLElement).dataset.at} ${(b as HTMLElement).dataset.column}`).sort());
const noFaults = async (page: Page) => { expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.html.slice(0, 80)} ${n.failureSummary}`).join()}`)).toEqual([]); };

test('it drafts a map of the program in this browser, and finds the same places as the map made by hand', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/learn/');
  // Until the checks passed it does not speak of a draft, and no box has a place before a copy changed it.
  await expect(page.locator('.badge')).toHaveText('Rough, still working');
  expect(await page.locator('.phone [data-column]').count()).toBe(0);
  await expect(page.locator('.phone [data-found]').first()).toBeVisible({ timeout: 60000 });
  await expect(page.locator('.badge')).toHaveText('Rough, still working');
  // It holds still while it is looked at: a word on its way leaves the page in the middle of the check.
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.locator('.chip')).toHaveCount(0);
  await noFaults(page);
  await page.getByRole('button', { name: 'Go on' }).click();
  await ended(page);
  expect(truth).toHaveLength(11);
  expect(await found(page)).toEqual(truth);
  await expect(page.locator('.badge')).toHaveText('A draft, and something is not proven. A person has to check the map.');
  // S.C.C.V. writes the day by itself, and this page does not see the clock that it writes it from.
  await expect(page.locator('.now')).toContainText('so the date is not proven.');
  await expect(page.locator('.tests dd')).toHaveText(['5 of 5', '5 of 5']);
  await expect(page.locator('.legend b')).toHaveText('178 of 178 bytes understood');
  // The word in each box is the word that stands in the bytes of that box.
  for (const box of await page.locator('.phone button').all()) {
    const key = (await box.getAttribute('data-box'))!;
    const bytes = await page.locator(`.bytes [data-box="${key}"]`).evaluateAll((all) => all.map((c) => c.textContent || ' ').join('').trim());
    expect(bytes).toBe(await box.locator('b').innerText());
  }
  await noFaults(page);
  expect(errors).toEqual([]);
});

/** Writes down every real worker of the page: what it was sent, whether it finished a piece of work, and whether it was ended. */
const watched = (page: Page) => page.addInitScript(() => {
  /** Every compiled program in a message, however deep it lies. */
  const modules = (x: unknown): number => x instanceof WebAssembly.Module ? 1 : ArrayBuffer.isView(x) || !x || typeof x !== 'object' ? 0 : Object.values(x).reduce((n: number, v) => n + modules(v), 0);
  const all: { name: string; modules: number; finished: boolean; ended: boolean }[] = [];
  Object.assign(window, {
    workersOfTheTest: all, countsModules: modules({ a: [new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))] }),
    Worker: class extends Worker {
      private it = { name: '', modules: 0, finished: false, ended: false };
      constructor(url: string | URL, o?: WorkerOptions) { super(url, o); this.it.name = o?.name ?? ''; all.push(this.it); this.addEventListener('message', ({ data }: MessageEvent<{ t?: string; outcome?: { stop?: object }; got?: unknown }>) => { this.it.finished ||= data.t === 'done' ? !data.outcome?.stop : data.got !== undefined; }); }
      override postMessage(m: unknown, ...more: []) { this.it.modules += modules(m); super.postMessage(m, ...more); }
      override terminate() { this.it.ended = true; super.terminate(); }
    },
  });
});
const workers = (page: Page) => page.evaluate(() => (window as unknown as { workersOfTheTest: { name: string; modules: number; finished: boolean; ended: boolean }[] }).workersOfTheTest);

// Safari's engine makes machine code in the background, and keeps it in a table of the compiled program. When several workers share one
// compiled program they share that table, and WebKit 2413 sometimes ended the whole page over it.
test('every worker really runs, and none shares a compiled program with another one', async ({ page }) => {
  await watched(page);
  await page.goto('/learn/');
  const names = ['rules', ...Array.from({ length: Number(await page.locator('.copies').getAttribute('data-n')) }, (_, n) => `copy ${n + 1}`)].sort();
  expect(names.length, 'the copies and the rules').toBeGreaterThan(2);
  // A first message only says that the script was loaded. Each one has to bring a whole piece of work to its end.
  const finished = async () => [...new Set((await workers(page)).filter((w) => w.finished).map((w) => w.name))].sort();
  await expect.poll(finished, { timeout: 90000 }).toEqual(names);
  const all = await workers(page);
  expect(await page.evaluate(() => (window as unknown as { countsModules: number }).countsModules), 'the count can see one').toBe(1);
  expect(all.map((w) => w.modules)).toEqual(all.map(() => 0));
});

test('after a file that is no program the next run starts clean', async ({ page }) => {
  await watched(page);
  const words = { status: 200, contentType: 'text/html', body: '<!doctype html><p>We are back soon</p>' };
  // The host sends words in the place of a file, and says that all is well: first for the emulator itself, then for the script that starts it.
  // `wdosbox.wasm-*.js` is another file: a shared piece of this page, and without it there is no page that could say anything.
  for (const [file, started] of [[/wdosbox[^/]*\.pack/, false], [/wdosbox-[^/]*\.js/, true]] as const) {
    await page.route(file, (route) => route.fulfill(words));
    await page.goto('/learn/');
    await expect(main(page)).toHaveAttribute('data-now', 'broke', { timeout: 60000 });
    const all = await workers(page);
    expect(all.length > 0, 'a run that got as far as its workers').toBe(started);
    expect(all.filter((w) => !w.ended), 'nothing runs on').toEqual([]);
    await page.unroute(file);
  }
  await page.locator('.state button').click();
  await expect(main(page)).toHaveAttribute('data-stage', 'same', { timeout: 60000 });
});

test('a host that goes silent is said, and the next run goes on', async ({ page }) => {
  // The host takes the question for one file and never answers. Without an end to that wait the page stood on its first sentence for ever.
  await page.route(/watch_bg[^/]*\.pack/, () => {});
  await page.goto('/learn/');
  await expect(main(page)).toHaveAttribute('data-now', 'loading');
  await expect(main(page)).toHaveAttribute('data-now', 'broke', { timeout: 40000 });
  await expect(page.locator('.now')).toContainText('It stopped here.');
  await page.unroute(/watch_bg[^/]*\.pack/);
  await page.getByRole('button', { name: 'Run it again' }).click();
  await expect(main(page)).toHaveAttribute('data-stage', 'same', { timeout: 60000 });
});

test('a copy that dies in the middle is said, and a new one does its work', async ({ page }) => {
  await page.addInitScript(() => {
    const all: { name?: string; worker: Worker }[] = [];
    Object.assign(window, { copiesOfTheTest: all, Worker: class extends Worker { constructor(url: string | URL, o?: WorkerOptions) { super(url, o); all.push({ name: o?.name, worker: this }); } } });
  });
  await page.goto('/learn/');
  await expect(main(page)).toHaveAttribute('data-stage', 'boxes', { timeout: 60000 });
  await expect(page.locator('.copy[data-lane="1"] b')).toBeVisible();
  // Stopped from outside, without a word to the page: the page has to notice the silence.
  expect(await page.evaluate(() => {
    const it = (window as unknown as { copiesOfTheTest: { name?: string; worker: Worker }[] }).copiesOfTheTest.findLast((w) => w.name === 'copy 2');
    it?.worker.terminate();
    return !!it;
  })).toBe(true);
  await expect(page.locator('.now')).toContainText('Copy 2 stopped. A new one does its work.', { timeout: 40000 });
  await ended(page);
  expect(await found(page)).toEqual(truth);
  await expect(page.locator('.badge')).toHaveText('A draft, and something is not proven. A person has to check the map.');
});

test('it stops when the reader says so, and goes on from there', async ({ page }) => {
  await page.goto('/learn/');
  await expect(main(page)).toHaveAttribute('data-stage', 'same', { timeout: 60000 });
  await page.getByRole('button', { name: 'Pause' }).press('Enter');
  await expect(page.locator('.now')).toContainText('Paused');
  await page.waitForTimeout(500);
  const stage = await main(page).getAttribute('data-stage');
  await page.waitForTimeout(5000);
  expect(await main(page).getAttribute('data-stage')).toBe(stage);
  await page.getByRole('button', { name: 'Go on' }).press('Enter');
  await expect(page.locator('.phone [data-box]').first()).toBeVisible({ timeout: 60000 });
});

test('the failed programs stand beside the others, in the same size', async ({ page }) => {
  await page.goto('/learn/');
  const cards = page.locator('.others li');
  await expect(cards).toHaveCount(8);
  // The live run above can fail while the stored one passed, so each card says which run it speaks of.
  await expect(cards.locator('.earlier')).toHaveText(Array<string>(8).fill('Earlier run on our computer, with an older version'));
  await expect(cards.filter({ hasText: 'SIGNA' })).toContainText('No map');
  await expect(cards.filter({ hasText: 'ChessClubDB' })).toContainText('None of us knew this program before its first test, and it failed that test.');
  await expect(cards.filter({ hasText: 'A small practice program that we wrote ourselves.' })).toHaveCount(2);
  const sizes = await cards.evaluateAll((all) => all.map((c) => [Math.round(c.getBoundingClientRect().width), getComputedStyle(c.querySelector('.verdict')!).fontSize].join()));
  expect(new Set(sizes).size).toBe(1);
  // A phone is not wide enough for a file, so it breaks into rows and nothing runs out of the page.
  for (const width of [320, 390, 834, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width)).toBeLessThanOrEqual(0);
  }
});

// In Safari's engine one page with several copies took more than 3 GB. On a phone that can end every open page.
test.describe('on a phone', () => {
  test('nothing starts, and the page says plainly that it needs a computer', async ({ browser, browserName, baseURL }) => {
    // Playwright plays a phone in two engines. In Firefox the page gets the answer of a phone to its question.
    const page = await (await browser.newContext({ baseURL: baseURL!, viewport: { width: 390, height: 844 }, hasTouch: true, ...(browserName !== 'firefox' && { isMobile: true }) })).newPage();
    if (browserName === 'firefox') await page.addInitScript(() => { const ask = matchMedia; window.matchMedia = (q) => ask.call(window, q === '(any-pointer: coarse)' ? 'all' : q === '(any-pointer: fine)' ? 'not all' : q); });
    await watched(page);
    const files: string[] = [];
    page.on('request', (r) => { if (r.url().includes('.pack')) files.push(r.url()); });
    await page.goto('/learn/');
    await expect(page.locator('.computer')).toContainText('This part needs a computer, so it does not start here.');
    await expect(page.locator('.state, .desk, .phone')).toHaveCount(0);
    await expect(page.locator('.others li')).toHaveCount(8);
    await noFaults(page);
    await page.waitForTimeout(3000);
    expect(await workers(page)).toEqual([]);
    expect(files).toEqual([]);
    await page.context().close();
  });
});

test('letters twice as large stay on the page', async ({ page }) => {
  await page.goto('/learn/');
  await expect(page.locator('.state button')).toBeVisible();
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'));
  for (const width of [390, 834, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width)).toBeLessThanOrEqual(0);
  }
});

test('the page lets no text become code, and the first page loads nothing of it', () => {
  for (const dist of ['dist-e2e', 'dist-e2e-off']) {
    const read = (name: string) => readFileSync(join(repo, 'apps/web', dist, name), 'utf8');
    const rules = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read('learn/index.html'))![1]!;
    expect(rules).toContain("'wasm-unsafe-eval'");
    expect(rules).not.toContain("'unsafe-eval'");
    expect(/script-src [^;]*/.exec(rules)![0]).not.toMatch(/unsafe-inline|https:|\*/);
    const mine = [...read('learn/index.html').matchAll(/assets\/learn-[^"]+/g)].map((m) => m[0]);
    expect(mine.length).toBeGreaterThan(0);
    for (const file of mine) expect(read('index.html')).not.toContain(file);
  }
});
