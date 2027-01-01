// "Only an answer to `read_job` proves": docs/plan/CONTRACT.md, tried in every order that the sizes below allow.
// (a) Saved or Undone never stands on the screen against a word that arrived, also not with its time, and not when two receipts of one version came.
// (b) When nothing disturbs any more, the client comes to the truth by itself, and no situation comes back without an end.
// (c) No value stands on the screen that newer rights hide, that the session before gave, or whose right nobody confirmed in time.
// (e) Saved and Undone come only from an answer to read_job, and nothing disturbed the entry since that question went out.
// (w) Saved or Undone without a time never stands there when the client may have missed a word, or when there is no line.
// docs/plan/ORDERS.md says what this does not cover.
import { describe, expect, it } from 'vitest';
import { circle, everyOrder, shortest, type Broken, type Rules, type Script, type Size } from './orders.ts';

const NOW: Rules = {
  proof: 'read_job', news: true, missed: true, picture: true, undo: 'target or all', restore: true, once: 'each version', notSaved: true, compares: 'late too', doubt: 'a higher version', unnamed: true, rights: true, session: true,
  questions: 1, limit: 'late', pictureLimit: true, offline: 'with its time', hides: true,
};
const UNDO: Script = [{ J: 'waiting' }, { J: 'saved' }, { U: 'saved', J: 'undone' }];
const BACK: Script = [...UNDO, { R: 'saved', J: 'saved', U: 'undone' }];
const AGAIN: Script = [...BACK, { Q: 'saved', J: 'undone', U: 'saved' }];
const TWO: Script = [{ K: 'saved' }, { J: 'waiting' }, { J: 'saved' }, { R: 'saved', J: 'undone', K: 'undone' }];
const RESTORES: Script = [{ R: 'saved' }, { Q: 'saved' }];
const OTHER: Script = [{ K: 'saved' }, { J: 'waiting' }, { J: 'saved' }];

/** One add_job, and the client asks by itself whenever it needs to know. Each number below is one more thing that can happen, at any moment. */
const small: Size = {
  script: UNDO, rights: 1, shared: false, blind: false, together: 3, also: [], local: false,
  reads: 0, pictures: 0, breaks: 0, lost: 0, slow: 0, hints: 0, unreadable: 0, hurt: 0, twisted: 0, ends: 0, refusals: 0, ages: 0, restarts: 0,
};

// By hand: BIG_ORDERS=1 pnpm exec vitest run --maxWorkers=1 test/orders.test.ts
const big: [string, Partial<Size>, bigint][] = !process.env.BIG_ORDERS ? [] : [
  ['two entries, a restore, and a line breaks', { script: TWO, breaks: 1 }, 42_957_151_172_867_435_527n],
  ['two entries, a restore, and a word is lost', { script: TWO, lost: 1 }, 230_621_294_254_421_224_467n],
  ['two entries, a restore, and the rights change', { script: TWO, rights: 2 }, 29_056_864_720_312_318_646_047n],
  ['the undo on the screen comes back, and a line breaks', { script: BACK, also: ['U'], breaks: 1 }, 436_104_213_618_874_774_375n],
  ['the undo comes back and goes again, and a word is lost', { script: AGAIN, lost: 1 }, 187_195_740_995_642_567n],
  ['the undo comes back and goes again, and a line breaks', { script: AGAIN, breaks: 1 }, 20_053_020_708_627_830n],
  ['a shared draft, a line breaks, a word is lost, and the rights change', { shared: true, breaks: 1, lost: 1, rights: 2 }, 183_468_749_161_550_352n],
  ['two receipts, the rights change twice, and one more question', { twisted: 1, rights: 3, reads: 1 }, 17_249_113_826_273_585n],
  ['two entries, a restore heard from an answer, and one more picture', { script: TWO, hints: 1, pictures: 1 }, 14_384_747_098_632_319_306n],
  ['the session ends, an answer after its time, 30 seconds, and a line breaks', { ends: 1, slow: 1, ages: 1, breaks: 1 }, 3_749_124_123_408_439n],
  ['an answer after its time, a lost word, and a frame that nobody can read', { slow: 1, lost: 1, unreadable: 1 }, 1_526_797_730_634_729n],
  ['three losses', { lost: 3 }, 91_870_327_055_012n],
];

describe('the rules hold in every order', () => {
  it.each<[string, Partial<Size>, bigint]>([
    ['one save, and its undo', {}, 2_336_352n],
    ['the undo stands on the screen too, and somebody takes it back', { script: BACK, also: ['U'] }, 445_077_757_019_583n],
    ['the undo comes back, and its target is undone again', { script: AGAIN }, 37_934_153_172_858n],
    ['a restore that touches no entry', { script: [...UNDO.slice(0, 2), { R: 'saved' }], reads: 1, lost: 1 }, 18_057_026_637n],
    ['a restore with two entries', { script: TWO }, 41_408_752_029_994n],
    ['the same, with one question at a time for the whole client', { script: TWO, together: 1 }, 23_453_302_836n],
    ['two saved restores on the screen, a line breaks, and a word is lost', { script: RESTORES, also: ['R', 'Q'], breaks: 1, lost: 1 }, 7_105_210_563_359_950n],
    ['every state on the way', { script: [{ J: 'waiting' }, { J: 'typing' }, { J: 'checking' }, { J: 'saved' }, { U: 'saved', J: 'undone' }], reads: 1 }, 21_987_256_511n],
    ['one more question and picture', { reads: 1, pictures: 1 }, 36_280_921_617n],
    ['nobody can read a frame, and a word is lost', { unreadable: 1, lost: 1 }, 700_332_167_771n],
    ['a line breaks, a word is lost, and the rights change', { breaks: 1, lost: 1, rights: 2 }, 5_615_565_487_855_003n],
    ['an answer never comes, or after its time, and one more picture', { slow: 1, lost: 1, pictures: 1 }, 1_063_271_060_677_168n],
    ['the client hears of the undo from an answer, one more question and picture', { hints: 1, reads: 1, pictures: 1 }, 413_468_901_182n],
    ['a restore with two entries and an undo without a target', { script: [{ K: 'saved' }, ...UNDO], blind: true }, 443_502_625_626n],
    ['an undo without a target, heard from an answer, and a line breaks', { blind: true, hints: 1, breaks: 1 }, 9_762_971_580n],
    ['two receipts under one version, one that nobody can read, and one more picture', { twisted: 1, hurt: 1, pictures: 1 }, 5_890_429_949n],
    ['another phone made the job of the same draft, and one more picture', { shared: true, pictures: 1 }, 5_538_696_402n],
    ['the rights change twice, and one more question', { rights: 3, reads: 1 }, 3_627_124_800_042_121n],
    ['the session ends, somebody signs in again, a line breaks, and the rights change', { ends: 1, breaks: 1, rights: 2 }, 1_768_041_350_678_577n],
    ['the session ends with the entry of somebody else on the screen', { ends: 1, script: TWO }, 101_441_075_511_754_785n],
    ['a 409 not_saved, a line breaks, and a word is lost', { refusals: 1, breaks: 1, lost: 1 }, 21_088_012_122_854n],
    ['30 seconds without a confirmation, a line breaks, and one more question', { ages: 1, breaks: 1, reads: 1 }, 569_769_586_896n],
    ['two lines break, and two words are lost', { breaks: 2, lost: 2 }, 77_024_780_445_660_378n],
    ['two receipts under one version, and two more questions', { twisted: 1, reads: 2 }, 4_223_728_651n],
    ['the app is closed and opened, and a word is lost', { restarts: 1, lost: 1 }, 434_495_730_961n],
    ['the practice copy: a line breaks, and a restored undo', { local: true, breaks: 1, script: BACK }, 14_550_985n],
    ['the practice copy: a restore that touches no entry', { local: true, lost: 1, script: [...UNDO.slice(0, 2), { R: 'saved' }] }, 56_589n],
    ...big,
  ])('%s', (_, size, orders) => {
    const found = everyOrder({ ...small, ...size }, NOW);
    expect([...found.reds]).toEqual([]);
    expect(found.orders).toBe(orders);
  }, 120_000);
});

// Each of these sizes is a part of one above, or smaller, and there the rules are good.
describe('without one of the rules the program finds the order that goes wrong', () => {
  it.each<[string, Partial<Size>, Partial<Rules>, Broken, string]>([
    ['the answer to add_job proves, and the number is the one of another phone', { shared: true }, { proof: 'every answer' }, 'a', 'arrives: the answer to add_job: saved 2'],
    ['a word of the line proves', {}, { proof: 'line too' }, 'e', 'arrives: the message: the entry is saved'],
    ['a higher version does not disturb', {}, { news: false }, 'e', 'arrives: the message: the entry is waiting'],
    ['a gap and a lost line do not disturb', { lost: 1, breaks: 1 }, { missed: false }, 'a', 'arrives: a beat'],
    ['a picture does not disturb', { pictures: 1 }, { picture: false }, 'w', 'in the place of the last'],
    ['a saved undo says nothing about its target', { hints: 1 }, { undo: 'nothing' }, 'a', 'an answer about the undo itself'],
    ['a saved undo without a target says nothing', { hints: 1, blind: true }, { undo: 'target' }, 'a', 'an answer about the undo itself'],
    ['a saved restore says nothing about the entries', { script: TWO, hints: 1 }, { restore: false }, 'a', 'an answer about the restore itself'],
    ['an undo counts once, also when it comes back', { script: AGAIN, hints: 2 }, { once: 'each job' }, 'a', 'an answer about the undo itself, from moment 5'],
    ['a 409 not_saved changes nothing', { refusals: 1 }, { notSaved: false }, 'a', 'a 409 not_saved'],
    ['a late receipt is not compared', { twisted: 1, pictures: 1 }, { compares: 'on time' }, 'a', 'another receipt'],
    ['no receipt is compared', { twisted: 1, reads: 1 }, { compares: 'no' }, 'a', 'another receipt'],
    ['the next good answer ends the doubt about two receipts', { twisted: 1, reads: 2 }, { doubt: 'a good answer' }, 'a', 'another receipt'],
    ['a picture that leaves out a doubtful entry is no reason to ask', { hurt: 1, breaks: 1 }, { unnamed: false }, 'b', 'without J'],
    ['other rights take nothing away', { rights: 2, reads: 1 }, { rights: false }, 'c', 'other rights'],
    ['the session before still counts after a 401 or a 410', { script: OTHER, ends: 1 }, { session: false }, 'a', 'of the session before'],
    ['the same: what it gave stays on the screen', { script: OTHER, ends: 1 }, { session: false }, 'c', 'a call answers 401 or 410'],
    ['a question has no time limit', { lost: 1 }, { limit: 'none' }, 'b', 'lost: the answer to the question'],
    ['an answer after its time counts', { slow: 1, reads: 1 }, { limit: 'counts' }, 'e', 'after its time'],
    ['a picture that the client asked for has no time limit', { lost: 2 }, { pictureLimit: false }, 'b', 'lost: the question for a picture'],
    ['an answer without a line gives Saved without a time', {}, { offline: 'a new one is plain' }, 'w', 'arrives: the answer to the question about the entry: saved 2'],
    ['Saved stands without a time where no line is', {}, { offline: 'plain' }, 'w', 'arrives: the answer to the question about the entry: saved 2'],
    ['values stay when nobody confirms the right', { breaks: 1, ages: 1 }, { hides: false }, 'c', '30 seconds without a confirmation'],
  ])('%s', (_, size, rules, broken, step) => {
    expect(shortest({ ...small, ...size }, { ...NOW, ...rules }, broken)?.steps.join('\n') ?? 'nothing found').toContain(step);
  }, 60_000);

  it('two saved restores take the proof from each other for ever when every word of them counts', () => {
    const both: Size = { ...small, script: RESTORES, also: ['R', 'Q'] };
    expect(circle(both, { ...NOW, once: 'every word' })?.round.filter((step) => step.startsWith('arrives: the answer')).length).toBeGreaterThan(1);
    expect(circle(both, NOW)).toBeUndefined();
  }, 60_000);
  it('two questions about one entry keep each other late for ever', () => {
    expect(circle(small, { ...NOW, questions: 2 })?.round.length).toBeGreaterThan(1);
    expect(circle(small, NOW)).toBeUndefined();
  }, 60_000);
});
