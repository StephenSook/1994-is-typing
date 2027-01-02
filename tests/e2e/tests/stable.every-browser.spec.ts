import type { Page } from '@playwright/test';
import { test, expect } from './shop.ts';
import { enter, snapshot } from '../grid/run.ts';
import { walk } from '../grid/tab.ts';

test.use({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' });
if (process.env.WEBKIT) test.use({ launchOptions: { executablePath: process.env.WEBKIT } });
test.beforeEach(async ({ shop }) => { await shop.set({ start: 0, letter: 2 }); });

async function hold(page: Page, path: string) {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const requested = page.waitForRequest(path);
  await page.route(path, async route => { await pending; await route.continue(); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await requested;
  return release;
}

const settled = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
});
const positions = async (page: Page) => {
  await settled(page);
  return page.locator('.strip-glass,.ph-rows input,.ph-foot > .ph-main').evaluateAll(nodes => nodes.map(el => {
    const r = el.getBoundingClientRect();
    return [r.top, r.height];
  }));
};

for (const [width, height] of [[768,575],[768,640],[844,390]] as const)
  test('first picture and loss keep all boxes still at ' + width + 'x' + height, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    const release = await hold(page, '**/gate/door');
    await page.locator('.bar-sound').waitFor();
    await shop.field('Name').fill('Silva');
    await page.evaluate(() => scrollTo(0, 0));
    const before = await positions(page);
    expect(before).toHaveLength(6);
    release();
    await shop.old.waitFor();
    await expect(page.locator('.ph-note')).toContainText('capitals');
    const picture = await positions(page);
    await shop.set({ silent: true });
    await shop.act('drop');
    await expect(page.locator('.ph-note')).toContainText('You can write now.');
    const lost = await positions(page);
    console.warn('GLASS', width, height, JSON.stringify({ before, picture, lost }));
    expect(picture[0]![1]).toBe(416);
    expect.soft(before).toEqual(picture);
    expect(lost).toEqual(picture);
  });

for (const event of ['offline','lost','later']) test('Save stays still through ' + event, async ({ page, shop }) => {
  if (event === 'lost') await page.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        window.addEventListener('retry-live', () => this.close(), { once: true });
      }
    };
  });
  const release = event === 'later' ? await hold(page, '**/assets/later-*.js') : undefined;
  if (release) {
    await shop.person('Silva');
    await page.locator('.ph-more').click();
    await expect(page.locator('.extras .tool')).toHaveCount(0);
  } else await shop.afterExample();
  const measure = async () => {
    await settled(page);
    return shop.save.evaluate(el => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height, r.top + scrollY];
    });
  };
  const before = await measure();
  if (event === 'lost') {
    await shop.set({ silent: true });
    await shop.act('drop');
    await expect(page.locator('.ph-note')).toContainText('You can write now.');
  } else {
    await page.context().setOffline(true);
    await expect(page.locator('.ph-note')).toContainText('Your phone is offline');
  }
  const during = await measure();
  if (event === 'lost') {
    await shop.set({ silent: false });
    await page.evaluate(() => dispatchEvent(new Event('retry-live')));
  }
  else await page.context().setOffline(false);
  if (release) {
    release();
    await page.locator('.tool-language').waitFor();
  }
  await expect(page.locator('.ph-note')).not.toContainText(/offline|You can write now/);
  const after = await measure();
  console.warn('SAVE', event, JSON.stringify({ before, during, after }));
  expect.soft(during).toEqual(before);
  expect(after).toEqual(before);
});

test('compact Saved remains first when dated and visible in both text directions', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person('WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW');
  await page.locator('.ph-more').click();
  await page.locator('[name=address]').fill('WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW');
  await shop.save.click();
  const title = page.locator('.answer-title');
  await expect(title).toHaveText('Saved');
  for (const size of [200,100,200]) {
    await page.evaluate(n => { document.documentElement.style.fontSize = n + '%'; }, size);
    await settled(page);
    console.warn('TEXT', size, await title.boundingBox());
    await expect.soft(title).toBeInViewport({ ratio: 1, timeout: 1000 });
  }
  await page.context().setOffline(true);
  await page.locator('.answer[data-key=saved_at]').waitFor();
  await expect(page.locator('.ph-foot:first-child .answer-title')).toBeInViewport({ ratio: 1 });
});

for (const which of ['page','form','typing']) test('pending scroll event protects ' + which, async ({ page, shop }) => {
  await page.setViewportSize(which === 'page' ? { width: 844, height: 390 } : { width: 768, height: 720 });
  await page.addInitScript(() => window.addEventListener('scroll', event => {
    if (document.body?.hasAttribute('data-delay')) event.stopImmediatePropagation();
  }, true));
  await shop.set({ hold: true });
  await enter(page);
  if (which === 'typing') await shop.field('Address').fill('9 Rua Nova');
  await shop.set({ hold: true });
  await shop.save.click();
  await page.locator('.answer[data-key=checking]').waitFor();
  await settled(page);
  if (which === 'typing') {
    await shop.set({ hold: false });
    await page.locator('.answer[data-key=saved]').waitFor();
    await settled(page);
  }
  const pane = page.locator(which === 'page' ? 'html' : '.ph');
  // Hold the notification back. The offsets already belong to the reader.
  const before = await pane.evaluate(el => {
    document.body.dataset.delay = '';
    const start = el.scrollTop;
    el.scrollTop = start === 0 ? 2 : 0;
    if (start === el.scrollTop) throw Error('No scroll');
    return el.scrollTop;
  });
  if (which === 'typing') await snapshot(page, 'box_started');
  else {
    await shop.set({ hold: false });
    await page.locator('.answer[data-key=saved]').waitFor();
  }
  await settled(page);
  const after = await pane.evaluate(el => el.scrollTop);
  console.warn('SCROLL', which, before, after);
  expect(after).toBe(before);
});

test('a waiting example never fills the next entry', async ({ page, shop }) => {
  const release = await hold(page, '**/assets/later-*.js');
  await shop.button('Use an example').click();
  await expect.soft(page.locator('.ph-head button')).toHaveAttribute('aria-busy', 'true', { timeout: 500 });
  await expect(page.locator('.ph-head button')).toHaveText('This takes a moment.');
  await shop.person('Silva');
  await shop.save.click();
  await expect(page.locator('.answer-title')).toHaveText('Saved');
  await shop.button('Add another').click();
  await expect(shop.field('Name')).toHaveValue('');
  release();
  await page.locator('.ph-more').click();
  await page.locator('.tool-language').waitFor();
  await settled(page);
  expect(await shop.field('Name').inputValue()).toBe('');
});

test('grid uses the real proof transition and an edit conflict', async ({ page, shop }) => {
  await shop.set({ hold: true });
  await enter(page);
  await shop.save.click();
  await page.locator('.answer[data-key=saved]').waitFor();
  const key = await snapshot(page, 'checking');
  await page.locator('.answer[data-key=refreshing]').waitFor();
  expect.soft(key).toBe('refreshing');
  await snapshot(page, 'conflict');
  await page.locator('.answer[data-key=conflict]').waitFor();
  expect.soft((await shop.see()).jobs.at(-1)?.kind).toBe('edit');
  expect((await walk(page, 'conflict')).faults).toEqual([]);
});

test('a long message scrolls within the glass', async ({ page }) => {
  const release = await hold(page, '**/gate/door');
  const card = page.locator('.strip .old-card');
  await card.waitFor();
  const measured = await card.evaluate(el => {
    el.firstElementChild!.textContent = 'Long message '.repeat(50);
    el.scrollTop = el.scrollHeight;
    return [el.closest('.strip-glass')!.clientHeight, el.scrollTop];
  });
  console.warn('LONG', measured);
  release();
  expect(measured[0]).toBe(200);
  expect(measured[1]).toBeGreaterThan(0);
});
