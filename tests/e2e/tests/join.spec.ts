import AxeBuilder from '@axe-core/playwright';
import type { Page, Request } from '@playwright/test';
import { expect, NO_ADDRESS, test } from './shop.ts';

const TITLE = 'Join the shop that invited you?';
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
/** Every request that is not a file of the page itself. */
function calls(page: Page) {
  const seen: Request[] = [];
  page.on('request', (r) => { if (!/^\/(join\/?|assets\/.*|favicon.ico)$/.test(new URL(r.url()).pathname)) seen.push(r); });
  return seen;
}

for (const path of ['/join', '/join/']) {
  test(`an invitation asks first, and tells nobody before the tap: ${path}`, async ({ page, shop }) => {
    const token = (await shop.act('invite')).invitation!;
    const every: string[] = [];
    const said: string[] = [];
    page.on('request', (r) => every.push(`${r.url()} ${JSON.stringify(r.headers())} ${r.postData() ?? ''}`));
    page.on('console', (m) => said.push(m.text()));
    const asked = calls(page);
    await page.goto(`${path}#${token}`);
    await expect(heading(page)).toHaveText(TITLE);
    expect(page.url()).not.toContain('#');
    await page.waitForLoadState('networkidle');
    expect(asked.map((r) => r.url())).toEqual([]);
    expect((await shop.see()).asked).toEqual([]);
    const kept = () => page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }) + document.documentElement.outerHTML + JSON.stringify(history.state));
    expect(await kept()).not.toContain(token);
    expect(every.join()).not.toContain(token);

    await shop.button('Join the shop').click();
    await expect(page).toHaveURL('/');
    await expect(shop.save).toBeVisible();
    // The token travelled once, in the body of the one call that uses it up.
    const with_ = every.filter((line) => line.includes(token));
    expect(with_).toHaveLength(1);
    expect(with_[0]).toMatch(/^\S+\/rpc\/join_guest_shop \{/);
    expect(with_[0]!.split(token)).toHaveLength(2);
    expect(await kept()).not.toContain(token);
    expect(said.join()).not.toContain(token);
    // No shop of its own was opened, and nobody put an example into the book of somebody else.
    // An example only goes when the old computer is there, so this looks after that moment and not before it.
    await expect(shop.button('Power')).toBeEnabled({ timeout: 20000 });
    await page.waitForTimeout(1500);
    const { opened, jobs } = await shop.see();
    expect([opened, jobs]).toEqual([0, []]);
    expect(await page.evaluate(() => Object.entries(localStorage).filter(([name, list]) => name.startsWith('1994:mine') && list !== '[]'))).toEqual([]);
    // What is written here does go there.
    await shop.person();
    await shop.save.click();
    await expect(shop.answer).toContainText('Saved');
    expect((await shop.see()).jobs).toHaveLength(1);
  });
}

test('it says what is left behind, and an entry of the shop before stays here', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.set({ database: 'off' });
  await shop.person('Left, Ann');
  const tried = page.waitForResponse((r) => r.url().includes('add_job') && r.status() === 503);
  await shop.save.click();
  await tried;
  await expect(shop.answer).not.toContainText('Saved');
  const token = (await shop.act('invite')).invitation!;
  await page.goto(`/join#${token}`);
  const card = page.getByRole('main');
  await expect(card).toContainText('This browser leaves the shop it is in now.');
  await expect(card).toContainText('New entries go to the other shop.');
  // It went out and no answer came. That is not the same as never sent.
  await expect(card).toContainText(/Could not tell: 1\. They stay in this browser\./);
  await expect(card).not.toContainText('Never sent');
  // A database that is away uses nothing up.
  await shop.button('Join the shop').click();
  await expect(heading(page)).toHaveText('That did not work. Please try again.');
  await shop.set({ database: 'on' });
  await shop.button('Try again').click();
  await expect(page).toHaveURL('/');
  await expect(shop.save).toBeVisible();
  await page.waitForTimeout(1500);
  const { jobs, records } = await shop.see();
  expect([jobs, records]).toEqual([[], []]);
  await shop.button('More').click();
  await page.locator('.last button').filter({ hasText: 'Left, Ann' }).click();
  // It was sent once and no answer came, so nobody can say that the shop before does not have it.
  await expect(shop.answer).toContainText('Could not tell');
  await expect(shop.answer).toContainText('This browser has left that shop.');
});

test('a wrong invitation and a used one get the same plain answer', async ({ page, shop }) => {
  const used = (await shop.act('invite')).invitation!;
  await page.goto(`/join#${used}`);
  await shop.button('Join the shop').click();
  await expect(page).toHaveURL('/');
  const cards: string[] = [];
  for (const token of [used, 'never-was-an-invitation']) {
    await page.goto(`/join#${token}`);
    await shop.button('Join the shop').click();
    await expect(heading(page)).toHaveText('This invitation does not work any more.');
    await expect(shop.button('Try again')).toHaveCount(0);
    cards.push(await page.getByRole('main').innerText());
  }
  expect(cards[0]).toBe(cards[1]);
});

test('without an invitation, and with a second one in the same tab', async ({ page, shop }) => {
  for (const end of ['', '#', '#too-short', `#${'%20'.repeat(20)}`]) {
    await page.goto('about:blank');
    await page.goto(`/join${end}`);
    await expect(heading(page), end).toHaveText('There is no invitation here.');
  }
  const token = (await shop.act('invite')).invitation!;
  await page.evaluate((t) => { location.hash = t; }, token);
  await expect(heading(page)).toHaveText(TITLE);
  expect(page.url()).not.toContain(token);
});

test('without an address of a shop it says so and offers practice', async ({ page }) => {
  await page.goto(`${NO_ADDRESS}join#an-invitation-of-somebody`);
  await expect(heading(page)).toHaveText('The old computer is not connected yet.');
  expect(page.url()).not.toContain('#');
  await page.getByRole('link', { name: 'Practice copy in your browser' }).click();
  await expect(page.getByRole('button', { name: /^Start practice/ })).toBeVisible();
});

for (const [path, end] of [['/join', '#an-invitation-of-somebody'], ['/join', '']] as const) {
  test(`axe finds nothing on ${path}${end}, and it fits on a small phone with large letters`, async ({ page, shop }) => {
    void shop;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(path + end);
    await expect(heading(page)).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const box of await page.locator('a, button').all()) expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  });
}
