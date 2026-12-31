import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, readTokens, type Look } from './read-tokens.ts';

const css = readFileSync(join(import.meta.dirname, '../../src/look/tokens.css'), 'utf8');
const looks = readTokens(css);

// [front, back, lowest contrast]. 4.5 for words, 3 for large words, marks, lines and focus rings.
const DESK: [string, string, number][] = [
  ['ink', 'paper', 4.5], ['ink-soft', 'paper', 4.5], ['ink', 'head', 4.5], ['ink-soft', 'head', 4.5],
  ['bar-ink', 'bar', 4.5], ['pick-ink', 'pick', 4.5], ['desk-ink', 'desk', 4.5], ['desk-ink', 'desk-dot', 4.5],
  ['good', 'paper', 4.5], ['warn', 'paper', 4.5], ['bad', 'paper', 4.5],
  ['ring', 'paper', 3], ['ring', 'desk', 3], ['ring', 'desk-dot', 3], ['ring', 'bar', 3], ['line', 'desk', 3], ['line', 'paper', 3],
];
const PHONE: [string, string, number][] = [
  ['phone-text', 'phone-card', 4.5], ['phone-text', 'phone-ground', 4.5], ['phone-muted', 'phone-card', 4.5], ['phone-muted', 'phone-ground', 4.5],
  ['field-line', 'phone-card', 3], ['field-line', 'phone-ground', 3],
  ['action-ink', 'action', 4.5], ['action-ink', 'action-press', 4.5], ['action-ink', 'action-wait', 4.5], ['action', 'phone-ground', 3], ['action-wait', 'phone-ground', 3],
  ['ok', 'ok-bg', 4.5], ['ok', 'phone-card', 4.5], ['ok', 'phone-ground', 4.5],
  ['warn-ink', 'warn-bg', 4.5], ['warn-ink', 'phone-card', 4.5], ['stop', 'stop-bg', 4.5], ['stop', 'phone-card', 4.5], ['stop', 'phone-ground', 4.5],
  ['link', 'phone-card', 4.5], ['link', 'link-bg', 4.5], ['phone-text', 'link-bg', 4.5], ['focus', 'phone-card', 3], ['focus', 'phone-ground', 3],
];
const ROOM: [string, string, number][] = [
  ['room-text', 'room', 4.5], ['room-muted', 'room', 4.5], ['room-focus', 'room', 3], ['led-on', 'room', 3], ['led-wait', 'room', 3],
];
// Colours that never carry a word or a mark by themselves.
const NO_WORDS = ['shadow', 'crt-black'];

const bad = (look: Look, pairs: typeof DESK) =>
  pairs.map(([f, b, min]) => ({ f, b, min, got: contrast(look.colours[f], look.colours[b]) })).filter((p) => !(p.got >= p.min)).map((p) => `${look.name}: ${p.f} on ${p.b} is ${p.got.toFixed(2)}, needs ${p.min}`);

describe('contrast', () => {
  it('there are eight themes, each with the lamp on and off', () => {
    expect(looks.map((l) => l.name)).toEqual(['shop', 'ledger', 'amber', 'blue', 'greenbar', 'carbon', 'slate', 'plain'].flatMap((n) => [n, `${n}, lamp off`]));
  });
  it('every_pair_can_be_read_in_every_theme', () => {
    expect(looks.flatMap((l) => bad(l, [...DESK, ...PHONE, ...ROOM]))).toEqual([]);
  });
  it('no colour is left out of the check', () => {
    const checked = new Set([...DESK, ...PHONE, ...ROOM].flatMap(([f, b]) => [f, b]).concat(NO_WORDS));
    for (const l of looks) expect(Object.keys(l.colours).filter((k) => !checked.has(k))).toEqual([]);
  });
  it('the formula gives the known answers, and a pale grey fails', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#1c1e1b', '#ffffff')).toBeCloseTo(16.8, 1);
    const pale = { ...looks[0]!, colours: { ...looks[0]!.colours, 'ink-soft': '#a9b4b2' } };
    expect(bad(pale, DESK)).toHaveLength(2);
  });
  it('a dark theme has its own dark value for every desk colour', () => {
    for (const l of looks.filter((x) => x.lampOff)) expect(l.own).toEqual(expect.arrayContaining(['desk', 'desk-dot', 'paper', 'ink', 'ink-soft', 'head', 'bar', 'bar-ink', 'pick', 'pick-ink', 'desk-ink', 'line', 'ring', 'good', 'warn', 'bad', 'shadow']));
  });
});

describe('motion', () => {
  it('reduced motion stops every movement, and keeps the 100 ms fade of the sheets', () => {
    const block = css.slice(css.indexOf('prefers-reduced-motion'));
    const times = [...css.slice(0, css.indexOf('prefers-reduced-motion')).matchAll(/--(t-[a-z-]+):/g)].map((m) => m[1]!);
    expect(times.length).toBeGreaterThanOrEqual(12);
    for (const t of times) expect(block, t).toMatch(new RegExp(`--${t}: ${t === 't-sheet' ? '100ms' : '0ms'};`));
  });
});
