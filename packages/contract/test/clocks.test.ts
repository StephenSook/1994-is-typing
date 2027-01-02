// The rules of docs/plan/CONTRACT.md that need a clock, tried in every order that the sizes below allow. ORDERS.md says what (a), (b), (c) and (w) promise.
import { describe, expect, it } from 'vitest';
import CLOCKS from '../clocks.json' with { type: 'json' };
import { everyWay, steady, type Broken, type Rules, type Script, type Size } from './clocks.ts';

const NOW: Rules = { refused: 'later', lists: true, need: 'state', open: true, addLimit: true, right: 'who can', nulls: false, hides: true, silence: true, ask: CLOCKS.askTheRightAfter };
const UNDO: Script = [{ J: 'waiting' }, { J: 'saved' }, { U: 'saved', J: 'undone' }];
const SAVE = UNDO.slice(0, 2);
const TWO: Script = [{ J: 'waiting', K: 'waiting' }, { J: 'saved', K: 'saved' }, { R: 'saved', J: 'undone', K: 'undone' }];
/** J never arrived in the shop, and K is saved. Nothing confirms the right but a question about K. */
const MISSING: Partial<Size> = { entries: 2, missing: true, noLine: true, script: [{ K: 'waiting' }, { K: 'saved' }], start: 2, rights: 1, step: 10, ticks: 4 };
const NOBODY: Partial<Size> = { entries: 0, script: [], start: 0 };
const small: Size = {
  script: UNDO, start: 1, entries: 1, adds: false, noLine: false, out: false, missing: false, step: 5,
  ticks: 0, breaks: 0, silent: 0, lost: 0, rights: 0, refused: 0, busy: 0, away: 0, restarts: 0, lists: 0, looks: 0, quiet: 0,
};
// By hand: BIG_ORDERS=1 pnpm exec vitest run --maxWorkers=1 test/clocks.test.ts
const big: [string, Partial<Size>, number][] = !process.env.BIG_ORDERS ? [] : [
  ['a 403, a line breaks, and 15 seconds', { ticks: 3, refused: 1, breaks: 1 }, 285_901],
  ['the rights change, and 35 seconds', { script: SAVE, ticks: 7, rights: 1 }, 281_414],
  ['the line falls silent, another one breaks, and 30 seconds', { ticks: 6, silent: 1, breaks: 1, script: SAVE }, 162_771],
  ['no line comes any more, two entries, and 30 seconds', { noLine: true, breaks: 1, ticks: 6, entries: 2, script: TWO.slice(0, 2) }, 78_734],
  ['one entry is not in the shop, the rights change without a line, and 40 seconds', MISSING, 363_876],
];

describe('the clocks', () => {
  it.each<[string, Partial<Size>, number]>([
    ['35 seconds go by', { ticks: 7 }, 90_141],
    ['the line falls silent, and 30 seconds go by', { ticks: 6, silent: 1, script: SAVE, start: 2 }, 9_124],
    ['the shop says 503 twice, and a line breaks', { ticks: 2, busy: 2, breaks: 1 }, 14_232],
    ['the app is closed and opened, and a line breaks', { ticks: 1, restarts: 1, breaks: 1, out: true }, 15_065],
    ['a 403, and a line breaks', { ticks: 1, refused: 1, breaks: 1 }, 27_269],
    ['a 403, other rights, and a list of records', { script: SAVE, ticks: 1, refused: 1, rights: 1, lists: 1 }, 45_616],
    ['the same with no entry on the screen', { ...NOBODY, refused: 1, rights: 1, lists: 1, ticks: 2, breaks: 1 }, 9_178],
    ['an entry that nobody sees for a while, a line breaks, and a word is lost', { looks: 2, breaks: 1, lost: 1, out: true }, 10_381],
    ['two entries, a restore, and a line breaks', { entries: 2, script: TWO, breaks: 1, ticks: 1 }, 33_579],
    ['no line comes any more, and two entries are waiting', { noLine: true, breaks: 1, ticks: 2, away: 1, entries: 2, script: TWO.slice(0, 2) }, 1_915],
    ['the answer to add_job never comes, and a line breaks', { adds: true, start: 0, ticks: 2, quiet: 1, breaks: 1 }, 36_818],
    ['the rights change after a save, and 35 seconds', { script: SAVE, start: 2, ticks: 7, rights: 1 }, 130_135],
    ['one entry is not in the shop, and a line breaks', { ...MISSING, rights: 0, step: 5, ticks: 2, breaks: 1 }, 2_399],
    ...big,
  ])('%s', (_, size, situations) => {
    const found = everyWay({ ...small, ...size }, NOW);
    expect(found.reds).toEqual({});
    expect(found.situations).toBe(situations);
  }, 120_000);

  it.each<[string, Partial<Size>, Partial<Rules>, Broken, string]>([
    ['after a 403 every answer and every message confirms', { script: SAVE, refused: 1 }, { refused: 'anything' }, 'c', 'the person may not come in any more'],
    ['after a 403 only read_job confirms, and there is no entry', { ...NOBODY, refused: 1 }, { refused: 'an answer only' }, 'b', 'client: goes to the door'],
    ['a list of records from before other rights is shown', { script: SAVE, lists: 1, rights: 1 }, { lists: false }, 'c', 'arrives: the list of records, read under rights 1'],
    ['a list of records from before a 403 is shown', { ...NOBODY, lists: 1, refused: 1 }, { lists: false }, 'c', 'arrives: the list of records'],
    ['the need to ask about an entry that nobody sees is forgotten', { looks: 1, breaks: 1, out: true }, { need: 'moment' }, 'b', 'J is not on the screen any more'],
    ['without a line nobody asks about what is waiting', { noLine: true, breaks: 1, entries: 2, script: TWO.slice(0, 2) }, { open: false }, 'b', 'the line breaks'],
    ['add_job has no time limit', { adds: true, start: 0, script: SAVE, quiet: 1 }, { addLimit: false }, 'b', 'lost: add_job about J'],
    ['the right is always asked about with the first entry, also when it has to wait', { noLine: true, breaks: 1, away: 1, entries: 2, script: TWO.slice(0, 2) }, { right: 'the first' }, 'b', 'come back in 10 minutes'],
    ['the right is also asked about with an entry that the shop does not have', { ...MISSING, rights: 0, ticks: 0, breaks: 1 }, { right: 'also what the shop does not have' }, 'b', 'the line breaks'],
    ['the same, and a null confirms the right', MISSING, { right: 'also what the shop does not have', nulls: true }, 'c', 'other rights'],
    ['values stay when nobody confirms the right', { script: SAVE, ticks: 7, rights: 1, start: 2 }, { hides: false }, 'c', 'other rights'],
    ['a silent line is never given up', { ticks: 6, silent: 1, start: 2 }, { silence: false }, 'w', '5 seconds go by'],
  ])('goes wrong when %s', (_, size, rules, broken, step) => {
    expect(everyWay({ ...small, ...size }, { ...NOW, ...rules }, broken).reds[broken]?.steps.join('\n') ?? 'nothing found').toContain(step);
  }, 60_000);

  // Ten minutes, second by second. Every answer takes the same time.
  it('a quiet open line asks the database nothing, so it can sleep', () => {
    for (const slow of [0, 1, 4, 5]) expect(steady(slow, true, NOW)).toEqual({ hidden: 0, questions: 0 });
  });
  it('without a line the values stay while an answer takes up to 15 seconds, and a slower shop hides them in between', () => {
    for (const slow of [0, 1, 5, 6, 10, 15]) expect(steady(slow, false, NOW).hidden).toBe(0);
    expect(steady(16, false, NOW).hidden).toBeGreaterThan(0);
    // With a question only after 25 seconds 6 were too slow already.
    expect(steady(6, false, { ...NOW, ask: 25 }).hidden).toBeGreaterThan(0);
  });
});
