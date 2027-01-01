// "A late word can take Saved away, but it can never give it": docs/plan/CONTRACT.md, tried in every order that the sizes below allow.
// (a) Saved is on the screen only when the newest word that arrived, by the time of the database, says saved.
// (b) When nothing disturbs any more, one read is enough and the screen shows the truth.
// (c) No word brings a value back that newer rights hide.
// (d) The client opens one new line for each rise of the rights that it learns, and no more.
// docs/plan/ORDERS.md says what this does not cover.
import { describe, expect, it } from 'vitest';
import { everyOrder, shortest, tooManyLines, type Rules, type Size } from './orders.ts';

const NOW: Rules = { late: 'words', unreadableCounts: true, lateTakes: 'word', lateRights: true, oldLine: 'late', replaces: 'outlived', waits: false };
const JAN1: Rules = { ...NOW, unreadableCounts: false, lateTakes: 'nothing', lateRights: false, oldLine: 'counts' }; // the text of 91b3d798
const DEC31: Rules = { ...JAN1, late: 'pictures' }; // the text of 925c7237: only a picture made an answer late

const small: Size = { knows: 1, states: ['waiting', 'saved', 'undone'], reads: 2, sends: 1, pictures: 0, lines: 0, lost: 1, unreadable: 1, hurt: 0 };
const quiet: Size = { ...small, lost: 0, unreadable: 0 };

describe('the rules of now hold in every order', () => {
  it.each<[string, Size, Partial<Rules>, bigint]>([
    ['a picture comes in between', { ...small, pictures: 1 }, {}, 159_274_730_160n],
    ['a new line opens', { ...small, lines: 1 }, {}, 107_588_948_740n],
    ['an entry that nobody can read', { ...small, hurt: 1 }, {}, 4_751_767_020n],
    ['a restore brings it back, and it is taken back once more', { ...small, states: ['waiting', 'saved', 'undone', 'saved', 'undone'] }, {}, 302_975_244_040n],
    ['every state on the way', { ...small, states: ['waiting', 'typing', 'checking', 'saved', 'undone'] }, {}, 302_975_244_040n],
    ['three reads', { ...small, reads: 3 }, {}, 126_151_534_080n],
    ['a client that never heard of any rights', { ...small, knows: 0 }, {}, 1_772_590_820n],
    ['a client that says nothing good before the new picture', { ...small, pictures: 1 }, { waits: true }, 159_274_730_160n],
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
  ])('%s', (_, size, rules, broken, step) => {
    const red = shortest(size, rules, broken);
    expect(red?.steps.join('\n') ?? 'nothing found').toContain(step);
    expect(shortest(size, NOW, broken)).toBeUndefined();
  }, 60_000);
});
