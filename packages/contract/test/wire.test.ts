// The one way from text to a value, and the limits of a message: docs/plan/CONTRACT.md, "Units and starting points". Rust has the same cases in rust/tests/recorded.rs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fromText, LiveEvent, Phase } from '../src/index.ts';

afterEach(() => { vi.restoreAllMocks(); });

const ODD = ['8.0', '8e0', '8E0', '1e-333', '22.0000000000000001', '2147483647.00000001', '-0', '-0.0', '1e400'];
describe.each(['as it is', 'on a platform that does not show how a number was written'])('the text of a number, %s', (platform) => {
  const read = (text: string) => {
    const parse = JSON.parse;
    if (platform !== 'as it is') vi.spyOn(JSON, 'parse').mockImplementation((all, each) => parse(all, each && function (this: unknown, key, value) { return each.call(this, key, value) as unknown; }) as unknown);
    try { return fromText(text); } catch { return 'refused'; }
  };
  const phase = (at: string) => read(`{"step":"start","at":${at},"tries":0}`);
  it.each(ODD)('%s is refused', (at) => { expect(phase(at)).toBe('refused'); });
  it.each(['0', '8', '10', '2147483647'])('%s is taken', (at) => { expect(Phase.parse(phase(at)).at).toBe(Number(at)); });
  it('the same signs in a text are letters', () => {
    const value = { a: '8.0', 'b-0': 'say "1e5", -0 \\', c: ['1.5', -7, { d: '\\" 2.5 "' }] };
    expect(read(JSON.stringify(value, null, 1))).toEqual(value);
  });
});

const picture = JSON.parse(readFileSync(join(import.meta.dirname, '../recorded/events/snapshot.json'), 'utf8')) as { value: { jobs: object[] } };
const many = (state: string, n: number) => Array.from({ length: n }, (_, i) => ({
  id: `0c6a1d8e-3f57-4c9b-8a61-${String(i).padStart(12, '0')}`, kind: 'add', state, stateVersion: 1, ...(state === 'waiting' && { queuePosition: i }),
}));
it.each([[61, 0, true], [62, 0, false], [0, 50, true], [0, 51, false], [61, 50, true]])('a picture with %i open and %i settled entries: %s', (open, settled, good) => {
  const jobs = [...many('waiting', open), ...many('refused', settled).map((j) => ({ ...j, id: j.id.replace('0c6a', '1c6a') }))];
  expect(LiveEvent.safeParse({ ...picture.value, jobs }).success).toBe(good);
});

it('a message has at most 1,048,576 bytes, counted in UTF-8', () => {
  const text = (letter: string, bytes: number) => `"${letter.repeat((bytes - 2) / new TextEncoder().encode(letter).length)}"`;
  expect(fromText(text('x', 1048576))).toHaveLength(1048574);
  expect(() => fromText(text('x', 1048577))).toThrow();
  expect(fromText(text('\u00e9', 1048576))).toHaveLength(524287);
  expect(() => fromText(text('\u00e9', 1048578))).toThrow();
});
