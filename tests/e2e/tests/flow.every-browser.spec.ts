import { test, expect } from './shop.ts';

test.use({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' });
if (process.env.WEBKIT) test.use({ launchOptions: { executablePath: process.env.WEBKIT } });
test.beforeEach(async ({ shop }) => { await shop.set({ start: 0, letter: 2 }); });

test('larger text keeps Saved in sight in a scrolling page', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person('WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW');
  await page.locator('.ph-more').click();
  await page.locator('[name=address]').fill('WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW WWWWW');
  await shop.save.click();
  await page.locator('.answer[data-key=saved] .checks-open').waitFor();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const title = page.locator('.ph-foot:first-child .answer-title');
  await expect(title).toHaveText('Saved');
  await expect(title).toBeInViewport({ ratio: 1 });
});

test('the pattern keeps its width and lines when the later file arrives', async ({ page, shop }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  let give!: () => void;
  const held = new Promise<void>(resolve => { give = resolve; });
  const file = page.waitForRequest('**/assets/later-*.js');
  await page.route('**/assets/later-*.js', async route => { await held; await route.continue(); });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await file;
  await shop.person();
  await page.locator('.ph-more').click();
  await page.locator('[name=rg]').fill('1234567890');
  await shop.save.click();
  await expect(page.locator('.answer-title')).toHaveText('Saved');
  const row = page.locator('.row-pattern').filter({ hasText: '123.456.789-0' });
  const measure = () => row.evaluate(async el => {
    await document.fonts.ready;
    const value = el.lastElementChild!.getBoundingClientRect();
    return [value.width, value.top - el.getBoundingClientRect().top, el.clientHeight];
  });
  await expect(row.locator(':scope > :last-child')).toHaveText('123.456.789-0');
  await expect(page.locator('.checks-open')).toHaveCount(0);
  const before = await measure();
  expect(before[0]).toBe(104);
  give();
  await page.locator('.checks-open').waitFor();
  expect(await measure()).toEqual(before);
});

test('door, picture and offline notice leave all four boxes still and clear of Save', async ({ page, shop }) => {
  let open!: () => void, show!: () => void;
  const door = new Promise<void>(resolve => { open = resolve; });
  const picture = new Promise<void>(resolve => { show = resolve; });
  const request = page.waitForRequest('**/gate/door');
  await page.route('**/gate/door', async route => { await door; await route.continue(); });
  let screen = false;
  await page.routeWebSocket(/\/live/, here => {
    const there = here.connectToServer();
    there.onMessage(async message => {
      if (JSON.parse(String(message)).t === 'screen') screen = true;
      if (screen) await picture;
      here.send(message);
    });
  });
  await page.goto('/');
  await request;
  await shop.field('Name').fill('Silva');
  await shop.field('State').focus();
  const boxes = () => page.locator('.row input').evaluateAll(async nodes => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    const save = document.querySelector('.ph-foot')!.getBoundingClientRect().top;
    return nodes.map(el => {
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute('name'), top: r.top, bottom: r.bottom, clear: r.bottom <= save &&
        [r.top + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y) === el) };
    });
  });
  const initial = await boxes();
  expect(initial.map(el => el.name)).toEqual(['name','address','postcode','state']);
  expect(initial.every(el => el.clear)).toBe(true);
  open();
  await expect.poll(() => screen).toBe(true);
  expect(await boxes()).toEqual(initial);
  show();
  await shop.old.waitFor();
  await expect(page.locator('.ph-note')).toContainText('capitals');
  expect(await boxes()).toEqual(initial);
  await page.context().setOffline(true);
  await expect(page.locator('.ph-note')).toContainText('Your phone is offline');
  await expect(shop.field('State')).toBeFocused();
  expect(await boxes()).toEqual(initial);
});

for (const notice of ['offline', 'lost']) test(`an unsolicited ${notice} notice never covers State`, async ({ page, shop }) => {
  await shop.afterExample();
  await expect(page.locator('.ph-note')).toBeEmpty();
  const field = shop.field('State');
  const measure = () => field.evaluate(el => {
    const r = el.getBoundingClientRect();
    const footer = document.querySelector('.ph-foot')!.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, covered: Math.max(0, r.bottom - footer.top) };
  });
  const before = await measure();
  expect.soft(before.covered).toBe(0);
  expect(before.top).toBeGreaterThanOrEqual(0);
  expect(before.bottom).toBeLessThanOrEqual(640);
  if (notice === 'offline') await page.context().setOffline(true);
  else {
    await shop.set({ silent: true });
    await shop.act('drop');
  }
  await expect(page.locator('.ph-note')).toContainText(notice === 'offline' ? 'Your phone is offline' : 'You can write now.');
  expect(await measure()).toEqual(before);
});
