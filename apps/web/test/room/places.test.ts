import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { closeView, placesFor, seenFrom, viewAt } from '../../src/look/room/camera.ts';
import { keyFor } from '../../src/look/room/keys.ts';
import { PHONE_CUT, PHONE_UNTIL, PICTURE, PLACES, frameFor, onPage, type Box } from '../../src/look/room/places.ts';

const here = import.meta.dirname;
const room = join(here, '../../public/room');
const text = (path: string) => readFileSync(join(here, path), 'utf8');
const lines = JSON.parse(text('lines.json')) as { from: string; x: number; y: number } & Record<'across' | 'downGlass' | 'downPhone', { at: number; values: number[] }>;
const JUDGED = [[1280, 800], [1440, 900], [1920, 1080], [2560, 1440]] as const;
const bottom = (b: Box) => b.y + b.height;
const right = (b: Box) => b.x + b.width;

describe('the places file', () => {
  it('is the same for the page and for the public folder', () => {
    expect(text('../../src/look/room/places.data.json')).toBe(readFileSync(join(room, 'places.json'), 'utf8'));
  });

  it('gives the same rectangles as the camera script at every size', () => {
    const sizes = Object.entries(PLACES.sizes);
    expect(sizes.length).toBe(7);
    for (const [size, want] of sizes) {
      const [w, h] = size.split('x').map(Number) as [number, number];
      const f = frameFor(w, h);
      expect(f.scale).toBeCloseTo(want.scale, 4);
      for (const name of ['glass', 'phone', 'program'] as const) {
        const got = onPage(PLACES[name], f);
        for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(got[side] - want[name][side]), `${size} ${name} ${side}`).toBeLessThan(0.51);
      }
    }
  });
});

/** The first and last point of the longest run of values that pass. */
function run(values: readonly number[], pass: (v: number) => boolean): [number, number] {
  let best: [number, number] = [0, 0];
  let from = -1;
  for (let i = 0; i <= values.length; i++) {
    if (i < values.length && pass(values[i]!)) { if (from < 0) from = i; continue; }
    if (from >= 0 && i - from > best[1] - best[0]) best = [from, i];
    from = -1;
  }
  return best;
}

describe('the picture', () => {
  const sha = createHash('sha256').update(readFileSync(join(room, 'room-day-2240.webp'))).digest('hex');
  it('is the one that was measured', () => { expect(lines.from).toBe(sha); });

  it('shows the phone exactly where places.json says', () => {
    const p = PLACES.phone;
    const white = (v: number) => v > 225;
    const across = run(lines.across.values, white);
    const down = run(lines.downPhone.values, white);
    expect(Math.abs(across[0] + lines.x - p.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(across[1] + lines.x - right(p))).toBeLessThanOrEqual(1);
    expect(Math.abs(down[0] + lines.y - p.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(down[1] + lines.y - bottom(p))).toBeLessThanOrEqual(1);
  });

  it('shows the edges of the glass exactly where places.json says', () => {
    // The rim slopes in and meets the glass in a dark crease. Coming from outside, the first dark point is the edge.
    const crease = (values: readonly number[], near: number, inwards: 1 | -1): number => {
      for (let i = near - 10 * inwards; i !== near + 11 * inwards; i += inwards) if (values[i]! < 9) return i;
      return NaN;
    };
    const g = PLACES.glass;
    for (const [side, values, from, want, inwards] of [['left', lines.across.values, lines.x, g.x, 1], ['right', lines.across.values, lines.x, right(g), -1], ['top', lines.downGlass.values, lines.y, g.y, 1], ['bottom', lines.downGlass.values, lines.y, bottom(g), -1]] as const) {
      expect(Math.abs(crease(values, want - from, inwards) + from - want), side).toBeLessThanOrEqual(2);
    }
  });
});

describe('both screens', () => {
  it.each(JUDGED)('are whole and big enough at %i x %i', (w, h) => {
    const at = placesFor(w, h);
    const inside = (b: Box) => b.x >= 0 && b.y >= 0 && right(b) <= w && bottom(b) <= h;
    expect(at.twoScreens).toBe(true);
    for (const name of ['glass', 'program', 'phone', 'name', 'tapes', 'note', 'cat', 'monitorLight', 'diskLight', 'clock'] as const) expect(inside(at[name]!), name).toBe(true);
    expect(at.phone!.width).toBeGreaterThanOrEqual(352);
    expect(at.phone!.height).toBeGreaterThanOrEqual(690);
    // 80 x 25 letters of 8 x 16, in whole steps, on whole pixels
    expect([1, 1.5, 2, 3]).toContain(at.program.step);
    expect(at.program.width).toBe(640 * at.program.step);
    expect(Number.isInteger(at.program.x) && Number.isInteger(at.program.y)).toBe(true);
    expect(at.program.x >= at.glass.x && right(at.program) <= right(at.glass) && at.program.y >= at.glass.y && bottom(at.program) <= bottom(at.glass)).toBe(true);
    // the two screens never touch, and the name is over the glass, free of the cat's head
    expect(right(at.glass)).toBeLessThan(at.phone!.x);
    expect(bottom(at.name)).toBeLessThan(at.glass.y);
  });

  it('keeps the whole picture behind every window, so no edge shows', () => {
    for (let w = 800; w <= 3840; w += 80) {
      for (let h = 480; h <= 2160; h += 80) {
        const f = frameFor(w, h);
        expect(f.left).toBeGreaterThanOrEqual(PICTURE.x - 1);
        expect(f.top).toBeGreaterThanOrEqual(PICTURE.y - 1);
        expect(f.left + w / f.scale).toBeLessThanOrEqual(PICTURE.x + PICTURE.width + 1);
        expect(f.top + h / f.scale).toBeLessThanOrEqual(PICTURE.y + PICTURE.height + 1);
      }
    }
  });

  it('shows a phone the name, the cat and the whole monitor, on the cut made for phones', () => {
    for (let w = 320; w < PHONE_UNTIL; w += 7) {
      const at = placesFor(w, (w * PHONE_CUT.height) / PHONE_CUT.width);
      for (const box of [at.name, at.cat, at.glass, at.tapes, at.keys[keyFor(' ')!]!]) expect(box.x >= 0 && right(box) <= w && box.y >= 0 && bottom(box) <= at.frame.height, `${w}`).toBe(true);
    }
    // the same numbers as in the style sheet and in art/build.sh
    const css = text('../../src/look/room/room.css');
    const part = /img \{ left: ([\d.]+)%; top: ([\d.]+)%; width: ([\d.]+)%; height: ([\d.]+)%/.exec(css)!.slice(1).map(Number);
    [(PHONE_CUT.x - PICTURE.x) / PICTURE.width, (PHONE_CUT.y - PICTURE.y) / PICTURE.height, PHONE_CUT.width / PICTURE.width, PHONE_CUT.height / PICTURE.height].forEach((want, i) => { expect(part[i]).toBeCloseTo(want * 100, 3); });
    // A page that is read from the right obeys the right edge and not the left one, unless there is none.
    expect(css).toMatch(/img \{ left: 23[^}]*right: auto/);
    expect(text('../../../../art/build.sh')).toContain(`-crop ${PHONE_CUT.width * 2}x${PHONE_CUT.height * 2}+${(PHONE_CUT.x - PICTURE.x) * 2}+${(PHONE_CUT.y - PICTURE.y) * 2} `);
  });

  it('stay upright rectangles while the eye moves to the glass', () => {
    const f = frameFor(1440, 900);
    let wide = 0;
    for (let t = 0; t <= 1.001; t += 0.1) {
      const b = seenFrom(PLACES.glass, PLACES.camera.glassDistance, viewAt(f, Math.min(1, t)), f)!;
      expect(b.width / b.height).toBeCloseTo(PLACES.glass.width / PLACES.glass.height, 6);
      expect(b.width).toBeGreaterThan(wide);
      wide = b.width;
    }
    const close = closeView(f);
    expect(close.y).toBeGreaterThanOrEqual(PICTURE.y);
  });

  it.each([[1280, 800, 1.5], [1440, 900, 2], [1920, 1080, 2], [2560, 1440, 3]])('shows the whole glass close up at %i x %i, with letters %d times as big', (w, h, step) => {
    const at = placesFor(w, h, 1);
    expect(at.glass.x >= 0 && right(at.glass) <= w && at.glass.y >= 0 && bottom(at.glass) <= h).toBe(true);
    expect(at.program.step).toBe(step);
    expect(step).toBeGreaterThan(placesFor(w, h, 0).program.step);
  });
});

describe('room.css', () => {
  const css = text('../../src/look/room/room.css');
  const value = (block: string, name: string) => new RegExp(`${name}: ([^;]+);`).exec(block)![1]!;
  const block = (start: string) => css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start)));
  /** Works out a length of the style sheet for a window, the way a browser does. */
  const count = (rule: string, w: number, h: number, vars: Record<string, number>): number => {
    const js = rule.replace(/var\((--[a-z]+)\)/g, (_, n: string) => `(${vars[n]})`).replace(/([\d.]+)cqw/g, (_, n: string) => `(${(Number(n) * w) / 100})`).replace(/([\d.]+)cqh/g, (_, n: string) => `(${(Number(n) * h) / 100})`)
      .replace(/([\d.]+)px/g, '$1').replace(/calc\(/g, '(').replace(/\b(min|max)\(/g, 'Math.$1(').replace(/clamp\(/g, 'clamp(');
    return (new Function('clamp', `return ${js}`) as (c: unknown) => number)((lo: number, v: number, hi: number) => Math.max(lo, Math.min(v, hi)));
  };

  it('puts the first picture where the script will put it', () => {
    const steps = [...css.matchAll(/@container \(min-width: (\d+)px\) and \(min-height: (\d+)px\) \{ \.backroom-stage, \.on-picture \{ --step: ([\d.]+)px/g)].map((m) => m.slice(1).map(Number) as [number, number, number]);
    expect(steps.length).toBe(3);
    const stage = block('.backroom-stage, .on-picture {');
    const wide = block('.backroom-picture, .on-picture {');
    const narrow = css.slice(css.indexOf('@container (max-width: 1099.98px)')).split('}')[0]!;
    const phone = css.slice(css.indexOf('@container (max-width: 767.98px)'));
    for (const [w, h] of [...JUDGED, [390, 446], [767, 900], [1280, 720], [1024, 768], [768, 1024], [390, 844], [1100, 700], [3840, 2160], [3840, 2400], [1728, 1000], [2000, 1200]] as const) {
      const step = steps.filter(([a, b]) => w >= a && h >= b).at(-1)?.[2] ?? count(value(stage, '--step'), w, h, {});
      const p = count(value(w < PHONE_UNTIL ? phone : stage, '--p'), w, h, { '--step': step });
      const f = frameFor(w, h);
      const from = w < PHONE_UNTIL ? phone.slice(phone.indexOf('.backroom-picture')) : w < 1100 ? narrow : wide;
      expect(p, `${w} x ${h} scale`).toBeCloseTo(f.scale, 3);
      expect(Math.abs(count(value(from, '--left'), w, h, { '--p': p }) - f.left * f.scale), `${w} x ${h} left`).toBeLessThan(0.6);
      expect(Math.abs(count(value(from, '--top'), w, h, { '--p': p }) - f.top * f.scale), `${w} x ${h} top`).toBeLessThan(0.6);
    }
  });
});

describe('the keys', () => {
  it('has a place for every letter an old form takes', () => {
    const at = placesFor(1280, 800);
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcz0123456789-./ ,') {
      const key = keyFor(letter);
      expect(key, letter).not.toBeNull();
      expect(at.keys[key!]!.width).toBeGreaterThan(10);
    }
    expect(keyFor('ç')).toBe('C');
    expect(keyFor('Enter')).toBe('Enter');
    expect(keyFor('ArrowUp')).toBeNull();
  });
});
