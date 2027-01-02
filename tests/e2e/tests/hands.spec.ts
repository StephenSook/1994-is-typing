// What the shop says comes by itself, and a finger can be on its way then. So no button may come to lie where another one just was.
import type { Page } from '@playwright/test';
import { expect, test, type Shop } from './shop.ts';

interface Spot { name: string; quiet: boolean; x: number; y: number; w: number; h: number }
interface Look { key: string; spots: Spot[] }
/** Writes down every place that the buttons of the answer have, each time that one of them changes. */
const watch = (page: Page) => page.evaluate(() => {
  const all: Look[] = [];
  Object.assign(globalThis, { looks: all });
  let last = '';
  const look = () => {
    const answer = document.querySelector<HTMLElement>('.answer');
    const spots = [...document.querySelectorAll<HTMLElement>('.ph-foot button')].filter((b) => b.checkVisibility()).map((b) => {
      const r = b.getBoundingClientRect();
      return { name: b.textContent.trim(), quiet: b.ariaDisabled === 'true', x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    });
    const next: Look = { key: `${answer?.dataset.key} ${answer?.querySelector('.answer-say')?.textContent}`, spots };
    if (answer && JSON.stringify(next) !== last) { last = JSON.stringify(next); all.push(next); }
    requestAnimationFrame(look);
  };
  look();
});
const looks = (page: Page) => page.evaluate(() => (globalThis as unknown as { looks: Look[] }).looks);

/** For each two states in a row: no part of a button may lie where another one was. A question that waits until it can be read takes no early tap. */
function wrong(all: Look[]) {
  const out: string[] = [];
  all.slice(1).forEach((now, i) => {
    const was = all[i]!;
    for (const b of was.spots) {
      const hit = now.spots.find((s) => s.name !== b.name && !s.quiet && Math.min(s.x + s.w, b.x + b.w) - Math.max(s.x, b.x) > 2 && Math.min(s.y + s.h, b.y + b.h) - Math.max(s.y, b.y) > 2);
      if (hit) out.push(`${was.key} -> ${now.key}: ${b.name} became ${hit.name}`);
      const same = now.spots.find((s) => s.name === b.name);
      if (same && Math.abs(same.y - b.y) > 1) out.push(`${was.key} -> ${now.key}: ${b.name} moved by ${same.y - b.y}`);
    }
  });
  return out;
}

const WAYS: Record<string, (shop: Shop, page: Page) => Promise<void>> = {
  'saved, and the line breaks and comes back': async (shop, page) => {
    await expect(shop.answer).toContainText('Saved');
    await shop.act('drop');
    await page.waitForTimeout(1500);
    await page.context().setOffline(true);
    await page.waitForTimeout(700);
    await page.context().setOffline(false);
    await page.waitForTimeout(2500);
  },
  'saved, and somebody else puts an older copy back': async (shop, page) => {
    await expect(shop.answer).toContainText('Saved');
    await shop.act('restore', { rev: 1 });
    await page.waitForTimeout(1500);
  },
  ...Object.fromEntries((['refused', 'conflict', 'unsure', 'set_aside'] as const).map((end) => [`it ends as ${end}`, async (_: Shop, page: Page) => { await page.locator(`.answer[data-key=${end}]`).waitFor(); await page.waitForTimeout(500); }])),
  'the phone has no signal at first': async (shop, page) => {
    await page.context().setOffline(true);
    await page.waitForTimeout(700);
    await page.context().setOffline(false);
    await expect(shop.answer).toContainText('Saved', { timeout: 15_000 });
  },
};
for (const [place, width, height] of [['a phone', 390, 844], ['a small phone', 360, 740], ['the room', 1440, 900], ['the desk', 1440, 900]] as const)
  for (const [way, go] of Object.entries(WAYS)) test(`on ${place}, ${way}: no button comes where another one was`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await shop.afterExample();
    if (place === 'the desk') await shop.sitDown();
    await shop.person();
    const end = /it ends as (\w+)/.exec(way)?.[1] as 'refused' | undefined;
    await shop.set({ letter: 25, hold: false, ...(end && { end }) });
    await watch(page);
    await shop.save.click();
    await go(shop, page);
    const all = await looks(page);
    expect(all.length).toBeGreaterThan(2);
    expect(wrong(all)).toEqual([]);
  });
