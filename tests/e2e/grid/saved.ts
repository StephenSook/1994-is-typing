import { randomUUID } from 'node:crypto';
import { chromium, firefox, webkit } from '@playwright/test';
import { languages } from './run.ts';

const engine = process.argv[2] ?? 'chromium';
const browser = await ({ chromium, firefox, webkit }[engine])!.launch({
  executablePath: engine === 'chromium' ? process.env.CHROME : engine === 'webkit' ? process.env.WEBKIT : undefined,
});
let failures = 0;
let measured = 0;
try {
  for (const locale of languages) {
    const page = await browser.newPage({ locale, baseURL: 'https://localhost:4194', ignoreHTTPSErrors: true,
      reducedMotion: 'reduce', extraHTTPHeaders: { 'x-world': randomUUID() }, viewport: { width: 390, height: 844 } });
    try {
      await page.request.post('/control', { data: { set: { start: 0, letter: 2 } } });
      await page.goto('/');
      await page.locator('.answer[data-key=saved] .ph-main').click();
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      for (const width of [390, 360, 320]) {
        await page.setViewportSize({ width, height: 844 });
        for (const [key, value] of Object.entries({ name: 'Silva ' + width, postcode: '50010000', state: 'PE' })) {
          const input = page.locator('input[name=' + key + ']');
          await input.fill(value);
          const clear = await input.evaluate(async el => {
            await document.fonts.ready;
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            if (document.activeElement !== el) return false;
            const r = el.getBoundingClientRect();
            return [r.top + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y) === el);
          });
          if (!clear) throw Error('covered field ' + key);
        }
        await page.locator('.ph-main').click();
        const say = page.locator('.answer[data-key=saved] .answer-say');
        await say.waitFor();
        const ok = await say.evaluate(async el => {
          await document.fonts.ready;
          await new Promise(requestAnimationFrame);
          const form = el.closest('form')!;
          const box = form.getBoundingClientRect();
          return !scrollY && form.scrollTop === 0 && el.getBoundingClientRect().bottom <= form.querySelector('header')!.getBoundingClientRect().top &&
            [el, el.querySelector('svg')!, el.querySelector('.answer-title')!].every(node => {
              const r = node.getBoundingClientRect();
              return r.height && r.width && r.top >= Math.max(0, box.top) && r.bottom <= Math.min(innerHeight, box.bottom)
                && r.left >= 0 && r.right <= innerWidth;
            });
        });
        measured++;
        if (!ok) { failures++; console.error(engine, locale, width, 'verdict'); }
        await page.locator('.answer[data-key=saved] .ph-main').click();
      }
    } catch (e) { console.error(locale, e); failures++; }
    finally { await page.close(); }
  }
} finally { await browser.close(); }
console.warn({ engine, measured, failures });
if (failures || measured !== languages.length * 3) process.exitCode = 1;
