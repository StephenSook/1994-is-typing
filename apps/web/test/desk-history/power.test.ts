// @vitest-environment node
import { LiveEvent, type JobInSnapshot } from '@1994/contract';
import { describe, expect, it } from 'vitest';
import type { Now } from '../../src/app/now';
import { entryFor, follow, look, type Story } from '../../src/desk/power';
import { screen } from '../../src/draft-assets/recorded';
import { initial, receive, type Page } from '../../src/phone/store';
import { done, form, id, now, page, receipt, SHOP } from './facts';

const busy = (state: 'waiting' | 'typing' | 'checking', stateVersion: number, n = 3, queuePosition = 0) => ({ id: id(n), kind: 'add', state, stateVersion, ...(state === 'waiting' && { queuePosition }) }) as JobInSnapshot;
const saved = (stateVersion: number): JobInSnapshot => ({ id: id(3), kind: 'add', state: 'saved', stateVersion, receipt: receipt(3, { found: { name: 'TEST' }, rows: [23, 24] }) }) as JobInSnapshot;
const picture = (name: string) => receive({ ...initial(SHOP), needSnapshot: false, fence: 1 }, LiveEvent.parse({ ...screen(name), shopId: SHOP, fence: 1, seq: 1 }), 0).screen!;
const shot = (cut: Now['cut'], job: JobInSnapshot | undefined, more: Partial<Page> = {}) => now([], [], { cut, page: page([done(2, { rows: [22, 23] }), ...(job ? [job] : [])], { screen: picture('main-menu'), headRev: job?.state === 'saved' ? 3 : 2, ...more }) });
const off = { power: 'stopped' as const };
const at = (name: string, phases: [string, 'started' | 'matched'][], state: 'typing' | 'checking' = 'typing') =>
  now([], [], { page: page([busy(state, 2)], { screen: picture(name), boxes: new Map([[id(3), new Map(phases)]]) }) });
const run = (...all: Now[]) => all.reduce<Story | undefined>((story, n) => follow(story, n, form), undefined)!;

describe('what_really_happened_after_a_cut', () => {
  it('typed again: what stood on the screen was thrown away', () => {
    const story = run(shot('asked', busy('typing', 2)), shot('stopped', busy('typing', 2), off), shot('ready', busy('typing', 3)), shot('ready', busy('checking', 4)), shot('ready', saved(5)));
    expect(story).toMatchObject({ at: 'back', end: 'again', book: { rev: 2, rows: 23 }, after: { rev: 3, rows: 24 } });
  });
  it('the next machine took it over while it was being checked: the finished file was used', () => {
    expect(run(shot('asked', busy('checking', 3)), shot('stopped', busy('checking', 3), off), shot('ready', busy('checking', 4), { fence: 2 }), shot('ready', saved(5), { fence: 2 })).end).toBe('kept');
  });
  it('a finished file is claimed only when the next machine was seen to take it over', () => {
    // Saved by the first machine right before it stopped, and heard only after the start.
    expect(run(shot('asked', busy('checking', 3)), shot('stopped', busy('checking', 3), off), shot('ready', saved(4), { fence: 2 })).end).toBe('later');
    expect(run(shot('asked', busy('checking', 3)), shot('stopped', busy('checking', 3), off), shot('ready', saved(5), { fence: 2 })).end).toBe('later');
    // From typing to checking is the usual way, also for the first machine.
    expect(run(shot('asked', busy('typing', 2)), shot('stopped', busy('typing', 2), off), shot('ready', busy('checking', 3), { fence: 2 }), shot('ready', saved(4), { fence: 2 })).end).toBe('later');
  });
  const told = () => run(shot('asked', busy('typing', 2)), shot('stopped', busy('typing', 2), off), shot('ready', busy('typing', 3)), shot('ready', saved(5)));
  it('an entry that was taken back later is no longer said to be in the file', () => {
    const undone = { ...saved(6), state: 'undone' } as JobInSnapshot;
    const story = follow(told(), shot('ready', undone, { headRev: 4 }), form)!;
    expect(story).toMatchObject({ end: 'undone', after: { rev: 4 } });
    // Put back once more: the old sentence is wrong again, and this page has no better one.
    expect(follow(story, shot('ready', saved(7), { headRev: 5 }), form)).toMatchObject({ over: true });
    expect(follow(told(), shot('ready', undefined, { headRev: 9 }), form)).toMatchObject({ over: true });
  });
  it('a story ends with its shop, and only a new cut begins another', () => {
    const other = { ...shot('ready', undefined), shopId: id(77) };
    const over = follow(told(), other, form)!;
    expect(over).toMatchObject({ over: true });
    expect(follow(over, { ...other, page: null }, form)).toMatchObject({ over: true });
    expect(follow(over, { ...shot('asked', busy('typing', 2)), shopId: id(77) }, form)).toMatchObject({ at: 'asked', seen: { job: { id: id(3) } } });
    expect(follow(over, { ...shot('asked', busy('typing', 2)), shopId: id(77) }, form)?.over).toBeUndefined();
    // The request was for the first shop. The second one has nothing to wait for.
    const armed = run(shot('asked', busy('typing', 2)));
    expect(follow(armed, { ...shot('asked', undefined), shopId: id(77) }, form)).toMatchObject({ over: true });
  });
  it('without having seen the time before the cut nothing is told', () => { expect(run(shot('stopped', undefined, off), shot('ready', undefined))).toBeUndefined(); });
  it('in the book before the power stopped', () => {
    expect(run(shot('asked', busy('checking', 3)), shot('stopped', saved(4), off)).end).toBe('already');
  });
  it('a late word about the power does not move the time of the save', () => {
    const dark = [shot('asked', busy('checking', 3)), shot('stopped', busy('checking', 3), off)];
    expect(run(...dark, shot('stopped', busy('checking', 4), { fence: 2 }), shot('stopped', saved(5), { fence: 2 })).end).toBe('kept');
    // Only the end was heard, and another machine said it.
    expect(run(...dark, shot('stopped', saved(5), { fence: 2 })).end).toBe('later');
    expect(run(...dark, shot('stopped', saved(5))).end).toBe('later');
  });
  const event = (rev: number, op: 'upsert' | 'delete', key = '901') => ({ t: 'record' as const, op, rev, formId: 'customer', key, rowVersion: 2, ...(op === 'upsert' && { hash: 'a'.repeat(64), values: {} }) }) as never;
  const heard = (story: Story, ...events: never[]) => {
    const base = receive({ ...shot('ready', saved(5)).page!, seq: 0 }, { ...(event(3, 'upsert') as object), shopId: SHOP, fence: 1, seq: 1 } as never, 0);
    const all = events.reduce<Page>((p, e, i) => receive(p, { ...(e as object), shopId: SHOP, fence: 1, seq: i + 2 } as never, 0), base);
    return follow(story, { ...shot('ready', saved(5)), page: all }, form)!;
  };
  it('a record that went is not said to be in the file', () => {
    expect(heard(told())).toMatchObject({ end: 'again' });
    expect(heard(told()).over).toBeUndefined();
    expect(heard(told(), event(4, 'delete'))).toMatchObject({ over: true });
    // Another record went, and this one is still there.
    expect(heard(told(), event(4, 'delete', '902')).over).toBeUndefined();
  });
  it('after a copy that this page knows nothing of, nothing is said to be in the file', () => {
    expect(follow(told(), shot('ready', saved(5), { headRev: 4 }), form)).toMatchObject({ over: true });
  });
  it('who may not see the screen any more keeps nothing of it', () => {
    const bytes = { file: 'A.DBF', at: 1, hex: '534543524554' };
    const open = { ...at('box-postcode', [['name', 'matched']]), cut: 'asked' as const };
    const seeing = follow(follow(undefined, open, form), { ...open, page: { ...open.page!, bytes } }, form)!;
    expect(seeing.seen.bytes).toBe(bytes);
    const blind = follow(seeing, { ...open, page: { ...open.page!, bytes }, sees: false }, form)!;
    expect(JSON.stringify(blind.seen)).not.toMatch(/SAMPLE|5345/);
    // The right comes back, and the words do not.
    const back = follow(blind, { ...open, cut: 'stopped', page: { ...open.page!, power: 'stopped', screen: undefined } }, form)!;
    expect(back.seen).toMatchObject({ boxes: [], hidden: true });
  });
  it('a gap in which it could have been typed again says neither', () => {
    expect(run(shot('asked', busy('typing', 2)), shot('stopped', busy('typing', 2), off), shot('ready', saved(5))).end).toBe('later');
  });
  it('back in the line alone does not mean thrown away', () => {
    expect(run(shot('asked', busy('checking', 3)), shot('stopped', busy('waiting', 4), off), shot('ready', busy('checking', 5)), shot('ready', saved(6))).end).toBe('later');
  });
  it('no entry was in the machine', () => {
    expect(run(shot('asked', undefined), shot('stopped', undefined, off)).end).toBeUndefined();
    expect(run(shot('asked', undefined), shot('stopped', undefined, off), shot('ready', undefined))).toMatchObject({ end: 'nothing', after: { rev: 2 } });
  });
  it('an entry that ended another way says so', () => {
    const refused = { id: id(3), kind: 'add', state: 'refused', stateVersion: 5, reason: 'no' } as JobInSnapshot;
    expect(run(shot('asked', busy('typing', 2)), shot('stopped', busy('typing', 2), off), shot('ready', refused)).end).toBe('refused');
  });
  it('nothing is said before an answer came', () => {
    const story = run(shot('asked', busy('typing', 2)), shot('stopped', busy('typing', 2), off));
    expect(story).toMatchObject({ at: 'dark', thrown: false });
    expect(story.end).toBeUndefined();
  });
  it('a second cut begins a new story, and none is told without a cut', () => {
    const first = run(shot('asked', undefined), shot('stopped', undefined, off), shot('ready', undefined));
    const second = follow(first, shot('asked', busy('typing', 9)), form);
    expect(second).toMatchObject({ at: 'asked', seen: { job: { id: id(3) } } });
    expect(second?.end).toBeUndefined();
    expect(follow(first, { ...shot('ready', undefined), cut: undefined }, form)).toBeUndefined();
  });
  it('the same picture gives the same story back, so the page can rest', () => {
    const n = shot('asked', busy('typing', 2));
    const story = follow(undefined, n, form)!;
    expect(follow(story, n, form)).toBe(story);
  });
});

describe('last_seen_before_the_power_stopped', () => {
  it('keeps the letters of the box that was being typed, and the whole ones', () => {
    const seen = look({ boxes: [] }, at('box-postcode', [['name', 'matched'], ['postcode', 'matched']]), form);
    expect(seen.boxes.map((b) => [b.key, b.whole])).toEqual([['name', true], ['postcode', true]]);
    expect(seen.boxes[0]!.text).toMatch(/^SAMPLE/);
  });
  it('a box that is whole is not read again from the next screen', () => {
    const one = look({ boxes: [] }, at('box-postcode', [['name', 'matched']]), form);
    expect(look(one, at('main-menu', [['name', 'matched']], 'checking'), form).boxes).toEqual(one.boxes);
    expect(look(one, at('main-menu', [['name', 'matched']]), form).boxes).toEqual(one.boxes);
  });
  it('stays as it was from the moment the power stopped', () => {
    const story = run({ ...at('box-postcode', [['name', 'matched']]), cut: 'asked' }, shot('stopped', busy('typing', 2), { ...off, screen: undefined }));
    expect(story.seen.boxes[0]!.text).toMatch(/^SAMPLE/);
  });
  it('bytes of the entry before are never shown for this one', () => {
    const [old, own] = [{ file: 'A.DBF', at: 1, hex: '41' }, { file: 'A.DBF', at: 2, hex: '42' }];
    const typing = look({ boxes: [] }, shot('asked', busy('typing', 2), { bytes: old }), form);
    expect(typing.bytes).toBeUndefined();
    expect(look(typing, shot('asked', busy('checking', 3), { bytes: own }), form).bytes).toBe(own);
  });
  it('a hidden box is not kept', () => {
    const secret = { ...form, fields: form.fields.map((f) => ({ ...f, hiddenFor: f.key === 'name' ? ['guest' as const] : [] })) };
    expect(look({ boxes: [] }, at('box-postcode', [['name', 'matched'], ['postcode', 'matched']]), secret).boxes.map((b) => b.key)).toEqual(['postcode']);
  });
});

it('a chosen moment is about the entry in the machine, or the next one in the line', () => {
  const line = (...jobs: JobInSnapshot[]) => now(jobs);
  expect(entryFor('typing', line(busy('waiting', 1, 5, 1), busy('waiting', 1, 4, 0)))).toBe(id(4));
  expect(entryFor('after_save_key', line(busy('typing', 2), busy('waiting', 1, 4)))).toBe(id(3));
  // The Save key was pressed already, so that moment is over for this one.
  expect(entryFor('after_save_key', line(busy('checking', 3), busy('waiting', 1, 4)))).toBe(id(4));
  expect(entryFor('before_copy', line(busy('checking', 3), busy('waiting', 1, 4)))).toBe(id(3));
  expect(entryFor('typing', line(done(2)))).toBeUndefined();
  expect(entryFor('now', line(busy('typing', 2)))).toBeUndefined();
});
