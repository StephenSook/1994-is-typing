// Check the narrowest phone and the change to the tall strip, on both sides of the height query.
import { randomUUID } from 'node:crypto';
import { chromium, webkit } from '@playwright/test';
import { languages } from './run.ts';

const engine = process.argv[2]!;
const browser = await ({ chromium, webkit }[engine])!.launch({ executablePath: engine === 'webkit' ? webkit.executablePath() : undefined });
let failed = 0;
try {
  for (const lang of languages) {
    const page = await browser.newPage({ locale: lang, viewport: { width: 320, height: 720 }, reducedMotion: 'reduce',
      baseURL: 'https://localhost:4194', ignoreHTTPSErrors: true, extraHTTPHeaders: { 'x-world': randomUUID() } });
    await page.request.post('/control', { data: { set: { start: 0, letter: 2 } } });
    await page.goto('/');
    await page.locator('.answer[data-key=saved] .ph-main').click();
    await page.locator('.ph-more').waitFor();
    await page.locator('.bar-sound').waitFor();
    for (const width of [320, 656, 768]) for (const height of [719, 720]) {
      await page.setViewportSize({ width, height });
      const result = await page.locator('.ph').evaluate(async form => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
        const foot = form.querySelector<HTMLElement>('.ph-foot')!;
        const rows = [...form.querySelectorAll<HTMLElement>('.ph-rows .row')].map(e => e.offsetHeight).sort((a,b) => b-a);
        return { lang: document.documentElement.lang, width: innerWidth, height: innerHeight,
          fixed: getComputedStyle(foot).position === 'sticky', form: form.clientHeight, save: foot.offsetHeight,
          rows, free: form.clientHeight - foot.offsetHeight - rows[0]! - rows[1]! };
      });
      const ok = result.width === width && result.height === height && result.lang === lang &&
        result.fixed === (height === 720) && result.rows.length >= 2 && result.free >= 0;
      if (!ok) failed++;
      process.stdout.write(JSON.stringify({ engine, ...result, ok }) + '\n');
    }
    await page.close();
  }
} finally { await browser.close(); }
if (failed) process.exitCode = 1;
