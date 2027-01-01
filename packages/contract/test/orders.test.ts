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
  proof: 'read_job', news: true, missed: true, picture: true, undo: 'target or all', restore: true, once: 'each version', notSaved: true, compares: 'late too', rights: true, session: true,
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
  reads: 0, pictures: 0, breaks: 0, lost: 0, slow: 0, hints: 0, unreadable: 0, hurt: 0, twisted: 0, ends: 0, refusals: 0, ages: 0,
};

// By hand: BIG_ORDERS=1 pnpm exec vitest run --maxWorkers=1 test/orders.test.ts
const big: [string, Partial<Size>, bigint][] = !process.env.BIG_ORDERS ? [] : [
  ['two entries, a restore, and a line breaks', { script: TWO, breaks: 1 }, 609_394_612_028_829_587_685n],
  ['two entries, a restore, and a word is lost', { script: TWO, lost: 1 }, 224_049_531_022_820_017_230n],
  ['two entries, a restore, and the rights change', { script: TWO, rights: 2 }, 385_506_114_984_925_728_336_575n],
  ['the undo on the screen comes back, and a line breaks', { script: BACK, also: ['U'], breaks: 1 }, 6_370_475_012_505_637_202_292n],
  ['the undo comes back and goes again, and a word is lost', { script: AGAIN, lost: 1 }, 175_300_784_264_876_813n],
  ['the undo comes back and goes again, and a line breaks', { script: AGAIN, breaks: 1 }, 27_762_083_297_057_898n],
  ['a shared draft, a line breaks, a word is lost, and the rights change', { shared: true, breaks: 1, lost: 1, rights: 2 }, 548_475_237_971_119_721n],
  ['two receipts, the rights change twice, and one more question', { twisted: 1, rights: 3, reads: 1 }, 22_951_018_404_152_289n],
  ['two entries, a restore heard from an answer, and one more picture', { script: TWO, hints: 1, pictures: 1 }, 12_842_820_585_920_726_924n],
  ['the session ends, an answer after its time, 30 seconds, and a line breaks', { ends: 1, slow: 1, ages: 1, breaks: 1 }, 4_181_204_429_175_028n],
  ['an answer after its time, a lost word, and a frame that nobody can read', { slow: 1, lost: 1, unreadable: 1 }, 1_462_317_806_453_938n],
  ['three losses', { lost: 3 }, 96_054_333_441_937n],
];

describe('the rules hold in every order', () => {
  it.each<[string, Partial<Size>, bigint]>([
    ['one save, and its undo', {}, 2_053_823n],
    ['the undo stands on the screen too, and somebody takes it back', { script: BACK, also: ['U'] }, 397_720_051_353_898n],
    ['the undo comes back, and its target is undone again', { script: AGAIN }, 33_902_090_925_701n],
    ['a restore that touches no entry', { script: [...UNDO.slice(0, 2), { R: 'saved' }], reads: 1, lost: 1 }, 17_484_138_003n],
    ['a restore with two entries', { script: TWO }, 38_223_792_003_368n],
    ['the same, with one question at a time for the whole client', { script: TWO, together: 1 }, 22_538_016_094n],
    ['two saved restores on the screen, a line breaks, and a word is lost', { script: RESTORES, also: ['R', 'Q'], breaks: 1, lost: 1 }, 203_975_176_975_185_080n],
    ['every state on the way', { script: [{ J: 'waiting' }, { J: 'typing' }, { J: 'checking' }, { J: 'saved' }, { U: 'saved', J: 'undone' }], reads: 1 }, 19_566_085_546n],
    ['one more question and picture', { reads: 1, pictures: 1 }, 32_531_813_246n],
    ['nobody can read a frame, and a word is lost', { unreadable: 1, lost: 1 }, 683_577_942_374n],
    ['a line breaks, a word is lost, and the rights change', { breaks: 1, lost: 1, rights: 2 }, 12_455_667_574_444_789n],
    ['an answer never comes, or after its time, and one more picture', { slow: 1, lost: 1, pictures: 1 }, 917_658_850_258_488n],
    ['the client hears of the undo from an answer, one more question and picture', { hints: 1, reads: 1, pictures: 1 }, 376_150_778_074n],
    ['a restore with two entries and an undo without a target', { script: [{ K: 'saved' }, ...UNDO], blind: true }, 413_111_564_058n],
    ['an undo without a target, heard from an answer, and a line breaks', { blind: true, hints: 1, breaks: 1 }, 13_345_814_193n],
    ['two receipts under one version, one that nobody can read, and one more picture', { twisted: 1, hurt: 1, pictures: 1 }, 4_582_941_498n],
    ['another phone made the job of the same draft, and one more picture', { shared: true, pictures: 1 }, 5_282_517_100n],
    ['the rights change twice, and one more question', { rights: 3, reads: 1 }, 7_131_508_861_313_562n],
    ['the session ends, somebody signs in again, a line breaks, and the rights change', { ends: 1, breaks: 1, rights: 2 }, 6_842_577_883_853_457n],
    ['the session ends with the entry of somebody else on the screen', { ends: 1, script: TWO }, 163_432_083_575_887_164n],
    ['a 409 not_saved, a line breaks, and a word is lost', { refusals: 1, breaks: 1, lost: 1 }, 30_758_182_979_129n],
    ['30 seconds without a confirmation, a line breaks, and one more question', { ages: 1, breaks: 1, reads: 1 }, 285_873_666_508n],
    ['two lines break, and two words are lost', { breaks: 2, lost: 2 }, 209_578_145_328_520_556n],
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
    ['other rights take nothing away', { rights: 2, reads: 1 }, { rights: false }, 'c', 'other rights'],
    ['the session before still counts after a 401 or a 410', { script: OTHER, ends: 1 }, { session: false }, 'a', 'of the session before'],
    ['the same: what it gave stays on the screen', { script: OTHER, ends: 1 }, { session: false }, 'c', 'a call answers 401 or 410'],
    ['a question has no time limit', { lost: 1 }, { limit: 'none' }, 'b', 'lost: the answer to the question'],
    ['an answer after its time counts', { slow: 1, reads: 1 }, { limit: 'counts' }, 'e', 'after its time'],
    ['a picture that the client asked for has no time limit', { lost: 2 }, { pictureLimit: false }, 'b', 'lost: the question for a picture'],
    ['an answer without a line gives Saved without a time', { breaks: 1 }, { offline: 'a new one is plain' }, 'w', 'the line breaks'],
    ['Saved stays as it is when the line ends', { breaks: 1, reads: 1 }, { offline: 'plain' }, 'w', 'the line breaks'],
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
