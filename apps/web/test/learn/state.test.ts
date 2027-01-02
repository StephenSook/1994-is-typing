import { describe, expect, it } from 'vitest';
import type { Found, Learning } from '../../src/learn/learner';
import { next, start, type Event, type State } from '../../src/learn/state';
import { howMany } from '../../src/learn/session';

const box = (key: string): Learning => ({ key, at: [1, 1, 3], label: key, oldLabel: key, first: 'ABC' });
const bytes = (text: string) => ({ record: { at: 100, len: 8 }, bytes: [...text].map((c) => c.charCodeAt(0)), columns: { A: { at: 101, len: 3 }, B: { at: 104, len: 3 } } }) as unknown as Found['bytes'];
const go = (events: Event[], from: State = start(2)) => events.reduce(next, from);
const known: Event[] = [
  { t: 'stage', stage: 'boxes' },
  { t: 'boxes', boxes: [box('a'), box('b')] },
  { t: 'record', file: 'X.DBF', row: 1, bytes: bytes(' ABCABCZ'), columns: [], size: 108, noise: [] },
];

describe('what the page knows', () => {
  it('knows no byte before a copy proved it', () => {
    const s = go(known);
    expect(s.file!.cells.filter((c) => c.box || c.own)).toEqual([]);
    expect(s.settled).toBe(false);
  });

  it('gives a box the bytes of the copy that changed it, and only those', () => {
    const s = go([...known, { t: 'found', found: { key: 'a', column: 'A', word: 'xyz', stored: 'XYZ', type: 'C', bytes: bytes(' XYZABCZ') } }]);
    expect(s.file!.cells.map((c) => c.box ?? '-').join('')).toBe('-aaa----');
    expect(String.fromCharCode(...s.file!.cells.map((c) => c.byte))).toBe(' XYZABCZ');
  });

  it('keeps a byte grey that nobody understands', () => {
    const s = go([...known, { t: 'columns', boxes: [{ ...box('a'), column: 'A' }, box('b')], places: bytes('').columns, understood: { bytes: 7, of: 8, unknown: [{ at: 107, len: 1 }] } as never }]);
    expect(s.file!.cells.map((c) => (c.box ? 'b' : c.own ? 'o' : '?')).join('')).toBe('obbbooo?');
  });

  it('counts a failed try as run, never as good', () => {
    const s = go([{ t: 'try', part: 'test', ok: true }, { t: 'try', part: 'test', ok: false }]);
    expect(s.tests.test).toEqual({ good: 1, of: 5 });
  });

  it('remembers that a date was not proven, until the tests run again', () => {
    const s = go([{ t: 'try', part: 'test', ok: true, undated: true }, { t: 'try', part: 'unseen', ok: true, undated: false }]);
    expect(s).toMatchObject({ undated: true, tests: { test: { good: 1 }, unseen: { good: 1 } } });
    expect(next(s, { t: 'stage', stage: 'test' }).undated).toBeUndefined();
    const read = go([{ t: 'try', part: 'test', ok: true, unread: true }, { t: 'try', part: 'unseen', ok: true, unread: false }]);
    expect(read.unread).toBe(true);
    expect(next(read, { t: 'stage', stage: 'test' }).unread).toBeUndefined();
  });

  it('does not say that the records came back when the run gave no map', () => {
    const tries = go([{ t: 'try', part: 'test', ok: true, undated: true }, { t: 'try', part: 'test', ok: false }]);
    expect(next(tries, { t: 'end', verdict: { published: false, why: [] } } as unknown as Event).undated).toBeFalsy();
    expect(next(tries, { t: 'end', verdict: { published: true, why: [] } } as unknown as Event).undated).toBe(true);
  });

  it('stays paused when a stage changes, and says which copy was lost', () => {
    const s = go([{ t: 'stage', stage: 'same' }, { t: 'pause', on: true }, { t: 'stage', stage: 'walk' }, { t: 'lost', lane: 1 }]);
    expect([s.now, s.stage, s.lost, s.lanes[1]!.lost]).toEqual(['paused', 'walk', 2, true]);
    expect(next(s, { t: 'pause', on: false }).now).toBe('running');
  });
});

it('a narrow window runs two copies, a small computer two, a big one with room six', () => {
  expect([howMany(8, 390), howMany(4, 1440), howMany(6, 1440), howMany(12, 834), howMany(12, 1440)]).toEqual([2, 2, 4, 4, 6]);
});
