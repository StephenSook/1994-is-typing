// Run against the built shop and its stand-in. WebKit needs a display
// (Xvfb is enough) for the native language picker to open.
import { randomUUID } from 'node:crypto';
import { chromium, webkit, type Locator, type Page } from '@playwright/test';
import { labels } from './language.ts';

const widths = [[320,480],[667,375],[1280,720],[360,640],[375,667],[768,575],[768,640],[768,720],[844,390]] as const;
const fields = 'name address city postcode state phone rg cic birthday'.split(' ');
const engine = process.argv[2]!;
const browser = await ({ chromium, webkit }[engine])!.launch({ headless: engine !== 'webkit', executablePath: engine === 'webkit' ? webkit.executablePath() : undefined });
let failed = 0;

async function clear(el: Locator, centre = false) {
  return el.evaluate((node, centre) => {
    const hit = () => {
      const r = node.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.height >= 44 && r.width >= 44 && [r.top + 1, r.bottom - 1].every(y =>
        node.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    };
    if (hit()) return true;
    if (!centre) return false;
    node.scrollIntoView({ block: 'center', inline: 'nearest' });
    return hit();
  }, centre);
}

async function reach(page: Page, touch: boolean, n: number) {
  const issues: string[] = [];
  const resized: string[] = [];
  let picker = false;
  const more = page.locator('.ph-more');
  const save = page.locator('.ph-foot .ph-main');
  const tap = async (el: Locator, label: string) => {
    if (!await clear(el, true)) issues.push('touch ' + label);
    await el.tap();
  };
  if (touch) await tap(more, 'More');
  else await more.press('Space');
  await page.locator('input[name=birthday]').waitFor({ state: 'attached' });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) issues.push('wide form');
  const values: Record<string, string> = { name: 'Silva ' + n, postcode: '50010000', state: 'PE' };
  const seen = new Set<string>();
  if (touch) {
    for (const key of fields) {
      const input = page.locator('.row [name=' + key + ']');
      await tap(input, key);
      if (values[key]) await input.fill(values[key]);
      if (!await clear(input) || !await input.evaluate(e => e === document.activeElement)) issues.push('focus ' + key);
      seen.add(key);
    }
    await tap(save, 'Save');
  } else {
    // More stays expanded through the resize checks and the native Tab walk.
    await page.locator('.extras button.tool').last().press('Space');
    await page.locator('.find input').waitFor();
    const { width, height } = page.viewportSize()!;
    for (const key of [...fields, 'find', 'language']) {
      const field = page.locator(key === 'find' ? '.find input' : key === 'language' ? '.tool-language select' : '[name=' + key + ']');
      await page.setViewportSize({ width, height: height + 80 });
      await field.focus();
      await field.evaluate(async (el, h) => {
        await new Promise(requestAnimationFrame);
        if (document.activeElement !== el || innerHeight !== h) throw Error('Wrong height or focus before resize');
      }, height + 80);
      if (key === 'language') {
        await field.press(engine === 'webkit' ? 'Space' : 'Alt+ArrowDown');
        await page.locator('.tool-language select:open').waitFor({ state: 'attached' });
        picker = true;
      }
      await page.setViewportSize({ width, height });
      const focused = await field.evaluate(async (el, size) => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return el === document.activeElement && innerHeight === size && getComputedStyle(el.closest('form')!.querySelector('footer')!).position === 'static';
      }, height);
      if (!focused || !await clear(field)) issues.push('shorter ' + key);
      if (key === 'language') await page.keyboard.press('Escape');
      resized.push(key);
    }
    await page.locator('.ph-head h2').focus();
    for (let i = 0; i < 50; i++) {
      await page.keyboard.press('Tab');
      const active = page.locator(':focus');
      const name = await page.evaluate(() => document.activeElement?.getAttribute('name'));
      if (await save.evaluate(el => el === document.activeElement)) break;
      if (!name || !fields.includes(name)) continue;
      if (values[name]) await active.fill(values[name]);
      if (!await clear(active)) issues.push('Tab ' + name);
      seen.add(name);
    }
    if (!await save.evaluate(el => el === document.activeElement)) throw Error('Tab missed Save');
    if (!await clear(save)) issues.push('Tab Save');
    await page.keyboard.press('Enter');
  }
  for (const name of fields) if (!seen.has(name)) issues.push('missed ' + name);
  const title = page.locator('.answer[data-key=saved] .answer-title');
  await title.waitFor();
  const lang = await page.evaluate(() => document.documentElement.lang);
  if (await title.textContent() !== (await labels(lang)).saved) issues.push('wrong title');
  const visible = await title.evaluate(async node => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const range = document.createRange();
    range.selectNodeContents(node);
    const lines = [...range.getClientRects()].filter(r => r.width);
    return node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && lines.length > 0 && lines.every(r =>
      r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
        node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)));
  });
  if (!visible) issues.push('verdict');
  const receipt = page.locator('.checks-open');
  if (touch) await tap(receipt, 'receipt');
  else {
    await page.keyboard.press('Tab');
    if (!await receipt.evaluate(el => el === document.activeElement)) throw Error('Tab missed receipt');
    if (!await clear(receipt)) issues.push('Tab receipt');
    await page.keyboard.press('Space');
  }
  if (await receipt.getAttribute('aria-expanded') !== 'true') issues.push('receipt closed');
  return { issues, resized, picker };
}

try {
  for (const lang of process.argv.length > 3 ? process.argv.slice(3) : ['en','de','ar','hi']) {
    let n = 0;
    const open = async () => {
      const page = await browser.newPage({ baseURL: 'https://localhost:4194', locale: lang, hasTouch: true,
        ignoreHTTPSErrors: true, reducedMotion: 'reduce', viewport: { width: 390, height: 844 },
        extraHTTPHeaders: { 'x-world': randomUUID() } });
      page.setDefaultTimeout(8000);
      await page.request.post('/control', { data: { set: { start: 0, letter: 2 } } });
      await page.goto('/');
      await page.locator('.answer[data-key=saved] .ph-main').waitFor();
      return page;
    };
    let page = await open();
    for (const [width, height] of widths) for (const scale of [100,200,400]) for (const touch of [false,true]) {
      const row = { engine, lang, width, height, scale, touch };
      try {
        await page.locator('.answer[data-key=saved] .ph-main').click();
        await page.setViewportSize({ width, height });
        await page.evaluate(async scale => {
          document.documentElement.style.fontSize = scale + '%';
          dispatchEvent(new Event('resize'));
          await document.fonts.ready;
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        }, scale);
        if (width >= 1100) await page.locator('.room-place:not(header)').first().waitFor();
        if (!await page.evaluate(({ width, height, scale, lang }) =>
          innerWidth === width && innerHeight === height && document.documentElement.lang === lang &&
          parseFloat(getComputedStyle(document.documentElement).fontSize) === 16 * scale / 100, row))
          throw Error('Unexpected language, viewport or text size');
        const result = await reach(page, touch, ++n);
        if (await page.evaluate(() => document.documentElement.lang) !== lang) result.issues.push('language changed');
        if (result.issues.length) failed++;
        process.stdout.write(JSON.stringify({ ...row, ...result }) + '\n');
      } catch (error) {
        failed++;
        process.stdout.write(JSON.stringify({ ...row, error: String(error).slice(0, 170) }) + '\n');
        await page.close();
        page = await open();
      }
    }
    await page.close();
  }
} finally { await browser.close(); }
if (failed) process.exitCode = 1;
