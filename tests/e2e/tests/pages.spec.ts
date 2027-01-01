import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test as base } from '@playwright/test';
import { Shop } from './shop.ts';

const root = join(import.meta.dirname, '../../../apps/web/dist-pages/1994-is-typing');
const saved = 'Saved in this browser';

const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (!req.url().startsWith(baseURL!) && !/^(blob|data):/.test(req.url())) errors.push(req.url());
    });
    page.on('response', res => { if (res.status() >= 400) errors.push(res.status() + ' ' + res.url()); });
    page.on('websocket', socket => errors.push(socket.url()));
    await use(page);
    expect(errors).toEqual([]);
  },
});

test('first load fits the phone budget', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  for (const [extension, limit] of [['js', 90], ['css', 15]] as const) {
    const files = [...html.matchAll(/(?:src|href)="\/1994-is-typing\/(assets\/[^"]+)"/g)].map(m => m[1]!).filter(f => f.endsWith('.' + extension));
    expect(files.length).toBeGreaterThan(0);
    const bytes = files.reduce((sum, file) => sum + gzipSync(readFileSync(join(root, file))).length, 0);
    expect(bytes).toBeLessThan(limit * 1024);
  }
});

test('a clean phone keeps a checked practice entry across reload', async ({ page }) => {
  const shop = new Shop(page);
  const parts: string[] = [];
  page.on('request', request => {
    if (/wdosbox|sccv.*pack|web_bg|pc\.worker/.test(request.url())) parts.push(request.url());
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Practice copy in your browser' })).toBeVisible();
  expect(parts).toEqual([]);
  await shop.button(/^Start practice/).click();
  await expect(shop.answer).toContainText(saved, { timeout: 40000 });
  for (const part of ['wdosbox.wasm', 'web_bg.wasm', 'sccv-', 'pc.worker']) expect(parts.some(url => url.includes(part)), part).toBe(true);
  await shop.button('Your turn').click();
  await shop.field('Name').fill('Sample, Ann');
  await shop.field('Postcode').fill('50010000');
  await page.getByRole('combobox', { name: 'State' }).selectOption('PE');
  await shop.save.click();
  await expect(shop.answer).toContainText('is typing');
  await expect(shop.answer).toContainText(saved, { timeout: 40000 });
  await page.locator('.checks-open').click();
  await expect(page.locator('.checks ol li[data-ok=true]:visible')).toHaveCount(3);
  await expect(page.locator('.checks-how')).toHaveAttribute('href', '/1994-is-typing/proof/');
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await expect(shop.button('Undo')).toHaveCount(0);
  await page.reload();
  await shop.button(/^Start practice/).click();
  await expect(page.locator('.last li').filter({ hasText: 'Ann' })).toContainText(saved, { timeout: 40000 });
});

test('every page and local link stays under the project path', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.html'));
  expect(files).toEqual(expect.arrayContaining(['index.html', '404.html', 'join/index.html', 'learn/index.html', 'proof/index.html', 'proof/cost.html', 'proof/compare.html']));
  for (const file of files) {
    await page.goto(file);
    await expect(page.locator('h1, input').first()).toBeVisible();
    if (file === 'index.html') await expect.poll(() => page.locator('.backroom-still img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1000);
    if (file === 'join/index.html') await expect(page.getByRole('heading')).toHaveText('The old computer is not connected yet.');
    const policies = await page.locator('meta[http-equiv="Content-Security-Policy"]').evaluateAll(nodes => nodes.map(node => node.getAttribute('content')));
    expect(policies[0]).toContain("default-src 'none'");
    for (const policy of policies) expect(policy).toContain(file === 'index.html' ? "connect-src 'self' blob:;" : "connect-src 'self';");
    const links = await page.locator('a[href],iframe[src]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href') ?? node.getAttribute('src')!));
    for (const link of links) if (link.startsWith('/')) expect(new URL(link, baseURL).href.startsWith(baseURL!), link).toBe(true);
  }
});
