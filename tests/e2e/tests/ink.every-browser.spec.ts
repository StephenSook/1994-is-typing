import { test, expect } from './shop.ts';
import { verdict } from '../grid/verdict.ts';

if (process.env.WEBKIT) test.use({ launchOptions: { executablePath: process.env.WEBKIT } });

test('opaque pseudo element cannot cover not', async ({ page }) => {
  await page.setContent('<main class="answer" data-key="unsure"><div class="answer-say">' +
    '<p class="answer-title" style="position:relative;font:32px/36px Arial;width:max-content">Could not tell</p></div></main>');
  expect(await verdict(page, 'en', 'unsure')).toEqual([]);
  await page.addStyleTag({ content: '.answer-title::after{content:"";position:absolute;inset:0 23% 0 49%;background:white;pointer-events:none}' });
  expect(await verdict(page, 'en', 'unsure')).toContain('unsure words hidden');
});

test('the title cannot crop its own last pixels', async ({ page }) => {
  await page.setContent('<main class="answer" data-key="unsure"><div class="answer-say">' +
    '<p class="answer-title" style="font:32px/36px Arial;width:max-content">Could not tell</p></div></main>');
  expect(await verdict(page, 'en', 'unsure')).toEqual([]);
  await page.addStyleTag({ content: '.answer-title{height:22px;overflow:hidden}' });
  expect(await verdict(page, 'en', 'unsure')).toContain('unsure words hidden');
});
