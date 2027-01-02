// The two things of /setup that a test can only do in Chromium: drop a real folder from the disk, and print to a file.
// Everything else is in setup.every-browser.spec.ts.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { inflateSync } from 'node:zlib';
import { fillAll, pick, repo, row, shop, stopAll } from './setup-shop';

const pagesOf = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length;

/** The words that stand in a file of Chromium's own printer, without their blanks. Each letter is the number of a picture there, and each font
    has a table from these numbers back to letters. */
function wordsOf(pdf: Buffer): string {
  const text = pdf.toString('latin1');
  const objects = new Map([...text.matchAll(/(?:^|\n)(\d+) 0 obj\n([\s\S]*?)\nendobj/g)].map(([, n, body]) => {
    const at = body!.indexOf('stream\n');
    if (at < 0) return [n!, body!];
    const raw = Buffer.from(body!.slice(at + 7), 'latin1');
    return [n!, body!.slice(0, at) + (body!.slice(0, at).includes('FlateDecode') ? inflateSync(raw).toString('latin1') : raw.toString('latin1'))];
  }));
  const letters = (hex: string) => Buffer.from(hex, 'hex').swap16().toString('utf16le');
  const fonts = new Map<string, Map<string, string>>();
  for (const [, name, n] of text.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const table = new Map<string, string>();
    const source = objects.get(/\/ToUnicode (\d+) 0 R/.exec(objects.get(n!) ?? '')?.[1] ?? '') ?? '';
    for (const [, part] of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const [, from, to] of part!.matchAll(/<(\w+)> <(\w+)>/g)) table.set(from!, letters(to!));
    for (const [, part] of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const [, from, to, first] of part!.matchAll(/<(\w+)> <(\w+)> <(\w+)>/g)) {
      for (let i = 0; i <= parseInt(to!, 16) - parseInt(from!, 16); i++) table.set((parseInt(from!, 16) + i).toString(16).toUpperCase().padStart(from!.length, '0'), String.fromCharCode(parseInt(first!, 16) + i));
    }
    fonts.set(name!, table);
  }
  let out = '';
  for (const body of objects.values()) {
    let font = new Map<string, string>();
    for (const [, name, hex] of body.matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9A-F]+)> Tj/g)) {
      if (name) { font = fonts.get(name)!; continue; }
      // Some fonts have numbers of one byte, others of two.
      const size = [...font.keys()][0]!.length;
      for (let i = 0; i < hex!.length; i += size) out += font.get(hex!.slice(i, i + size)) ?? '';
    }
  }
  return out.replace(/\s/g, '');
}

test('a folder can be dropped too, with every file in it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const from = shop('dhpos');
  // Chrome gives the names of a folder in parts of 100.
  for (let i = 0; i < 230; i++) writeFileSync(join(from, `OLD${i}.TMP`), 'x');
  await page.goto('/setup/');
  const box = (await page.locator('.drop').first().boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: box.x + 40, y: box.y + 20, data: { items: [], files: [from], dragOperationsMask: 1 } });
  await expect(page.locator('.said').first()).toContainText(`${readdirSync(from).length} files`);
  await pick(page, 'POS.EXE');
  await expect(row(page, 'system')).toContainText('POS.EXE');
});

test('the answer, the next step and what we did not check are words on the paper', async ({ page }) => {
  const list = ['What we did not check', 'If all files are there.', 'If the tables belong to this program.', 'If the program starts.', 'If its indexes fit its tables.'];
  await page.goto('/setup/');
  await fillAll(page);
  const print = async () => wordsOf(await page.pdf({ format: 'A4' }));
  const has = (paper: string, ...lines: string[]) => { for (const line of lines) expect(paper).toContain(line.replace(/\s/g, '')); };
  let paper = await print();
  has(paper, 'Only a try can tell', 'The next step is a try with a copy.', ...list, 'What we saw', 'Still open', 'What you answered', 'In more than one folder: ANOTHER PROGRAM/BANCO.DBF, BANCO.DBF.');
  // The ear does hear: what stands only on the screen is not there.
  expect(paper).not.toContain('Printthissheet');
  await stopAll(page);
  paper = await print();
  has(paper, 'This stops it', 'Runtime error 200', ...list);
  expect(paper).not.toContain('Onlyatrycantell');
});

test('the sheet prints on one page in every language, also with the most on it', async ({ browser }) => {
  test.setTimeout(120_000);
  const langs = readdirSync(join(repo, 'apps/web/src/setup/words')).map((f) => f.replace('.ts', ''));
  expect(langs.length).toBeGreaterThan(0);
  for (const locale of langs) {
    const context = await browser.newContext({ locale, colorScheme: 'dark', ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto('/setup/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await fillAll(page);
    for (const more of [undefined, stopAll]) {
      await more?.(page);
      for (const format of ['A4', 'Letter'] as const) expect(pagesOf(await page.pdf({ format, preferCSSPageSize: false })), `${locale} ${format} ${more ? 'stops' : ''}`).toBe(1);
    }
    await context.close();
  }
});
