import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Checker } from '../../src/local/checker';
import { realChecker } from './book';
import { ACTS, MOMENTS, play, type Act, type Happens, type One, type Tap } from './model';

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });

/** The 14 faults that a review found in the code that merged the work of the desk by itself, one line for each. */
const FOUND: [string, Happens[], Tap[]?][] = [
  ['1 a reload after the mixed book was kept', [{ at: 'typed', does: 'phone5' }, { at: 'after keep', does: 'reload' }]],
  ['2 the desk finishes our form, then a new try', [{ at: 'typing', does: 'ours' }, { at: 'typing', does: 'phone5' }]],
  ['3 a new try of an entry that is in doubt', [{ at: 'typed', does: 'phone5' }]],
  ['4 the desk before and during the same try', [{ at: 'first', does: 'phone5' }, { at: 'typing', does: 'phone6' }]],
  ['5 the desk takes the number that we had in mind', [{ at: 'typing', does: 'add' }]],
  ['6 another file of the shop', [{ at: 'typing', does: 'parts' }]],
  ['7 a broken letter hides real work', [{ at: 'typed', does: 'phone5' }, { at: 'typed', does: 'corrupt' }]],
  ['8 a broken letter, and no screen to ask', [{ at: 'typed', does: 'corrupt' }, { at: 'open 1', does: 'noScreen' }], ['last', 'again']],
  ['9 the plug is pulled after the desk worked while we typed', [{ at: 'typed', does: 'phone5' }, { at: 'typed', does: 'cut' }]],
  ['10 a reload while the work of the desk waits', [{ at: 'idle', does: 'phone5' }, { at: 'open 2', does: 'noScreen' }], ['reload', 'again']],
  ['11a the first computer, after its disk was read', [{ at: 'typed', does: 'phone5' }, { at: 'open 1', does: 'phone6' }]],
  ['11b the second computer, while we look', [{ at: 'opened 2', does: 'phone5' }]],
  ['12 the desk works again and again', [1, 2, 3, 4, 5].map((nth) => ({ at: 'first', does: nth % 2 ? 'phone5' : 'phone6', nth }) as Happens)],
  ['13 another tab went on', [{ at: 'idle', does: 'phone5' }, { at: 'idle', does: 'tab' }], ['again', 'other', 'again']],
  ['14 the screen shows another customer', [{ at: 'idle', does: 'phone5' }, { at: 'open 2', does: 'wrongCode' }]],
];
it.each(FOUND)('%s', async (_name, happens, taps) => { expect(await play(checker, happens, taps)).toEqual([]); });
/** Faults of the new rule that the random orders found while it was written. */
const OURS: [string, Happens[], Tap[]][] = [
  ['the plug is pulled during the last look', [{ at: 'idle', does: 'add' }, { at: 'files 2', does: 'cut' }], ['last', 'again']],
  ['the same tap while the question is written down', [{ at: 'typed', does: 'phone5' }, { at: 'before keep', does: 'again' }], ['again', 'found', 'again']],
];
it.each(OURS)('%s', async (_name, happens, taps) => { expect(await play(checker, happens, taps)).toEqual([]); });
/** Two things at once, the answer, and the record that we saved: the faults of the second review, one line for each. */
const ANSWERS: [string, Happens[], Tap[]][] = [
  ['the answer while the old computer starts after the plug', [{ at: 'first', does: 'phone5' }, { at: 'start', does: 'slow', nth: 2 }], [['cut', 'found'], 'found', 'again']],
  ['the answer and the same entry at once, when it can be in that book', [{ at: 'typed', does: 'phone5' }], [['found', 'again'], 'again', 'other']],
  ['two taps at once, and a second question behind', [{ at: 'first', does: 'phone5' }, { at: 'plug', does: 'phone6', nth: 2 }], ['cut', 'cut', ['last', 'last'], 'again']],
  ['the desk changes the record that we saved', [{ at: 'first', does: 'own', nth: 2 }], ['other', 'found', 'again']],
  ['the desk deletes the record that we saved', [{ at: 'first', does: 'gone', nth: 2 }], ['other', 'found', 'again', 'reload']],
  ['the old computer after an answer does not start, and an entry came', [{ at: 'typed', does: 'phone5' }, { at: 'start', does: 'noStart', nth: 2 }], [['found', 'other'], 'again']],
  ['it does not start after the plug either', [{ at: 'start', does: 'noStart', nth: 3 }], ['cut', 'other']],
  ['the person looked at the book before, and now it is there', [{ at: 'typed', does: 'phone5' }], [['found', 'looked'], 'again', 'looked']],
  ['the plug while the second computer starts: nobody is asked', [{ at: 'start', does: 'cut', nth: 2 }], ['other']],
  ['an entry that was given up, and the same person typed by hand', [{ at: 'typing', does: 'stop' }, { at: 'typing', does: 'stop' }, { at: 'plug', does: 'ours', nth: 2 }], ['cut', 'cut', 'found', 'again']],
  ['a double tap, and a second question behind the first', [{ at: 'first', does: 'phone5' }, { at: 'plug', does: 'phone6', nth: 2 }], ['cut', 'cut', 'last twice', 'last']],
  ['the storage fails once while a question is open', [{ at: 'first', does: 'phone5' }, { at: 'before put', does: 'shut', nth: 3 }], ['other', 'other', 'last']],
  ['the page leaves the book between two computers', [{ at: 'gap', does: 'close' }], ['again']],
  ['the plug is pulled between two computers', [{ at: 'gap', does: 'cut' }], ['last', 'again']],
  ['two entries wait when the page opens', [{ at: 'idle', does: 'both' }, { at: 'typing', does: 'cut' }], ['last', 'again']],
  ['another tab was faster, and then nobody can read the second computer: somebody can have worked there, so a person is asked', [{ at: 'before keep', does: 'tab' }, { at: 'files 2', does: 'noScreen', nth: 2 }], ['last', 'again']],
  ['70004: the same, and more', [{ at: 'before keep', does: 'tab' }, { at: 'gap', does: 'tab' }, { at: 'first', does: 'gone', nth: 2 }, { at: 'files 2', does: 'noScreen', nth: 2 }], ['last', 'found', ['other', 'again'], ['cut', 'last'], 'cut', 'found', 'again']],
  ['the person looked, and it is not there', [{ at: 'typed', does: 'gone' }], ['found', 'looked', 'again']],
];
it.each(ANSWERS)('%s', async (_name, happens, taps) => { expect(await play(checker, happens, taps)).toEqual([]); });
it('nothing happens, and the entry is saved', async () => { expect(await play(checker, [])).toEqual([]); });

// What goes wrong here is planted, so its warnings say nothing new.
beforeEach(() => { vi.spyOn(console, 'warn').mockReturnValue(undefined); });
afterEach(() => { vi.restoreAllMocks(); });

/** The same numbers for the same seed, so a fault can be played again. */
function dice(seed: number) {
  let a = seed * 0x9e3779b1;
  return (below: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}
const TAPS: One[] = ['found', 'last', 'again', 'reload', 'other', 'looked', 'cut', 'found twice', 'last twice'];
const BOTH: One[] = ['found', 'last', 'again', 'other', 'cut', 'looked'];
/** What somebody does at the computer that stands there. The same person as ours is the hardest. */
const DESK: Act[] = ['ours', 'ours', 'ours', 'phone6', 'add'];
function orders(seed: number): [Happens[], Tap[]] {
  const any = dice(seed);
  // Some things need several steps in a row that hardly ever fall together: an entry that is given up after two tries, and a plug that is pulled twice,
  // with somebody at the computer in between. One of three orders begins with the first, one of three with the second.
  const [stops, plugs] = [!any(3), !any(3)];
  const at = (['first', 'typing', 'typed'] as const)[any(3)]!;
  return [
    [...(stops ? [{ at, does: 'stop' }, { at, does: 'stop' }] as Happens[] : []), ...(plugs ? [{ at: 'plug', does: DESK[any(DESK.length)]!, nth: 2 }] as Happens[] : []), ...Array.from({ length: 1 + any(stops || plugs ? 2 : 4) }, () => ({ at: MOMENTS[any(MOMENTS.length)]!, does: ACTS[any(ACTS.length)]!, nth: any(4) ? 1 : 2 }))],
    [...(plugs ? ['cut', 'cut'] as Tap[] : []), ...Array.from({ length: plugs ? 3 : 5 }, (): Tap => (any(3) ? TAPS[any(TAPS.length)]! : [BOTH[any(BOTH.length)]!, BOTH[any(BOTH.length)]!])), 'found', 'again'],
  ];
}
/** Two orders in which this judge was wrong, not the copy. 30400: a look at the other tab waited for this one, which was still opening and waited for that look.
 *  30613: two answers at once, the first one failed, and the judge then forgot that the second one was on its way. */
const JUDGE: [number, Happens[]][] = [
  [30400, []], [30400, [{ at: 'open 2', does: 'taken', nth: 2 }, { at: 'answer', does: 'taken' }]],
  [30613, []], [30613, [{ at: 'before put', does: 'taken' }]],
];
it.each(JUDGE)('order %i, with %j', async (seed, more) => {
  const [happens, taps] = orders(seed);
  expect(await play(checker, [...happens, ...more], taps)).toEqual([]);
});
const FROM = Number(process.env.MODEL_FROM ?? 1);
const MANY = Number(process.env.MODEL_ORDERS ?? 200);
it(`${MANY} random orders`, async () => {
  const wrong: string[] = [];
  for (let seed = FROM; seed < FROM + MANY; seed++) {
    const [happens, taps] = orders(seed);
    const broken = await play(checker, happens, taps);
    if (broken.length) wrong.push(`${seed}: ${happens.map((h) => `${h.does} at ${h.at} (${h.nth})`).join(', ')}; ${JSON.stringify(taps)}: ${broken[0]}`);
  }
  expect(wrong).toEqual([]);
}, 10000 + MANY * 3000);

it.each(MOMENTS.map((at) => [at] as const))('the book is taken over in another tab: %s', async (at) => {
  // A question is open at some of these moments only.
  expect(await play(checker, [{ at, does: 'taken' }])).toEqual([]);
  expect(await play(checker, [{ at: 'first', does: 'phone5' }, { at, does: 'taken' }], ['last', 'cut', 'again', 'found', 'again'])).toEqual([]);
});
it(`${MANY} random orders with a take-over in the middle, or several`, async () => {
  const wrong: string[] = [];
  for (let seed = FROM; seed < FROM + MANY; seed++) {
    const [happens, taps] = orders(seed);
    const any = dice(seed + 500000);
    const all: Happens[] = [...happens, ...Array.from({ length: 1 + any(3) }, () => ({ at: MOMENTS[any(MOMENTS.length)]!, does: 'taken' as const, nth: 1 + any(2) }))];
    const broken = await play(checker, all, taps);
    if (broken.length) wrong.push(`${seed}: ${all.map((h) => `${h.does} at ${h.at} (${h.nth})`).join(', ')}; ${JSON.stringify(taps)}: ${broken[0]}`);
  }
  expect(wrong).toEqual([]);
}, 10000 + MANY * 3000);
