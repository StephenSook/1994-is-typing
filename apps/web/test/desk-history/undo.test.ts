// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { answered, canUndo, still, undoOf } from '../../src/desk/undo';
import { savedBetween } from '../../src/desk/history/heard';
import { done, id, now, page, sent } from './facts';

const at = Date.parse('2026-12-31T12:00:00Z');
const preview = { previewId: id(900), targetJobId: id(2), expectedHead: 4, gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 23, key: '901', before: null, after: { name: 'SAMPLE' }, beforeBytes: null, afterBytes: null }], laterJobs: 2, endsAt: new Date(at + 60000).toISOString() };

describe('an old preview is never used', () => {
  const shop = page([]).shopId;
  /** The page with the same entry, when its newest copy has this number. */
  const book = (headRev: number) => { const all = now([done(2)], [sent(2)]); return { ...all, page: { ...all.page!, headRev } }; };
  const shown = answered(preview, id(2), shop, at);
  it('counts while the book is the same and its time runs', () => {
    expect(shown).toMatchObject({ at: 'shown', timed: true });
    expect(still(shown, book(4), at + 59999)).toBe(shown);
  });
  it('preview_after_a_new_entry_is_asked_again', () => { expect(still(shown, book(5), at)).toEqual({ at: 'over', why: 'moved' }); });
  it('preview_past_its_end_is_asked_again', () => { expect(still(shown, book(4), at + 60000)).toEqual({ at: 'over', why: 'ended' }); });
  it('one that comes for an older book is over before anybody sees it', () => { expect(still(answered(preview, id(2), shop, at), book(5), at)).toEqual({ at: 'over', why: 'moved' }); });
  it('a browser with a wrong clock can still undo, and the shop judges the end', () => {
    const late = answered(preview, id(2), shop, at + 3600000);
    expect(late).toMatchObject({ at: 'shown', timed: false });
    expect(still(late, book(4), at + 7200000)).toBe(late);
    expect(still(late, book(5), at)).toMatchObject({ at: 'over' });
  });
  it('one of another shop, or about an entry that is not in the book any more, is over', () => {
    expect(still(shown, { ...book(4), shopId: id(77) }, at)).toMatchObject({ at: 'over' });
    const undone = now([done(2, { state: 'undone' })], [sent(2)]);
    expect(still(shown, { ...undone, page: { ...undone.page!, headRev: 4 } }, at)).toMatchObject({ at: 'over' });
  });
  it('while the page waits for a new picture it stays, and nobody is told that it moved', () => {
    const all = book(4);
    expect(still(shown, { ...all, page: { ...all.page!, needSnapshot: true } }, at)).toBe(shown);
  });
  it('one about another entry is never shown', () => { expect(answered({ ...preview, targetJobId: id(3) }, id(2), shop, at)).toEqual({ at: 'none' }); });
  it('no answer is no preview', () => { expect(answered(undefined, id(2), shop, at)).toEqual({ at: 'none' }); });
  it('one that names nothing cannot be said yes to', () => { expect(answered({ ...preview, gone: [] }, id(2), shop, at)).toEqual({ at: 'none' }); });
});

it('only an added entry of this browser that is in the book can be taken back', () => {
  const jobs = [done(2), done(3, { state: 'undone' }), done(4, { kind: 'edit' }), done(5)];
  const all = now(jobs, [sent(2), sent(3), sent(4, { kind: 'edit' })]);
  expect([2, 3, 4, 5].map((n) => canUndo(all, id(n)))).toEqual([true, false, false, false]);
  expect(canUndo(all, id(2), 'staff')).toBe(true);
});

it('the newest wish to undo is the one that is followed', () => {
  const all = now([done(2), done(8, { kind: 'undo' })], [sent(8, { kind: 'undo', of: id(2) }), sent(7, { kind: 'undo', of: id(2) }), sent(2)]);
  expect(undoOf(all, id(2))?.id).toBe(id(8));
  expect(undoOf(all, id(5))).toBeUndefined();
});

describe('the time of a copy is heard and never guessed', () => {
  const typing = { id: id(2), kind: 'add' as const, state: 'checking' as const, stateVersion: 3 };
  const [before, after] = [page([typing]), page([done(2)])];
  it('has one when this page saw it become saved', () => { expect(savedBetween(before, { page: after })).toEqual([id(2)]); });
  it('has none after a gap, on a new machine, for a new page or for an entry that was saved already', () => {
    expect(savedBetween({ ...before, needSnapshot: true }, { page: after })).toEqual([]);
    expect(savedBetween({ ...before, fence: 0 }, { page: after })).toEqual([]);
    expect(savedBetween(null, { page: after })).toEqual([]);
    expect(savedBetween(after, { page: { ...after, seq: 9 } })).toEqual([]);
    expect(savedBetween(page([]), { page: after })).toEqual([]);
  });
});
