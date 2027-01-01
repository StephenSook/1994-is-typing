import { expect, test } from './shop.ts';
import { audit } from '../grid/audit.ts';
import { variants } from '../grid/run.ts';

test.use({ reducedMotion: 'reduce' });

for (const hide of ['visibility:hidden', 'opacity:0', 'width:0;overflow:hidden', 'color:transparent'])
  test('Saved words cannot disappear with ' + hide, async ({ page }) => {
    await page.setContent(`<html lang="en"><main class="ph"><div class="answer" data-key="saved">
      <div class="answer-say"><svg width="24" height="24"><rect width="24" height="24"/></svg>
      <p class="answer-title" style="${hide}">Saved</p></div></div></main></html>`);
    expect((await audit(page, 'en', 100, 'saved')).some(f => f.startsWith('saved words'))).toBe(true);
  });

test('short variants', () => {
  for (const [width, height, visualHeight] of [[768,568,568],[1100,480,480],[844,390,140],[844,390,160]])
    expect.soft(variants.some(v => v.width === width && v.height === height && v.visualHeight === visualHeight)).toBe(true);
});

test('walk Tab through hidden button and link', async ({ page }) => {
  await page.setContent(`<html lang="en"><main><button>First</button><button>Second</button><a href="#">End</a>
    <div style="position:fixed;inset:0;background:white"></div></main></html>`);
  const faults = await audit(page, 'en', 100, 'idle');
  expect(faults.filter(f => f.startsWith('focus covered'))).toHaveLength(3);
});

test('keyboard_mine needs working controls', async ({ page }) => {
  await page.setContent('<html lang="en"><main><div class="answer" data-key="keyboard_taken">Busy</div></main></html>');
  expect(await audit(page, 'en', 100, 'keyboard_mine')).toContain('keyboard missing controls');
});

test('landscape audit loads offscreen room', async ({ page, shop }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await shop.set({ start: 0, letter: 2 });
  // Keep the first paint outside the lazy loader's 120px margin.
  await page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.under-room { margin-top: 180px }');
    document.adoptedStyleSheets = [sheet];
  });
  await page.goto('/');
  await page.locator('.answer[data-key=saved]').waitFor();
  await page.locator('.under-room').waitFor({ state: 'attached' });
  expect(await page.locator('.under-room [data-thing=night]').count()).toBe(0);
  await audit(page, 'en', 100, 'idle');
  expect(await page.locator('.under-room [data-thing=night]').count()).toBe(1);
});

test('mouse window buttons are counted separately', async ({ page }) => {
  await page.setContent('<html lang="en"><main class="desk" data-layout="flat"><div class="office"><button class="win-close">X</button></div><button>Y</button></main></html>');
  const stats = { stops: 0, desktop: 0 };
  const faults = await audit(page, 'en', 100, 'idle', stats);
  expect(stats).toEqual({ stops: 2, desktop: 1 });
  expect(faults.filter(f => f.startsWith('target '))).toHaveLength(1);
});
