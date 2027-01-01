// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { compare, momentsOf } from '../../src/desk/history/moments';
import { boxesFor, isHidden, may } from '../../src/desk/history/rights';
import { initial, receive } from '../../src/phone/store';
import { done, form, id, now, sent, SHOP } from './facts';

const ana = { name: 'SAMPLE, ANA', postcode: '50010000', state: 'PE' };
const ben = { name: 'SAMPLE, BEN', postcode: '13010000', state: 'SP' };
const cid = { name: 'SAMPLE, CID', postcode: '20010000', state: 'RJ' };
const moved = { ...ana, postcode: '99999000' };
const base = [done(2, { found: ana }), done(3, { found: ben })];
const row = { key: '901', rowVersion: 1, seenHash: 'a'.repeat(64) };
const between = (jobs: ReturnType<typeof done>[], mine: ReturnType<typeof sent>[], a: number, b: number) => compare(momentsOf(now(jobs, mine), form), a, b, form);

describe('compare_any_two_moments', () => {
  it('an added entry is new, box by box, whichever moment is picked first', () => {
    const want = [{ id: id(3), what: 'new', title: 'SAMPLE, BEN', boxes: [{ key: 'name', before: undefined, after: 'SAMPLE, BEN' }, { key: 'postcode', before: undefined, after: '13010000' }, { key: 'state', before: undefined, after: 'SP' }], same: 0, hidden: false }];
    expect(between(base, [], 2, 3)).toEqual({ entries: want, unclear: [], unknown: [] });
    expect(between(base, [], 3, 2).entries).toEqual(want);
  });
  it('the copy before the first known entry can be compared too', () => {
    expect(between(base, [], 1, 3).entries.map((e) => [e.what, e.title])).toEqual([['new', 'SAMPLE, ANA'], ['new', 'SAMPLE, BEN']]);
  });
  it('one moment against itself has no difference', () => {
    expect(between(base, [], 3, 3)).toEqual({ entries: [], unclear: [], unknown: [] });
  });
  it('a change shows only the boxes that changed, and counts the others', () => {
    const jobs = [...base, done(4, { kind: 'edit', found: moved })];
    expect(between(jobs, [sent(4, { kind: 'edit', row, was: ana })], 3, 4).entries).toEqual([{ id: 'row:customer 901', what: 'changed', title: 'SAMPLE, ANA', boxes: [{ key: 'postcode', before: '50010000', after: '99999000' }], same: 2, hidden: false }]);
  });
  it('two changes of one record are one difference, from the first to the last', () => {
    const jobs = [...base, done(4, { kind: 'edit', found: moved }), done(5, { kind: 'edit', found: { ...moved, state: 'SP' } })];
    const mine = [sent(4, { kind: 'edit', row, was: ana }), sent(5, { kind: 'edit', row, was: moved })];
    expect(between(jobs, mine, 3, 5).entries.map((e) => e.boxes)).toEqual([[{ key: 'postcode', before: '50010000', after: '99999000' }, { key: 'state', before: 'PE', after: 'SP' }]]);
    expect(between(jobs, mine, 4, 5).entries.map((e) => e.boxes)).toEqual([[{ key: 'state', before: 'PE', after: 'SP' }]]);
  });
  it('a change that somebody else sent does not say what stood there before, and nothing is made up', () => {
    const [entry] = between([...base, done(4, { kind: 'edit', found: moved })], [], 3, 4).entries;
    expect(entry!.boxes).toEqual([{ key: 'name', before: null, after: 'SAMPLE, ANA' }, { key: 'postcode', before: null, after: '99999000' }, { key: 'state', before: null, after: 'PE' }]);
  });
  it('an entry that was taken back is gone, and not there at all when both moments are around it', () => {
    const jobs = [done(2, { found: ana, state: 'undone' }), base[1]!, done(4, { kind: 'undo', rows: [24, 23] })];
    const mine = [sent(4, { kind: 'undo', of: id(2) })];
    expect(between(jobs, mine, 3, 4).entries.map((e) => [e.what, e.title])).toEqual([['gone', 'SAMPLE, ANA']]);
    expect(between(jobs, mine, 1, 4).entries.map((e) => e.title)).toEqual(['SAMPLE, BEN']);
  });
  it('a copy that was put back is the same as it was then', () => {
    const jobs = [...base, done(4, { found: cid }), done(5, { kind: 'restore', rows: [25, 23] })];
    const mine = [sent(5, { kind: 'restore', of: '2' })];
    expect(between(jobs, mine, 2, 5)).toEqual({ entries: [], unclear: [], unknown: [] });
    expect(between(jobs, mine, 4, 5).entries.map((e) => [e.what, e.title])).toEqual([['gone', 'SAMPLE, BEN'], ['gone', 'SAMPLE, CID']]);
  });
  it('what cannot be read is said, and then no list is shown as if it were whole', () => {
    const desk = [...base, done(4, { kind: 'desk' }), done(5, { found: cid })];
    expect(between(desk, [], 3, 5)).toMatchObject({ entries: [], unclear: [{ rev: 4, kind: 'desk' }], unknown: [] });
    expect(between(desk, [], 4, 5).entries).toHaveLength(1);
    expect(between([...base, done(6, { found: cid })], [], 3, 6)).toMatchObject({ entries: [], unknown: [4, 5] });
    // Nobody here asked for this undo, so nobody here knows what went.
    expect(between([...base, done(4, { kind: 'undo' })], [], 3, 4)).toMatchObject({ entries: [], unclear: [{ kind: 'undo' }] });
    // A copy from before the first one that this page heard of was put back.
    expect(between([done(5, { found: ana }), done(6, { kind: 'restore' })], [sent(6, { kind: 'restore', of: '2' })], 5, 6)).toMatchObject({ entries: [], unknown: [3, 4] });
  });
});

describe('one_record_is_one_entry', () => {
  const [ann, bea] = [{ name: 'ANN', state: 'PE' }, { name: 'BEA', state: 'PE' }];
  const jobs = [done(2, { found: ann }), done(3, { kind: 'edit', found: bea })];
  const change = [sent(3, { kind: 'edit', row, was: ann })];
  const named = (rows: [number, string][]) => { const n = now(jobs, change); return momentsOf({ ...n, page: { ...n.page!, rows: new Map(rows) } }, form); };
  it('added and then changed is new, with the words of the newer copy', () => {
    const all = named([[2, 'customer 901']]);
    expect(compare(all, 1, 3, form).entries.map((e) => [e.what, e.title, e.boxes.map((b) => b.after)])).toEqual([['new', 'BEA', ['BEA', 'PE']]]);
    expect(compare(all, 1, 2, form).entries.map((e) => [e.what, e.title])).toEqual([['new', 'ANN']]);
    expect(compare(all, 2, 3, form).entries.map((e) => [e.what, e.title, e.boxes.length])).toEqual([['changed', 'ANN', 1]]);
  });
  it('after a change at the desk, a change of one box does not bring back the old words', () => {
    const n = now([done(2, { found: ann }), done(3, { kind: 'desk' }), done(4, { kind: 'edit', found: { state: 'SP' } })]);
    const all = momentsOf({ ...n, page: { ...n.page!, rows: new Map([[2, 'customer 901'], [3, 'customer 901'], [4, 'customer 901']]) } }, form);
    const found = compare(all, 3, 4, form);
    expect(JSON.stringify(found)).not.toContain('ANN');
    expect(found.entries.flatMap((e) => e.boxes)).toEqual([{ key: 'state', before: null, after: 'SP' }]);
  });
  it('without the name of the added record it cannot be told, and that is said', () => {
    expect(compare(named([]), 1, 3, form)).toMatchObject({ entries: [], unclear: [{ rev: 3, kind: 'edit' }], unknown: [] });
    // With the entry in both copies there is only the change.
    expect(compare(named([]), 2, 3, form).entries).toHaveLength(1);
  });
  it('changed and then gone shows what stood there last', () => {
    const n = now([done(2, { found: ann, state: 'undone' }), jobs[1]!, done(4, { kind: 'undo' })], [...change, sent(4, { kind: 'undo', of: id(2) })]);
    const all = momentsOf({ ...n, page: { ...n.page!, rows: new Map([[2, 'customer 901']]) } }, form);
    expect(compare(all, 3, 4, form).entries.map((e) => [e.what, e.title])).toEqual([['gone', 'BEA']]);
    expect(compare(all, 1, 4, form)).toEqual({ entries: [], unclear: [], unknown: [] });
  });
  it('the live line tells what the shop calls a record', () => {
    const start = { ...initial(SHOP), needSnapshot: false, fence: 1, headRev: 1 };
    const event = { t: 'record', op: 'upsert', rev: 2, formId: 'customer', key: '901', rowVersion: 1, hash: 'a'.repeat(64), values: ann, shopId: SHOP, fence: 1, seq: 1 } as const;
    expect(receive(start, event, 0).rows?.get(2)).toBe('customer 901');
  });
});

describe('hidden_fields_stay_hidden', () => {
  const secret = { fields: form.fields.map((f) => (f.key === 'postcode' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  it('not one letter of a hidden box is in a moment or in a comparison', () => {
    const jobs = [...base, done(4, { kind: 'edit', found: moved })];
    const moments = momentsOf(now(jobs, [sent(4, { kind: 'edit', row, was: ana })]), secret);
    expect(JSON.stringify([moments, compare(moments, 1, 4, secret)])).not.toMatch(/50010000|13010000|99999000|postcode/);
    // The same words are there for somebody who may read them.
    expect(JSON.stringify(momentsOf(now(jobs), form))).toMatch(/50010000/);
  });
  it('a change of only a hidden box is still a change', () => {
    const jobs = [...base, done(4, { kind: 'edit', found: { name: ana.name, state: ana.state }, hidden: true })];
    const found = compare(momentsOf(now(jobs, [sent(4, { kind: 'edit', row, was: ana })]), secret), 3, 4, secret);
    expect(found.entries).toEqual([{ id: 'row:customer 901', what: 'changed', title: 'SAMPLE, ANA', boxes: [], same: 2, hidden: true }]);
  });
  it('a column of the file is hidden with its box', () => {
    const box = secret.fields.find((f) => f.key === 'postcode')!;
    expect([isHidden(secret, 'postcode'), isHidden(secret, box.box.column), isHidden(secret, 'name')]).toEqual([true, true, false]);
    expect(boxesFor(secret).map((f) => f.key)).not.toContain('postcode');
  });
});

it('the_role_table_of_the_contract', () => {
  const table = (['undo', 'restore', 'download', 'cut'] as const).map((deed) => [deed, ...(['owner', 'staff', 'guest'] as const).map((role) => may(role, deed))]);
  expect(table).toEqual([['undo', true, false, true], ['restore', true, false, true], ['download', true, false, false], ['cut', false, false, true]]);
  expect(may('staff', 'undo', true)).toBe(true);
});
