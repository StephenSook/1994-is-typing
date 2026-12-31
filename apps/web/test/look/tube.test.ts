import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dimFor, OFF_MS, ON_MS, tubeAt } from '../../src/look/crt/tube.ts';

describe('the tube when power is cut and comes back', () => {
  it('off: closes to one bright line, then a dot, then nothing', () => {
    expect(tubeAt('off', 0)).toMatchObject({ open: 1, wide: 1, beam: 1, done: false });
    const line = tubeAt('off', OFF_MS);
    expect(line.open).toBeLessThan(0.01);
    expect(line.wide).toBe(1);
    expect(line.beam).toBeGreaterThan(1);
    expect(tubeAt('off', 5000)).toMatchObject({ beam: 0, done: true });
  });
  it('on: opens from the line, then gets bright and sharp', () => {
    expect(tubeAt('on', 0).open).toBeLessThan(0.01);
    expect(tubeAt('on', ON_MS).open).toBe(1);
    expect(tubeAt('on', ON_MS).beam).toBeLessThan(1);
    expect(tubeAt('on', ON_MS).blur).toBeGreaterThan(0);
    expect(tubeAt('on', 5000)).toEqual({ open: 1, wide: 1, beam: 1, blur: 0, done: true });
  });
  it('every value moves without a jump', () => {
    for (const way of ['on', 'off'] as const) {
      for (let ms = 1, was = tubeAt(way, 0); ms < 3000; ms++) {
        const now = tubeAt(way, ms);
        for (const k of ['open', 'wide', 'beam', 'blur'] as const) expect(Math.abs(now[k] - was[k]), `${way} ${k} at ${ms} ms`).toBeLessThan(0.06);
        was = now;
      }
    }
  });
  it('uses the times of the design tokens', () => {
    const css = readFileSync(join(import.meta.dirname, '../../src/look/tokens.css'), 'utf8');
    expect(css).toContain(`--t-screen-on: ${ON_MS}ms;`);
    expect(css).toContain(`--t-screen-off: ${OFF_MS}ms;`);
  });
});

it('an old picture is dimmed after 2 seconds, more with age, and stays readable', () => {
  expect(dimFor(0)).toBe(1);
  expect(dimFor(1.9)).toBe(1);
  expect(dimFor(2)).toBeLessThan(0.85);
  expect(dimFor(12)).toBeLessThan(dimFor(3));
  expect(dimFor(3600)).toBeGreaterThanOrEqual(0.45);
});
