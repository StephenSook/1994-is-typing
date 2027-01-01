// A focused sweep of the three final answers. It never publishes a grid shard.
import { randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';
import { enter, forState, languages, snapshot } from './run.ts';
import { verdict } from './verdict.ts';

const browser = await chromium.launch({ executablePath: process.env.CHROME });
let measured = 0, failed = 0;
try {
  for (const lang of process.argv.length > 2 ? process.argv.slice(2) : languages) {
    const page = await browser.newPage({ baseURL: 'https://localhost:4194', ignoreHTTPSErrors: true, locale: lang,
      viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'x-world': randomUUID() } });
    page.setDefaultTimeout(8000);
    await page.request.post('/control', { data: { set: { letter: 8, start: 0, hold: true } } });
    await enter(page);
    await page.locator('.ph-main').click();
    await page.locator('.answer[data-key=saved]').waitFor();
    for (const [index, state] of ['saved', 'refused', 'unsure'].entries()) {
      if (index) await snapshot(page, state, 100 + index);
      await page.locator('.answer[data-key=' + state + ']').waitFor();
      for (const [v, variant] of forState(state).entries()) {
        const { width, height, seated, reduce, forced, scale } = variant;
        if (v % 8 === 0) await page.setViewportSize({ width, height });
        if (v % 2 === 0) await page.emulateMedia({ forcedColors: forced ? 'active' : 'none', reducedMotion: reduce ? 'reduce' : 'no-preference' });
        if (v % 8 === 0 && width >= 1100 && height !== 480) {
          await page.locator('[data-tape=sit]').waitFor();
          if (seated) {
            await page.locator('[data-tape=sit]').click();
            await page.locator('.desk[data-layout=flat]:not(:has(.room-place:not([data-away]))) .program-glass').waitFor();
          }
        }
        await page.evaluate(async scale => {
          document.documentElement.style.fontSize = scale + '%';
          dispatchEvent(new Event('resize'));
          await document.fonts.ready;
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        }, scale);
        const faults = await verdict(page, lang, state);
        const actual = await page.evaluate(() => ({ lang: document.documentElement.lang, width: innerWidth, height: innerHeight,
          seated: !!document.querySelector('.desk[data-layout=flat]'), scale: parseFloat(getComputedStyle(document.documentElement).fontSize) * 100 / 16,
          forced: matchMedia('(forced-colors: active)').matches, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches }));
        if (actual.lang !== lang || Object.entries(actual).some(([key, value]) => key !== 'lang' && variant[key as keyof typeof variant] !== value))
          throw Error('Unexpected variant ' + JSON.stringify(actual));
        measured++;
        if (faults.length) { failed++; console.warn('fault', lang, state, v, faults); }
      }
      console.warn(lang, state, measured, failed);
      await page.locator('.bar-stand').click();
      await page.locator('.desk[data-layout=room] .phone-slot:not([data-rides])').waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await page.close();
  }
} finally { await browser.close(); }
if (failed) process.exitCode = 1;
