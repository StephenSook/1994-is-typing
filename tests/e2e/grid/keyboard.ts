import type { Page } from '@playwright/test';
import { labels } from './language.ts';

// Exercise the real lease. A matching accessible name alone does not prove
// the cap delivers the right key to the program.
export async function take(page: Page, lang: string) {
  await page.locator('.bar .menu > button').last().click();
  await page.getByRole('menuitem', { name: (await labels(lang)).take, exact: true }).click();
  await page.locator('[data-old-keyboard] input:visible').waitFor();
}

export async function pressKeys(page: Page, lang: string) {
  const keys = page.locator('[data-old-keyboard]');
  const arrows = (await labels(lang)).arrows;
  const expected = ['Up', 'Down', 'Left', 'Right', 'Enter'];
  const before = (await (await page.request.post('/control', { data: {} })).json()).pressed.length;
  for (const [index, key] of expected.entries()) {
    const cap = key === 'Enter' ? keys.locator('button').filter({ has: page.locator('kbd', { hasText: /^Enter$/ }) })
      : keys.getByRole('button', { name: arrows[index]!, exact: true });
    await cap.click();
    await page.waitForFunction(key => [...document.querySelectorAll('.crt-words')].some(el =>
      el.textContent?.includes('<' + key + '>')), key);
  }
  const { pressed } = await (await page.request.post('/control', { data: {} })).json();
  if (JSON.stringify(pressed.slice(before)) !== JSON.stringify(expected.map(key => ({ key }))))
    throw Error('Old keyboard did not deliver the five keys once each');
}
