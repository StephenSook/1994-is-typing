// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compare, momentsOf } from '../../src/desk/history/moments';
import { boxesFor, may } from '../../src/desk/history/rights';
import { done, form, id, now, sent } from './facts';

const ana = { name: 'SAMPLE, ANA', postcode: '50010000', state: 'PE' };
const ben = { name: 'SAMPLE, BEN', postcode: '13010000', state: 'SP' };
const cid = { name: 'SAMPLE, CID', postcode: '20010000', state: 'RJ' };
const moved = { ...ana, postcode: '99999000' };
const base = [done(2, { found: ana, key: '901' }), done(3, { found: ben, key: '902' })];
const row = { key: '901', rowVersion: 1, seenHash: 'a'.repeat(64) };
const edit = (rev: number, found: Record<string, string>, more = {}) => done(rev, { kind: 'edit', found, key: '901', ...more });
const between = (jobs: ReturnType<typeof done>[], mine: ReturnType<typeof sent>[], a: number, b: number) => compare(momentsOf(now(jobs, mine), form), a, b, form);
const short = ({ entries }: ReturnType<typeof compare>) => entries.map((e) => [e.what, e.title]);

describe('compare_any_two_moments', () => {
  it('an added entry is new, box by box, whichever moment is picked first', () => {
    const want = [{ id: 'new add 3', what: 'new', title: 'SAMPLE, BEN', boxes: [{ key: 'name', before: '', after: 'SAMPLE, BEN' }, { key: 'postcode', before: '', after: '13010000' }, { key: 'state', before: '', after: 'SP' }], same: 0, hidden: false }];
    expect(between(base, [], 2, 3)).toEqual({ entries: want, unclear: [], unknown: [] });
    expect(between(base, [], 3, 2).entries).toEqual(want);
  });
  it('the copy before the first known entry can be compared too', () => {
    expect(short(between(base, [], 1, 3))).toEqual([['new', 'SAMPLE, ANA'], ['new', 'SAMPLE, BEN']]);
  });
  it('one moment against itself has no difference', () => { expect(between(base, [], 3, 3)).toEqual({ entries: [], unclear: [], unknown: [] }); });
  it('a change shows only the boxes that changed, and counts the others', () => {
    expect(between([...base, edit(4, moved)], [sent(4, { kind: 'edit', row, was: ana })], 3, 4).entries).toEqual([{ id: 'add 2', what: 'changed', title: 'SAMPLE, ANA', boxes: [{ key: 'postcode', before: '50010000', after: '99999000' }], same: 2, hidden: false }]);
  });
  it('two changes of one record are one difference, and none when the second takes the first back', () => {
    const jobs = [...base, edit(4, moved), edit(5, { ...moved, state: 'SP' }), edit(6, ana)];
    expect(between(jobs, [], 3, 5).entries.map((e) => e.boxes)).toEqual([[{ key: 'postcode', before: '50010000', after: '99999000' }, { key: 'state', before: 'PE', after: 'SP' }]]);
    expect(between(jobs, [], 4, 5).entries.map((e) => e.boxes)).toEqual([[{ key: 'state', before: 'PE', after: 'SP' }]]);
    expect(between(jobs, [], 3, 6)).toEqual({ entries: [], unclear: [], unknown: [] });
  });
  it('an entry that was taken back is gone, and not there at all when both moments are around it', () => {
    const jobs = [done(2, { found: ana, state: 'undone', key: '901' }), base[1]!, done(4, { kind: 'undo', key: '901', target: id(2) })];
    expect(short(between(jobs, [], 3, 4))).toEqual([['gone', 'SAMPLE, ANA']]);
    expect(short(between(jobs, [], 1, 4))).toEqual([['new', 'SAMPLE, BEN']]);
  });
  it('a key that is used again is another record', () => {
    const jobs = [done(2, { found: ana, state: 'undone', key: '901' }), done(3, { kind: 'undo', key: '901' }), done(4, { found: ben, key: '901' })];
    expect(short(between(jobs, [], 2, 4))).toEqual([['gone', 'SAMPLE, ANA'], ['new', 'SAMPLE, BEN']]);
  });
  it('a copy that was put back is the same as it was then', () => {
    const jobs = [...base, done(4, { found: cid, key: '903' }), done(5, { kind: 'restore' })];
    const mine = [sent(5, { kind: 'restore', of: '2' })];
    expect(between(jobs, mine, 2, 5)).toEqual({ entries: [], unclear: [], unknown: [] });
    expect(short(between(jobs, mine, 4, 5))).toEqual([['gone', 'SAMPLE, BEN'], ['gone', 'SAMPLE, CID']]);
  });
  it('what cannot be read is said, and then no list is shown as if it were whole', () => {
    const desk = [...base, done(4, { kind: 'desk' }), done(5, { found: cid, key: '903' })];
    expect(between(desk, [], 3, 5)).toMatchObject({ entries: [], unclear: [{ rev: 4, kind: 'desk' }], unknown: [] });
    expect(between(desk, [], 4, 5).entries).toHaveLength(1);
    expect(between([...base, done(6, { found: cid, key: '903' })], [], 3, 6)).toMatchObject({ entries: [], unknown: [[4, 5]] });
    // Its receipt does not name the record.
    expect(between([...base, done(4, { kind: 'undo', key: null })], [], 3, 4)).toMatchObject({ entries: [], unclear: [{ kind: 'undo' }] });
    expect(between([done(5, { found: ana }), done(6, { kind: 'restore' })], [sent(6, { kind: 'restore', of: '2' })], 5, 6)).toMatchObject({ entries: [], unknown: [[3, 4]] });
  });
  it('a hole of fifteen thousand copies is one line, and takes no time', () => {
    expect(between([base[0]!, done(15000, { found: ben })], [], 2, 15000)).toMatchObject({ entries: [], unknown: [[3, 14999]] });
  });
});

describe('what_is_not_known_is_called_so', () => {
  it('a change that somebody else sent does not say what stood there before', () => {
    const [entry] = between([done(3, { found: ben }), edit(4, { postcode: '99999000' })], [], 3, 4).entries;
    expect(entry).toMatchObject({ what: 'unsure', boxes: [] });
  });
  it('after a change at the desk, a change of one box does not bring back the old words', () => {
    const found = between([base[0]!, done(3, { kind: 'desk' }), edit(4, { state: 'SP' })], [], 3, 4);
    expect(JSON.stringify(found)).not.toContain('ANA');
    expect(found.entries).toMatchObject([{ what: 'unsure' }]);
  });
  it('two hidden changes of one record can be the same again, so nobody says that it changed', () => {
    const name = { name: ana.name, state: ana.state };
    const jobs = [done(2, { found: name, key: '901', hidden: true }), edit(3, name, { hidden: true }), edit(4, name, { hidden: true })];
    expect(between(jobs, [], 2, 4).entries).toEqual([{ id: 'add 2', what: 'unsure', title: ana.name, boxes: [], same: 0, hidden: true }]);
  });
});

it('not one letter of a hidden box is in a moment or in a comparison', () => {
  const secret = { fields: form.fields.map((f) => (f.key === 'postcode' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  const jobs = [...base, edit(4, moved)];
  const moments = momentsOf(now(jobs, [sent(4, { kind: 'edit', row, was: ana })]), secret);
  expect(JSON.stringify([moments, compare(moments, 1, 4, secret)])).not.toMatch(/50010000|13010000|99999000|postcode/);
  // The same words are there for somebody who may read them.
  expect(JSON.stringify(momentsOf(now(jobs), form))).toMatch(/50010000/);
  expect(boxesFor(secret).map((f) => f.key)).not.toContain('postcode');
});

it('the_role_table_of_the_contract', () => {
  const table = (['undo', 'restore', 'download', 'cut'] as const).map((deed) => [deed, ...(['owner', 'staff', 'guest'] as const).map((role) => may(role, deed))]);
  expect(table).toEqual([['undo', true, false, true], ['restore', true, false, true], ['download', true, false, false], ['cut', false, false, true]]);
  expect(may('staff', 'undo', true)).toBe(true);
});
