// The phones and this page count the same seconds. They stand in one file of the contract, and nobody writes them down a second time.
import clocks from '@1994/contract/clocks.json';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { steady } from '../../src/phone/serverTime';
import * as own from '../../src/phone/clocks';
import { waitAfter } from '../../src/phone/wait';

afterEach(() => { vi.restoreAllMocks(); });

it('every time of the contract is used here, in milliseconds', () => {
  expect({ ...own }).toMatchObject({
    HERE_EVERY: 10000, LOST_AFTER: 25000, HIDE_AFTER: 30000, ANSWER_IN: 25000, PICTURE_IN: 8000, FIRST_WAIT: 500, LONGEST_WAIT: 30000,
  });
  const { hereEvery, lostAfter, hideValuesAfter, questionLimit, pictureLimit, firstWait, longestWait, ...waits } = clocks;
  expect(Object.values(own)).toEqual(expect.arrayContaining([hereEvery, lostAfter, hideValuesAfter, questionLimit, pictureLimit, firstWait, longestWait].map((s) => s * 1000)));
  // The rule when a question is asked has these two. They come with it.
  expect(Object.keys(waits)).toEqual(['askTheRightAfter', 'askOpenEntriesEvery']);
  expect([waitAfter(0), waitAfter(1), waitAfter(20)]).toEqual([firstWait * 1000, firstWait * 2000, longestWait * 1000]);
});

it('no file of the line has a time of the contract of its own', () => {
  const src = join(import.meta.dirname, '../../src');
  const files = ['phone', 'app'].flatMap((d) => readdirSync(join(src, d)).filter((f) => f.endsWith('.ts')).map((f) => join(src, d, f)));
  expect(files.length).toBeGreaterThan(40);
  const wrong = files.filter((f) => /\b(25000|25_000|8000|8_000|45000)\b/.test(readFileSync(f, 'utf8')));
  expect(wrong).toEqual([]);
});

it('time goes on while the computer sleeps, and a clock that somebody sets back changes nothing', () => {
  const day = vi.spyOn(Date, 'now');
  const runs = vi.spyOn(performance, 'now');
  const at = (d: number, r: number) => { day.mockReturnValue(1e12 + d); runs.mockReturnValue(1000 + r); return steady(); };
  const from = at(0, 0);
  expect(at(5000, 5000) - from).toBe(5000);
  // The browser counts no time while the lid is shut.
  expect(at(65000, 5000) - from).toBe(65000);
  expect(at(65000 - 3600000, 6000) - from).toBe(66000);
  expect(at(67000 - 3600000, 8000) - from).toBe(68000);
});
