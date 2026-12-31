import { beforeAll, describe, expect, it } from 'vitest';
import { readAtlas, type Atlas } from '../../src/look/crt/atlas.ts';
import { fitCell } from '../../src/look/crt/fit.ts';
import { letterTable, LETTERS, TABLE_NAMES } from '../../src/look/crt/letters.ts';
import { averageColour, COLOURS, Painter } from '../../src/look/crt/paint.ts';
import { applyScreen, type ScreenState } from '../../src/look/crt/state.ts';
import { atlasFile, fontRows, realScreen, recorded } from './spleen-files.ts';

const SIZES = { '8x16': [8, 16], '12x24': [12, 24], '16x32': [16, 32] } as const;
type Size = keyof typeof SIZES;
const atlases = {} as Record<Size, Atlas>;
const fonts = {} as Record<Size, Map<string, string[]>>;
beforeAll(async () => {
  for (const [name, [w, h]] of Object.entries(SIZES) as [Size, readonly [number, number]][]) {
    atlases[name] = await readAtlas(atlasFile(w, h), w, h);
    fonts[name] = fontRows(w, h);
  }
});

const customer = () => realScreen('question-correct');
const hex = (n: number) => `#${[n & 255, (n >> 8) & 255, (n >> 16) & 255].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const number = (c: string) => (0xff000000 | (parseInt(c.slice(5), 16) << 16) | (parseInt(c.slice(3, 5), 16) << 8) | parseInt(c.slice(1, 3), 16)) >>> 0;

/** Every pixel of a painted screen against the font's own rows. */
function wrongPixels(screen: ScreenState, dpr: number): { wrong: number; colours: string[]; checked: number } {
  const fit = fitCell(dpr, 1);
  const p = new Painter(atlases[fit.font], fit, screen.cols, screen.rows);
  p.paint(screen, letterTable(screen.table), { col: 0, row: 0 }, false, true);
  const { letters } = letterTable(screen.table);
  let wrong = 0, checked = 0;
  for (let at = 0; at < screen.cells.length; at++) {
    const rows = fonts[fit.font].get(letters[screen.cells[at]!]!)!;
    const front = number(COLOURS[screen.colours[at]! & 15]!), back = number(COLOURS[(screen.colours[at]! >> 4) & 7]!);
    const start = Math.floor(at / screen.cols) * fit.h * p.width + (at % screen.cols) * fit.w;
    for (let y = 0; y < fit.h; y++) {
      const row = rows[Math.floor(y / fit.times)]!;
      for (let x = 0; x < fit.w; x++, checked++) if (p.pixels[start + y * p.width + x] !== (row[Math.floor(x / fit.times)] === '#' ? front : back)) wrong++;
    }
  }
  return { wrong, checked, colours: [...new Set(p.pixels)].map(hex) };
}

describe('each letter is 8 screen units wide, in the size that fits the display', () => {
  it.each([[1, '8x16', 1, 8], [1.5, '12x24', 1, 12], [2, '16x32', 1, 16], [3, '12x24', 2, 24], [4, '16x32', 2, 32]] as const)('pixel ratio %s uses %s times %s', (dpr, font, times, w) => {
    expect(fitCell(dpr, 1)).toMatchObject({ font, times, w, h: 2 * w, left: 0, top: 0, cssWidth: 8, cssHeight: 16 });
  });
  it.each([1.25, 1.75, 2.25, 2.5, 2.625, 2.75, 3.5])('pixel ratio %s keeps 8 units with whole pixels and an unstretched letter inside', (dpr) => {
    const f = fitCell(dpr, 1);
    expect(f.cssWidth).toBeCloseTo(8, 10);
    expect(Number.isInteger(f.w)).toBe(true);
    const [w, h] = SIZES[f.font];
    expect(w * f.times).toBeLessThanOrEqual(f.w);
    expect(h * f.times).toBeLessThanOrEqual(f.h);
  });
  it('browser zoom never makes a letter narrower than 8 units, nor breaks a pixel', () => {
    for (const base of [1, 1.5, 2, 3]) for (const zoom of [0.9, 1, 1.1, 1.25]) {
      const f = fitCell(base * zoom, 1);
      expect(f.cssWidth).toBeGreaterThanOrEqual(8 - 1e-6);
      expect(Number.isInteger(f.w) && f.h === 2 * f.w).toBe(true);
    }
  });
});

describe('our pixels are the font\'s own pixels', () => {
  it.each([1, 1.5, 2, 3])('portuguese_customer_screen_sharp at pixel ratio %s', (dpr) => {
    const got = wrongPixels(customer(), dpr);
    expect(got.checked).toBe(640 * dpr * 400 * dpr);
    expect(got.wrong).toBe(0);
    // no mixed colour: only what the program asked for
    for (const c of got.colours) expect(COLOURS).toContain(c);
  });
  it.each([1, 1.5, 2, 3])('every byte of all 19 tables at pixel ratio %s', (dpr) => {
    for (const table of TABLE_NAMES) {
      const known = letterTable(table).letters.map((c, b) => (c !== undefined && !LETTERS.missing.includes(c) ? b : 32));
      const cells = Uint8Array.from({ length: 320 }, (_, i) => known[i % 256]!);
      expect(wrongPixels({ rows: 4, cols: 80, cells, colours: new Uint8Array(320).fill(0x1f), cursor: [99, 0], table, frame: 1 }, dpr).wrong, table).toBe(0);
    }
  });
  it('one wrong pixel is found', () => {
    const rows = fonts['8x16'].get('C')!;
    const keep = rows[5]!;
    rows[5] = '........';
    const wrong = wrongPixels(customer(), 1).wrong;
    rows[5] = keep;
    expect(wrong).toBeGreaterThan(0);
  });
  it('lines join and shades keep their pattern when the cell is wider than the letter', () => {
    const fit = fitCell(1.25, 1);
    const cells = new Uint8Array(2000).fill(32);
    cells.fill(0xc4, 0, 80); // one long line
    const p = new Painter(atlases[fit.font], fit, 80, 25);
    p.paint({ rows: 25, cols: 80, cells, colours: new Uint8Array(2000).fill(7), cursor: [99, 0], table: 'cp437', frame: 1 }, letterTable('cp437'), { col: 0, row: 0 }, false, true);
    const full = Array.from({ length: fit.h }, (_, y) => p.pixels.slice(y * p.width, (y + 1) * p.width).every((v) => hex(v) === COLOURS[7]));
    expect(full.filter(Boolean)).toHaveLength(1);
  });
});

describe('draws only what changed', () => {
  const start = () => {
    const screen = applyScreen(null, recorded('screen-full')) as ScreenState;
    const fit = fitCell(1, 1);
    const p = new Painter(atlases[fit.font], fit, 80, 25);
    const go = (s: ScreenState, cursor = true) => p.paint(s, letterTable(s.table), { col: 0, row: 0 }, cursor, true);
    return { screen, p, go };
  };
  it('the first time all rows, the second time none', () => {
    const { screen, go } = start();
    expect(go(screen)).toEqual({ top: 0, bottom: 400, cells: 2000 });
    expect(go(screen)).toBeNull();
  });
  it('one typed letter costs its own cell and the two cursor places', () => {
    const { screen, go } = start();
    go(screen);
    const next = applyScreen(screen, recorded('screen-part')) as ScreenState;
    expect(go(next)).toEqual({ top: 6 * 16, bottom: 7 * 16, cells: 3 });
  });
  it('the cursor is two lines low in its cell and blinks without touching other cells', () => {
    const { screen, p, go } = start();
    go(screen, true);
    const [row, col] = screen.cursor;
    const at = (y: number) => hex(p.pixels[(row * 16 + y) * p.width + col * 8]!);
    expect([12, 13, 14, 15].map(at)).toEqual([COLOURS[1], COLOURS[15], COLOURS[15], COLOURS[1]]);
    expect(go(screen, false)).toEqual({ top: row * 16, bottom: (row + 1) * 16, cells: 1 });
    expect([13, 14].map(at)).toEqual([COLOURS[1], COLOURS[1]]);
  });
  it('a blinking colour hides its letter and shows no bright background', () => {
    const { p } = start();
    const one: ScreenState = { rows: 25, cols: 80, cells: new Uint8Array(2000).fill(0xdb), colours: new Uint8Array(2000).fill(0x9f), cursor: [99, 0], table: 'cp437', frame: 1 };
    const paint = (blinkOn: boolean) => { p.paint(one, letterTable('cp437'), { col: 0, row: 0 }, false, blinkOn); return hex(p.pixels[0]!); };
    expect(paint(true)).toBe(COLOURS[15]);
    expect(paint(false)).toBe(COLOURS[1]);
  });
});

it('the average colour is the true average of the painted pixels', () => {
  const screen = customer();
  const fit = fitCell(1, 1);
  const p = new Painter(atlases[fit.font], fit, 80, 25);
  p.paint(screen, letterTable(screen.table), { col: 0, row: 0 }, false, true);
  const sum = [0, 0, 0];
  for (const v of p.pixels) { sum[0]! += v & 255; sum[1]! += (v >> 8) & 255; sum[2]! += (v >> 16) & 255; }
  const want = sum.map((s) => s / p.pixels.length);
  averageColour(screen, letterTable(screen.table), atlases['8x16']).forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 6));
});
