// @vitest-environment node
// One kind of question, and no word of success without its proof.
import { describe, expect, it } from 'vitest';
import type { Now } from '../../src/app/now';
import { canUndo, inFile, nameOf, open, stands, stateOf, type Ask } from '../../src/desk/history/asked';
import { ask, done, form, id, now, page, question, receipt, sent } from './facts';
import { cutSaid, type wishSaid } from '../../src/desk/history/said';

const at = (change: Partial<Now>) => ({ ...now([done(2), done(3)]), ...change });
const waits = (more = {}) => page([done(2), done(3)], { needSnapshot: true, ...more });

describe('a question', () => {
  const was = at({});
  it.each(['restore', 'undo', 'cut'] as const)('to %s stands as long as everything is the same, and no longer', (kind) => {
    const q = open(was, kind, 'x', id(2))!;
    expect(stands(q, at({}))).toBe('yes');
    for (const more of [{ shopId: id(9) }, { gone: 1 }, { phone: { mode: 'practice' as const } }, { page: page([done(2), done(3)], { fence: 2 }) }, { page: page([done(2), done(3), done(4)]) }]) expect(stands(q, at(more)), JSON.stringify(more)).toBe('no');
  });
  it('waits for the next picture, and is over when that one is another', () => {
    const q = open(was, 'undo', '', id(2))!;
    expect(stands(q, at({ page: waits() }))).toBe('waits');
    expect(stands(q, at({ page: null })), 'the page let go of the shop').toBe('no');
    expect(stands(q, at({ page: null, shopId: id(9) }))).toBe('no');
    expect(stands(q, at({ page: waits({ headRev: 4 }) }))).toBe('no');
    expect(open(at({ page: waits() }), 'cut', 'now'), 'none opens while the page waits').toBeUndefined();
  });
  it('about a cut is over when the entry in the computer is another one, or went on', () => {
    const typing = { id: id(4), kind: 'add', state: 'typing', stateVersion: 2 } as const;
    const q = open(at({ page: page([typing]) }), 'cut', 'now')!;
    expect(q).toMatchObject({ jobId: id(4), stateVersion: 2 });
    for (const next of [{ ...typing, state: 'checking' as const, stateVersion: 3 }, { ...typing, id: id(5) }]) expect(stands(q, at({ page: page([next]) }))).toBe('no');
  });
});

describe('a cut while an undo or a copy runs', () => {
  const words = { t: (key: string) => `<${key}>`, say: (key: string) => `<${key}>` } as unknown as Parameters<typeof wishSaid>[3];
  const runs = (kind: 'undo' | 'restore', state: 'waiting' | 'typing' | 'checking' = 'typing') => ({ id: id(4), kind, state, stateVersion: 2, ...(state === 'waiting' && { queuePosition: 0 }) }) as const;
  const card = (q: Parameters<typeof ask>[1], jobs: Parameters<typeof page>[0]) => cutSaid(at({ page: page(jobs), asks: [ask(9, q, 'proven')] }), form, words);
  it.each([['undo', 'buttonUndo', 'undo', 'typing'], ['restore', 'buttonRestore', 'restore', 'checking']] as const)('%s: the card names it, says how far it is, and never that nothing was in the computer', (kind, name, end, first) => {
    const q = open(at({ page: page([done(2), done(3), runs(kind)]) }), 'cut', 'now')!;
    expect(q.jobId).toBe(id(4));
    expect(card(q, [done(2), done(3), runs(kind)])).toMatchObject({ name: `<${name}>`, state: `<${first}>`, again: false });
    expect(card(q, [done(2), done(3), runs(kind, 'waiting')])).toMatchObject({ state: '<waiting>' });
    expect(card(q, [done(2), done(3), done(4, { kind })])).toMatchObject({ state: `<${end}>`, again: false });
  });
  it('is about the entry when there is one too, and about nothing only when nothing is there', () => {
    const waiting = { id: id(5), kind: 'add', state: 'waiting', stateVersion: 1, queuePosition: 1 } as const;
    expect(open(at({ page: page([runs('undo'), waiting]) }), 'cut', 'now')!.jobId).toBe(id(5));
    const none = open(at({}), 'cut', 'now')!;
    expect(none.jobId).toBeUndefined();
    expect(card(none, [done(2), done(3)])).toMatchObject({ state: '<noEntry>' });
    expect(stands(none, at({ page: page([done(2), done(3), runs('undo')]) })), 'an undo begins while the question stands').toBe('no');
  });
});

describe('an undo is done', () => {
  const q = question({ kind: 'undo', jobId: id(2), target: 'k2', file: 'CVBCLIEN.DBF' });
  const state = (more: object, change: Partial<Now> = {}, said: Ask['said'] = 'accepted') => stateOf(ask(4, q, said), at({ page: page([done(2), done(3), { ...done(4, { kind: 'undo' }), receipt: { ...receipt(4, { kind: 'undo', key: 'k2' }), ...more } } as never], { headRev: 4 }), ...change }));
  it('with the receipt that names the entry, the record, and one row less', () => { expect(state({})).toBe('proven'); });
  it.each([[{ targetJobId: id(3) }], [{ goneRowKey: 'k3' }], [{ file: 'OTHER.DBF' }], [{ rev: 3 }]])('and with %j nobody can tell', (more) => { expect(state(more)).toBe('unknown'); });
  it('without an answer that proves it it is still open, and one that does not fit says nothing', () => {
    const jobs = [done(2), done(3), done(4, { kind: 'undo', key: 'k2' })];
    const with4 = (proof: object) => stateOf(ask(4, q), at({ page: page(jobs, proof) }));
    expect(with4({ proofs: new Map() })).toBe('accepted');
    expect(with4({ proofs: new Map([[id(4), 'gone']]) })).toBe('accepted');
    expect(with4({ proofs: new Map([[id(4), 'unfit']]) })).toBe('unknown');
  });
  it('an entry that is missing from a picture proves nothing', () => { expect(stateOf(ask(4, q), at({ page: page([done(3)]) }))).toBe('unknown'); });
  it('while the page waits, an undo that was proven stays so, and nothing else is called done', () => {
    expect(stateOf(ask(4, q), at({ page: page([done(2), done(4, { kind: 'undo', key: 'k2' })], { needSnapshot: true }) }))).toBe('proven');
    expect(stateOf(ask(4, q, 'asked'), at({ page: null }))).toBe('asked');
  });
  it('and every other way has an end too', () => {
    const job = (s: string) => stateOf(ask(4, q), at({ page: page([{ id: id(4), kind: 'undo', state: s, stateVersion: 2 } as never]) }));
    expect(['waiting', 'typing', 'checking', 'refused', 'conflict', 'dropped', 'unsure', 'set_aside'].map(job)).toEqual(['accepted', 'accepted', 'accepted', 'refused', 'refused', 'refused', 'unknown', 'unknown']);
  });
});

describe('a copy is back', () => {
  const q = question({ kind: 'restore', jobId: id(1), target: '1', newer: [id(2), id(3)].join() });
  const state = (...jobs: ReturnType<typeof done>[]) => stateOf(ask(4, q), at({ page: page([...jobs, done(4, { kind: 'restore' })]) }));
  it('only when the picture shows each newer entry as undone', () => {
    expect(state(done(2, { state: 'undone' }), done(3, { state: 'undone' }))).toBe('proven');
    expect(state(done(2, { state: 'undone' }), done(3))).toBe('unknown');
    expect(state(done(3, { state: 'undone' })), 'one of them is not in the picture').toBe('unknown');
  });
});

it('"in the file" is the record at the present head, known by its own key', () => {
  const book = (records: [string, number][]) => at({ page: page([done(2), done(3)], { records: new Map(records) }) });
  expect(inFile(book([['customer k2', 2]]), form, id(2))).toBe(true);
  for (const records of [[], [['customer k2', 3]], [['customer k3', 2]]] as [string, number][][]) expect(inFile(book(records), form, id(2))).toBe(false);
  expect(inFile(at({}), form, id(2), { key: 'k2', rev: 2, head: 3 })).toBe(true);
  expect(inFile(at({}), form, id(2), { key: 'k2', rev: 2, head: 2 }), 'the book went on').toBe(false);
  expect(inFile(at({ page: page([done(2), done(3)], { proofs: new Map(), records: new Map([['customer k2', 2]]) }) }), form, id(2)), 'no answer proves it').toBe(false);
});

it('each saved add can be taken back, whoever sent it, and nothing else', () => {
  const all = at({ page: page([done(2), done(3, { kind: 'edit' }), done(4, { state: 'undone' })]), mine: [] });
  expect([2, 3, 4, 5].map((n) => canUndo(all, id(n)))).toEqual([true, false, false, false]);
  expect([canUndo(all, id(2), 'staff'), canUndo({ ...all, mine: [sent(2)] }, id(2), 'staff')]).toEqual([false, true]);
});

it('a name is only what the store holds, and never a box that is kept from this person', () => {
  const secret = { fields: form.fields.map((f) => ({ ...f, hiddenFor: ['guest' as const] })) };
  const own = { mine: [sent(9, { send: { name: 'ANN' } })] };
  expect([nameOf(at({}), form, id(2)), nameOf(at(own), form, id(9)), nameOf(at(own), secret, id(9)), nameOf(at({}), form, id(9))]).toEqual(['SAMPLE', 'ANN', undefined, undefined]);
});
