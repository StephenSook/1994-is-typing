// The whole client against a small shop that is the truth. WHOLE_RUNS and WHOLE_SEED play more stories, or one again.
// WHOLE_TRACE=1 writes what every page and the shop know after each step. WHOLE_LOG names a file for everything that went wrong.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
// Loaded only when somebody needs it. Here it is there from the start, so that a story does not wait for a file.
import '../../src/app/throwAway';
import { loadWords } from '../../src/words';
import { watchDatabase } from './browser';
import { chance } from './chance';
import { story } from './story';

const FIRST = Number(process.env.WHOLE_SEED ?? 1);
const RUNS = Number(process.env.WHOLE_RUNS ?? 200);
/** Stories that were wrong once. The plain run plays them too: a quiet page that came from the practice copy, a version that was forgotten there, an old "waiting" that took a proof away, a proof that came back with an older tab, and an old picture with another state. 7100440: the shop does not find an entry, and the next question at the same moment proves it again with a time of its own. There the book of this test was wrong. 7100052: one tab heard two things, another one that the shop has no such number, and then the first one took over again. 8102276: the person only looks at an entry, and the answer about it brings other rights. 438 stands here twice: a story that is played again has the same numbers, so it is another one when something of the first time is left. */
const ONCE_WRONG = process.env.WHOLE_SEED ? [] : [1814, 1952, 50037, 51301, 101420, 101500, 105641, 105645, 105794, 200602, 204612, 206414, 208170, 306034, 402091, 402288, 501942, 506342, 509882, 606079, 438, 438, 701785, 711299, 723736, 726604, 729331, 800082, 910226, 920659, 930883, 959294, 1020815, 1021166, 1030785, 1220131, 1332432, 1350597, 1360115, 2000998, 2002098, 2100748, 2200582, 2210611, 2300950, 2601711, 7100440, 7100052, 8102276];
/** Stories in which something happens that is rare. Every run plays them too, so that the list below does not depend on luck. */
const RARE = [952011, 950031, 950035, 950047, 951856, 952684, 2100020, 2102094];
const words = await loadWords('en');
const other = await loadWords('fr');
/** What has to happen in some of the stories. */
const OFTEN = ['status saved', 'status saved_at', 'status waiting_on_phone', 'status refreshing', 'status unsure', 'status conflict', 'status refused', 'wrong receipt', 'job edit saved', 'a late answer', 'an answer from before a newer word', 'a damaged entry with another state', 'two tabs', 'all pages died', 'phoneFull', 'practiceClosed', 'asked about two', 'asked about old words', 'one page stays', 'looked in the middle of an entry', 'typed old words again', 'thrown away', 'a no after an earlier send', 'an answer before the first picture', 'an old picture after a gap', 'an undo after a wait', 'a shop that did not find it', 'another language', 'saved in the practice copy', 'back from the practice copy', 'an old tab wrote', 'a number that is somebody else now', 'the same yes after a reload', 'opened again', 'without the screen'];
let leave: () => void;

beforeAll(() => {
  leave = watchDatabase();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});
afterAll(() => leave());

it(`${RUNS} random stories, and after every step nothing is said that the shop does not know`, async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: 0 });
  // The real one answers from another thread, at a moment that nobody can play again.
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_, data) => new Uint8Array(createHash('sha256').update(new Uint8Array(data as ArrayBuffer)).digest()).buffer);
  for (const name of ['error', 'warn'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
  const wrong: string[] = [];
  const seen = new Map<string, number>();
  /** The first story in which it happened. */
  const first = new Map<string, number>();
  try {
    // Each one once: a second time it has the same numbers, and would find the databases of the first time.
    for (const seed of new Set([...Array.from({ length: RUNS }, (_, i) => FIRST + i), ...ONCE_WRONG, ...RARE])) {
      // Numbers and the time of day are part of the story too, so that it can be played again.
      const numbers = chance(-seed);
      vi.spyOn(crypto, 'randomUUID').mockImplementation(() => numbers.uuid() as ReturnType<typeof crypto.randomUUID>);
      vi.setSystemTime(Date.UTC(2027, 0, 1));
      // A browser of its own, without the database of the story before. An entry that was in a line once is not put into it again.
      vi.stubGlobal('indexedDB', new IDBFactory());
      const { run, clock, seen: here } = await story(seed, words, other);
      clock((ms) => { vi.advanceTimersByTime(ms); });
      if (process.env.WHOLE_SAY) writeFileSync(process.env.WHOLE_SAY, `${seed}\n`, { flag: 'a' });
      await run().catch((error: Error) => { wrong.push(error.message); });
      for (const what of here) { seen.set(what, (seen.get(what) ?? 0) + 1); if (!first.has(what)) first.set(what, seed); }
      vi.clearAllTimers();
    }
  } finally { vi.useRealTimers(); }
  if (process.env.WHOLE_LOG) writeFileSync(process.env.WHOLE_LOG, [...wrong, JSON.stringify([...seen].sort((a, b) => a[1] - b[1]).map(([what, times]) => [what, times, first.get(what)]))].join('\n\n'));
  expect(wrong.length ? `${wrong.length} of ${RUNS}\n${wrong.slice(0, 5).join('\n\n')}` : '').toBe('');
  // A test whose stories go nowhere would be green too.
  if (RUNS >= 200) expect(OFTEN.filter((what) => !seen.has(what))).toEqual([]);
}, 60000 + RUNS * 400);
