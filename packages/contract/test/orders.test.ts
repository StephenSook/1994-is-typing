// "A late word can take Saved away, but it can never give it": docs/plan/CONTRACT.md, tried in every order that the sizes below allow.
// (a) Saved is on the screen only when the newest word that arrived, by the time of the database, says saved, and no other receipt came for it.
// (b) When nothing disturbs any more, the client comes to the truth by itself, and no situation comes back without an end.
// (c) No value stands on the screen that newer rights hide, or that belongs to another version.
// (d) The client opens one new line for each rise of the rights that it learns, and no more.
// (e) Each change to Saved is given by a word, and that word is not late at that moment.
// docs/plan/ORDERS.md says what this does not cover.
import { describe, expect, it } from 'vitest';
import { circle, everyOrder, shortest, tooManyLines, type Broken, type Rules, type Size } from './orders.ts';

const NOW: Rules = {
  late: 'words', unreadableCounts: true, missedCounts: true, undoTells: true, restoreTells: true, olderBook: 'late', keepsBook: true, lateTakes: 'word', emptyCounts: false, lateCompares: true,
  questions: 1, timeLimit: true, afterLimit: 'late', lateRights: true, oldLine: 'late', waits: true, replaces: 'outlived', leftOut: 'steps',
};
/** The text of 8a6935b2. */
const BEFORE: Rules = { ...NOW, missedCounts: false, undoTells: false, restoreTells: false, olderBook: 'counts', emptyCounts: true, lateCompares: false, questions: 2, afterLimit: 'counts', waits: false, leftOut: 'no undo' };
const JAN1: Rules = { ...BEFORE, unreadableCounts: false, lateTakes: 'nothing', lateRights: false, oldLine: 'counts' }; // the text of 91b3d798
const DEC31: Rules = { ...JAN1, late: 'pictures' }; // the text of 925c7237: only a picture made an answer late

/** One add_job, and the client asks by itself whenever it needs to know. Each number below is one more thing that can happen, at any moment. */
const small: Size = { knows: 1, rights: 1, back: 'undo', states: ['waiting', 'saved', 'undone'], sends: 1, reads: 0, pictures: 0, breaks: 0, lost: 0, slow: 0, hints: 0, elsewhere: 0, unreadable: 0, hurt: 0, others: 0, twisted: 0 };
const FIVE = ['waiting', 'saved', 'undone', 'saved', 'undone'];

describe('the rules of now hold in every order', () => {
  it.each<[string, Partial<Size>, bigint]>([
    ['two more questions and a picture', { reads: 2, pictures: 1 }, 180_727_115_017n],
    ['a word is lost, and the rights rise', { reads: 1, lost: 1, rights: 2 }, 131_334_871_620_829n],
    ['a line breaks, a word is lost, and the rights rise', { breaks: 1, lost: 1, rights: 2 }, 234_815_624_654_399n],
    ['a line breaks, and the rights jump', { reads: 1, breaks: 1, rights: 3 }, 52_774_509_694_151_489n],
    ['nobody can read a frame, and a word is lost', { unreadable: 1, lost: 1, pictures: 1 }, 28_838_557_050_906n],
    ['nobody can read a receipt, and the rights rise', { reads: 1, pictures: 1, hurt: 1, rights: 2 }, 233_611_819_433_655n],
    ['an answer never comes, or after its time', { reads: 1, pictures: 1, slow: 1, lost: 1 }, 20_999_173_717_149_400n],
    ['a restore with two entries, and a picture in the middle of its messages', { back: 'restore', reads: 1, pictures: 1 }, 189_157_541_505n],
    ['a restore takes the entry back, brings it back and takes it back again, and the client hears of it from an answer', { back: 'restore', states: FIVE, hints: 1 }, 17_938_014_732_072_850n],
    ['a restore, and two adds of somebody else', { back: 'restore', others: 2, pictures: 1 }, 5_101_457_294_261n],
    ['the client hears of the undo from an answer', { reads: 1, pictures: 1, hints: 1 }, 267_866_767_553n],
    ['a restore that does not touch the entry, and after it nothing happens', { elsewhere: 1, states: ['waiting', 'saved'], reads: 1, pictures: 1, lost: 1 }, 10_571_169_324_072n],
    ['an undo that somebody takes back, twice', { states: FIVE, reads: 1 }, 198_665_373_518_826n],
    ['every state on the way', { states: ['waiting', 'typing', 'checking', 'saved', 'undone'], reads: 1, rights: 2 }, 141_748_442_062_899n],
    ['a client that never heard of any rights', { knows: 0, rights: 2, reads: 1, lost: 1 }, 176_020_186_577_238n],
    ['a second receipt under one version', { twisted: 1, reads: 1, pictures: 1 }, 53_968_285_538n],
  ])('%s', (_, size, orders) => {
    const found = everyOrder({ ...small, ...size }, NOW);
    expect([...found.reds]).toEqual([]);
    expect(found.orders).toBe(orders);
  }, 60_000);
});

it('one new line for each rise of the rights that the client learns, and no circle', () => {
  expect(tooManyLines(NOW, 3)).toEqual({ situations: expect.any(Number) as number });
  // Read by the letter: a fresh line has no picture yet, so it is older, so the client opens the next one.
  expect(tooManyLines({ ...NOW, replaces: 'without a picture' }, 3)).toEqual({ steps: ['client: opens a new line'] });
});

describe('the program finds by itself what was wrong in the older texts', () => {
  it.each<[string, Partial<Size>, Rules, Broken, string]>([
    ['8a6935b2: an undo names its target, and the target still says Saved', {}, BEFORE, 'a', 'arrives: the message of the undo with its target'],
    ['8a6935b2: a restore names a neighbour first, and the picture leaves the entry out', { back: 'restore', pictures: 1 }, { ...BEFORE, restoreTells: true }, 'a', 'arrives: the message of a neighbour'],
    ['8a6935b2: a word after a gap gives Saved', { lost: 1 }, BEFORE, 'e', 'lost: the message waiting 1'],
    ['8a6935b2: a gap, and an answer from before it gives Saved', { lost: 1, reads: 1 }, { ...BEFORE, waits: true }, 'e', 'arrives: a beat'],
    ['8a6935b2: a late answer brings a second receipt', { twisted: 1, reads: 1, pictures: 1 }, { ...BEFORE, undoTells: true, olderBook: 'late' }, 'a', 'with another receipt'],
    ['Jan 1: the first answer hides a newer undo', { reads: 1 }, { ...JAN1, undoTells: true }, 'a', '(late): undone 3'],
    ['Dec 31: only a picture made an answer late', { reads: 1 }, { ...DEC31, undoTells: true }, 'e', 'arrives: the answer to read 1: saved 2'],
  ])('%s', (_, size, rules, broken, step) => {
    expect(shortest({ ...small, ...size }, rules, broken)?.steps.join('\n') ?? 'nothing found').toContain(step);
  }, 60_000);

  it('8a6935b2: two late answers keep each other late for ever', () => {
    expect(circle(small, BEFORE)?.round.filter((step) => step.startsWith('arrives: the answer to read 1 (late)')).length).toBeGreaterThan(0);
    // One of the two sentences is enough against this circle. The text has both.
    expect(circle(small, { ...BEFORE, emptyCounts: false })).toBeUndefined();
    expect(circle(small, { ...BEFORE, questions: 1 })).toBeUndefined();
  }, 60_000);
});

// Each of these sizes is a part of one above, where the rules of now are good.
describe('without one of the rules the program finds the order that goes wrong', () => {
  it.each<[string, Partial<Size>, Partial<Rules>, Broken, string]>([
    ['only a picture makes an answer late', { reads: 1, pictures: 1 }, { late: 'pictures' }, 'e', 'arrives: the answer to read 1: saved 2'],
    ['a frame that nobody could read counts for no entry', { unreadable: 1, reads: 1 }, { unreadableCounts: false }, 'a', 'nobody can read it: the message undone 3'],
    ['a gap counts for no entry', { lost: 1, reads: 1 }, { missedCounts: false }, 'e', 'arrives: a beat'],
    ['a line that broke counts for no entry', { breaks: 1, reads: 1 }, { missedCounts: false }, 'e', 'the line breaks'],
    ['a word after a gap gives Saved', { lost: 1 }, { waits: false }, 'e', 'lost: the message waiting 1'],
    ['an undo says nothing about its target', {}, { undoTells: false }, 'a', 'the message of the undo'],
    ['a restore says nothing about the entries', { back: 'restore' }, { restoreTells: false }, 'a', 'the message of the restore'],
    ['a message from before the undo counts', { hints: 1 }, { olderBook: 'counts' }, 'a', 'an answer about the undo itself'],
    ['newer rights let the client forget the book of the undo', { hints: 1, breaks: 1, rights: 2 }, { keepsBook: false }, 'a', 'an answer about the undo itself'],
    ['a late answer takes nothing away', { reads: 1 }, { lateTakes: 'nothing' }, 'a', '(late): undone 3'],
    ['a late answer takes Saved away, and its version is forgotten', { reads: 1 }, { lateTakes: 'saved' }, 'a', '(late): undone 3'],
    ['the version of a late answer is kept, and it is no word', { reads: 1 }, { lateTakes: 'version' }, 'e', '(late)'],
    ['a late receipt is thrown away and not compared', { twisted: 1, reads: 1, pictures: 1 }, { lateCompares: false }, 'a', 'with another receipt'],
    ['a question has no time limit', { lost: 1, pictures: 1 }, { timeLimit: false }, 'b', 'lost: the answer to read 1'],
    ['an answer after its time counts', { slow: 1 }, { afterLimit: 'counts' }, 'e', 'after its time: saved 2'],
    ['higher rights in a late answer count for nothing', { rights: 2, reads: 1 }, { lateRights: false }, 'c', 'the rights rise'],
    ['a message of an older line counts like every other', { rights: 2, reads: 1 }, { oldLine: 'counts', waits: false }, 'c', 'the rights rise'],
    ['a message of an older line is ignored', { rights: 2, reads: 1, lost: 1 }, { oldLine: 'ignored' }, 'a', 'the message undone 3'],
    ['a picture of the newest book leaves the entry out, and Saved stays', { back: 'restore', pictures: 1 }, { leftOut: 'same book' }, 'a', 'a picture without the entry'],
    ['the same, when no undo and no restore was heard', { back: 'restore', pictures: 1 }, { leftOut: 'no undo' }, 'a', 'the message of a neighbour'],
    ['a picture under newer rights leaves the entry out, and Saved stays', { rights: 2, breaks: 1 }, { leftOut: 'steps, any rights' }, 'c', 'the rights rise'],
  ])('%s', (_, size, rules, broken, step) => {
    expect(shortest({ ...small, ...size }, { ...NOW, ...rules }, broken)?.steps.join('\n') ?? 'nothing found').toContain(step);
  }, 60_000);
});
