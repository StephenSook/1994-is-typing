// "A late word can take Saved away, but it can never give it": docs/plan/CONTRACT.md, tried in every order that the sizes below allow.
// (a) Saved is on the screen only when the newest word that arrived, by the time of the database, says saved.
// (b) When nothing disturbs any more, one read is enough and the screen shows the truth.
// (c) No word brings a value back that newer rights hide.
// (d) The client opens one new line for each rise of the rights that it learns, and no more.
// docs/plan/ORDERS.md says what this does not cover.
import { describe, expect, it } from 'vitest';
import { everyOrder, shortest, tooManyLines, type Rules, type Size } from './orders.ts';

const NOW: Rules = { late: 'words', unreadableCounts: true, lateTakes: 'word', lateRights: true, oldLine: 'late', replaces: 'outlived', leftOut: 'same book, no undo', answersTell: false, waits: false };
const JAN1: Rules = { ...NOW, unreadableCounts: false, lateTakes: 'nothing', lateRights: false, oldLine: 'counts' }; // the text of 91b3d798
const DEC31: Rules = { ...JAN1, late: 'pictures' }; // the text of 925c7237: only a picture made an answer late

const small: Size = { knows: 1, states: ['waiting', 'saved', 'undone'], reads: 2, sends: 1, pictures: 0, lines: 0, lost: 1, unreadable: 1, hurt: 0, others: 0 };
const FIVE = ['waiting', 'saved', 'undone', 'saved', 'undone'];
const quiet: Size = { ...small, lost: 0, unreadable: 0 };

describe('the rules of now hold in every order', () => {
  it.each<[string, Size, Partial<Rules>, bigint]>([
    ['a picture comes in between', { ...small, pictures: 1 }, {}, 467_449_110_800n],
    ['the same, and a client that says nothing good before the new picture', { ...small, pictures: 1 }, { waits: true }, 467_449_110_800n],
    ['the same, and a client that learns of a newer book from an answer too', { ...small, pictures: 1 }, { answersTell: true }, 467_449_110_800n],
    ['a new line opens', { ...small, lines: 1 }, {}, 279_697_716_620n],
    ['an entry that nobody can read', { ...small, hurt: 1 }, {}, 15_536_737_580n],
    ['a restore brings it back, and it is taken back once more', { ...small, states: FIVE }, {}, 5_402_650_215_340n],
    ['the same with one read, and a picture comes in between', { ...small, states: FIVE, reads: 1, pictures: 1 }, {}, 561_027_482_120n],
    ['every state on the way', { ...small, states: ['waiting', 'typing', 'checking', 'saved', 'undone'] }, {}, 656_927_377_960n],
    ['three reads', { ...small, reads: 3 }, {}, 446_398_850_560n],
    ['a client that never heard of any rights', { ...small, knows: 0 }, {}, 5_247_757_060n],
    ['one read, and an add of somebody else and a picture', { ...small, reads: 1, pictures: 1, others: 1 }, {}, 48_015_691_576n],
    ['one read, and an add of somebody else and a new line', { ...small, reads: 1, lines: 1, others: 1 }, {}, 28_238_656_708n],
  ])('%s', (_, size, rules, orders) => {
    const found = everyOrder(size, { ...NOW, ...rules });
    expect([...found.reds]).toEqual([]);
    expect(found.orders).toBe(orders);
  }, 60_000);
});

it('one new line for each rise of the rights, and no circle', () => {
  expect(tooManyLines(NOW, 3)).toEqual({ situations: expect.any(Number) as number });
  // Read by the letter: a fresh line has no picture yet, so it is older, so the client opens the next one.
  expect(tooManyLines({ ...NOW, replaces: 'without a picture' }, 3)).toEqual({ steps: ['client: opens a new line'] });
});

// Each of these sizes is a part of one above, where the rules of now are good.
describe('without one of the rules the program finds the order that goes wrong', () => {
  it.each<[string, Size, Rules, 'a' | 'b' | 'c', string]>([
    ['Dec 31: a late null forgets that the entry was taken back', small, { ...NOW, late: 'pictures' }, 'a', 'null'],
    ['Dec 31: an entry waits for ever', { ...small, pictures: 1 }, DEC31, 'b', 'arrives'],
    ['Jan 1: the first answer hides a newer undo', quiet, JAN1, 'a', '(late): undone 3'],
    ['Jan 1: nobody could read the undo, and an answer on its way says saved', small, { ...JAN1, lateTakes: 'word' }, 'a', 'nobody can read it: the message undone 3'],
    ['point 1 alone: a frame that nobody could read counts for no entry', small, { ...NOW, unreadableCounts: false }, 'a', 'nobody can read it: the message undone 3'],
    ['point 2 alone: a late answer takes nothing away', quiet, { ...NOW, lateTakes: 'nothing' }, 'a', '(late): undone 3'],
    ['point 2 by half: it takes Saved away, and its version is forgotten', quiet, { ...NOW, lateTakes: 'saved' }, 'a', '(late): undone 3'],
    ['point 2 by half: its version is kept, and it is no word', { ...small, pictures: 1 }, { ...NOW, lateTakes: 'version' }, 'a', 'null'],
    ['point 3 alone: higher rights in a late answer count for nothing', quiet, { ...NOW, lateRights: false }, 'c', '(late): saved 2'],
    ['an old line: its messages count like every other', quiet, { ...NOW, oldLine: 'counts' }, 'c', 'the rights rise'],
    ['an old line: its messages are ignored', small, { ...NOW, oldLine: 'ignored' }, 'a', 'the message undone 3'],
    ['a picture leaves the entry out: an undo came since the last picture, and Saved stays', { ...small, pictures: 1 }, { ...NOW, leftOut: 'same book' }, 'a', 'the message of the undo'],
    ['a picture leaves the entry out: it has newer rights, and Saved stays', { ...small, lines: 1 }, { ...NOW, leftOut: 'same book, no undo, any rights' }, 'c', 'the rights rise'],
  ])('%s', (_, size, rules, broken, step) => {
    const red = shortest(size, rules, broken);
    expect(red?.steps.join('\n') ?? 'nothing found').toContain(step);
  }, 60_000);
});
