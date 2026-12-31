import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import numbers from '../../../docs/proof/numbers.json' with { type: 'json' };

test.describe('printed report', () => {
  test.use({ javaScriptEnabled: false });

  test('the page has every number with scripts turned off', async ({ page }) => {
    await page.goto('/proof/');
    await expect(page.locator('#h-limits')).toBeVisible();
    await expect(page.locator('#example')).toBeHidden();
    for (const summary of await page.locator('details summary').all()) await summary.click();
    for (const group of numbers.groups) for (const entry of group.entries) {
      const row = page.locator('#' + entry.id);
      await expect(row.locator('.result')).toHaveText(entry.result ?? 'Not run yet.');
      if (entry.result === null) continue;
      for (const text of [entry.tries, entry.ran, entry.when.date, entry.not, entry.command]) {
        await expect(row.getByText(text).first()).toBeVisible();
      }
      for (const s of entry.sources) await expect(row.getByLabel(s.file + ', line ' + s.line, { exact: true })).toBeVisible();
    }
    for (const program of numbers.programs) {
      const row = page.locator('#programs tbody tr').filter({ hasText: program.name });
      await expect(row.locator('td')).toHaveText([program.year, program.boxes, program.corrections].map(String));
    }
    const example = page.locator('#example');
    await expect(example).toBeVisible();
    for (const value of Object.values(numbers.example)) await expect(example).toContainText(String(value));
    await expect(example.locator('iframe')).toHaveCount(1);
    await expect(example.locator('iframe')).toBeHidden();
    await expect(page.getByText(/Files never leave/)).toContainText(numbers.fileMiB + ' MiB');
    await expect(page.getByText(/Files never leave/)).toContainText(numbers.fileCells.toLocaleString('en-US'));
    await expect(page.locator('tr[data-state]')).toHaveCount(5);
    await expect(page.getByText('The old program said no')).toBeVisible();
    const corrected = page.locator('#corrected > li');
    await expect(corrected).toHaveCount(numbers.corrected.length);
    for (const [i, c] of numbers.corrected.entries()) {
      for (const words of [c.about, c.date, c.before, c.now]) await expect(corrected.nth(i)).toContainText(words);
      await expect(corrected.nth(i).getByRole('link', { name: 'change ' + c.commit })).toBeVisible();
    }
    for (const p of numbers.troubles) {
      const own = page.locator('#troubles').getByRole('region', { name: p.name });
      for (const s of [...p.wrong, ...p.untried]) await expect(own.getByRole('listitem').filter({ hasText: s.text }).getByLabel(s.source.file + ', line ' + s.source.line, { exact: true })).toBeVisible();
    }
    for (const r of numbers.receipts) await expect(page.locator('#receipts tbody tr').filter({ hasText: r.what }).locator('td')).toHaveText([r.receipt, r.kept]);
    expect(await page.locator('body').evaluate(body => body.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test('letters twice as large stay on the page', async ({ page }) => {
  await page.goto('/proof/');
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%', 'important'));
  for (const width of [390, 834, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width)).toBeLessThanOrEqual(0);
  }
});

test('estimate changes when a visitor fills in a volume', async ({ page }) => {
  await page.goto('/proof/');
  await page.getByText('Cost calculator', { exact: true }).and(page.locator('summary')).click();
  const cost = page.frameLocator('iframe[title="Change the cost estimate"]');
  await expect(cost.getByLabel(/Saved records/)).toBeEmpty();
  await cost.getByLabel(/Sleeps/).fill('0');
  await cost.getByLabel(/Awake minutes/).fill('90');
  await cost.getByLabel(/US cents/).fill('4');
  await cost.getByLabel(/Saved records/).fill('12');
  await expect(cost.locator('output')).toContainText('6 cents per shop per day. 0.5 cents per record');
  await cost.getByLabel(/Saved records/).fill('0');
  await expect(cost.locator('output')).not.toContainText('per record');
});

test('only the checker downloads after two files, and no file is sent', async ({ page, context }) => {
  const requests: string[] = [];
  const unexpected: string[] = [];
  context.on('request', request => {
    const url = new URL(request.url());
    requests.push(url.pathname);
    if (request.method() !== 'GET' || request.postDataBuffer() || url.search ||
        url.hostname !== 'localhost' || !/^\/(proof\/(compare\.html|cost\.html)?|assets\/[\w.-]+\.(js|css|woff2|png|pack))$/.test(url.pathname)) {
      unexpected.push(url.pathname);
    }
  });
  await page.goto('/proof/');
  await page.locator('summary').filter({ hasText: 'Compare two files' }).click();
  const tool = page.frameLocator('iframe[title="Compare DBF files"]');
  const out = tool.locator('output');
  const packs = () => requests.filter(name => name.endsWith('.pack'));
  const original = readFileSync(join(import.meta.dirname, '../../../programs/sccv/book/CVBCLIEN.DBF'));
  const input = (buffer: Buffer) => ({ name: 'local-file.dbf', mimeType: 'application/octet-stream', buffer });
  await tool.getByLabel('Before').setInputFiles(input(original));
  await expect(out).toContainText('Choose the other file');
  await tool.getByLabel('After').setInputFiles(input(Buffer.alloc(numbers.fileMiB * 1024 ** 2 + 1)));
  await expect(out).toContainText('smaller');
  expect(packs()).toEqual([]);
  const changed = Buffer.from(original);
  changed.write('<img src=x>', changed.readUInt16LE(8) + 6);
  await tool.getByLabel('After').setInputFiles(input(changed));
  await expect(out).toContainText('0 added, 1 changed, 0 deleted');
  expect(packs()).toHaveLength(1);
  expect(packs()[0]).toMatch(/^\/assets\/web_bg\.wasm-[\w-]+\.pack$/);
  await expect(tool.locator('img')).toHaveCount(0);
  await tool.getByRole('button', { name: 'Clear files' }).click();
  await expect(out).toBeEmpty();
  await tool.locator('.drop').evaluate((target, bytes) => {
    const dataTransfer = new DataTransfer();
    for (const name of ['before.dbf', 'after.dbf']) dataTransfer.items.add(new File([new Uint8Array(bytes)], name));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
  }, [...original]);
  await expect(out).toContainText('0 added, 0 changed, 0 deleted');
  await tool.getByLabel('After').setInputFiles(input(Buffer.from('<script>wrong file</script>')));
  await expect(out).toContainText('Choose two complete DBF files');
  expect(unexpected).toEqual([]);
});
