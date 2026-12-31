import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { bent, OldScreenView, straightened } from '../../src/look/crt/view.ts';
import { realScreen } from './spleen-files.ts';

// The page draws a line from a box of the old program to the phone, so it must know where a letter is.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
});
afterEach(() => vi.unstubAllGlobals());

it('a_letter_has_a_place_on_the_page', () => {
  const host = document.createElement('div');
  // The page shows the element twice as big as it is, 100 to the right and 50 down.
  vi.spyOn(host, 'offsetWidth', 'get').mockReturnValue(640);
  vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 1280, 800));
  const view = new OldScreenView(host);
  view.show(realScreen('form-open'));
  expect(view.placeOf(0, 0)).toEqual([100, 50]);
  expect(view.placeOf(9, 22)).toEqual([100 + 22 * 16, 50 + 9 * 32]);
  expect(view.shows).toEqual({ row: 0, col: 0, rows: 25, cols: 80 });
  view.end();
});

it('the_bend_of_the_glass_is_taken_back', () => {
  // The glass shows the picture point bent(u) at the place u. The way back must meet it to less than a tenth of a unit.
  for (const u of [[0, 0], [0.9, 0.9], [-0.95, 0.3], [0.4, -1]] as const) {
    const back = straightened(bent(u));
    expect(Math.hypot((back[0] - u[0]) * 340, (back[1] - u[1]) * 220)).toBeLessThan(0.1);
  }
  expect(bent([1, 1])[0]).toBeGreaterThan(1);
});
