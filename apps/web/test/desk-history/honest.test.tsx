// A question is about what the person sees, and a claim needs its proof. Each of these showed something untrue once.
import { act, fireEvent, screen as page, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UndoPreview } from '@1994/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { box, job, receiptFor, screen, snapshot } from '../../src/draft-assets/recorded';
import { NoPreview } from '../../src/app/preview';
import { ID, maria, mine, openPage } from '../app/open-page';

beforeEach(() => { Object.assign(window, { innerWidth: 1440, innerHeight: 900 }); });

const OTHER = '0b0b0b0b-42b8-4e89-b572-3596e1c9cede';
const WISH = '3e3e3e3e-42b8-4e89-b572-3596e1c9cede';
const user = userEvent.setup();
const ann = { name: 'Sample, Ann', postcode: '50010-000', state: 'PE' };
const entries = [mine(ann, { id: OTHER }), mine()];
const receiptOf = (jobId: string, rev: number, sent: Record<string, string>, more = {}) => ({ ...receiptFor(jobId, sent), rev, fields: Object.entries(sent).map(([key, value]) => ({ key, asked: value, shown: value, found: value })), ...more });
const first = () => ({ id: ID, kind: 'add' as const, state: 'saved' as const, stateVersion: 5000, receipt: receiptOf(ID, 2, entries[1]!.send) });
const second = () => ({ id: OTHER, kind: 'add' as const, state: 'saved' as const, stateVersion: 5000, receipt: receiptOf(OTHER, 3, entries[0]!.send) });
type Jobs = Parameters<typeof snapshot>[0];
const book = (headRev: number, jobs: Jobs) => ({ ...snapshot(jobs), headRev, eventNo: headRev });
const twoSaved = async (line: Parameters<typeof openPage>[0] = {}) => { const open = await openPage({ entries, ...line }); await open.hear(book(3, [first(), second()])); return open; };
const openHistory = async () => { await user.click(await page.findByRole('button', { name: 'What changed' })); return page.findByRole('dialog', { name: 'Shop history' }); };
const files = () => page.findByRole('region', { name: 'Shop files' });
const undoSaved = (more = {}) => job(WISH, 'saved', { kind: 'undo', headRev: 4, receipt: receiptOf(WISH, 4, {}, { kind: 'undo', rowsBefore: 24, rowsAfter: 23 }), ...more });
const preview = (more: Partial<UndoPreview> = {}): UndoPreview => ({
  previewId: '1c1c1c1c-42b8-4e89-b572-3596e1c9cede', targetJobId: ID, expectedHead: 3, laterJobs: 1, endsAt: new Date(Date.now() + 60000).toISOString(),
  gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 24, key: '24', before: null, after: { name: 'SAMPLE, MARIA' }, beforeBytes: null, afterBytes: null }], ...more,
});

describe('a copy is only put back over the book that is on the page', () => {
  const wishToPutBack = async (all: HTMLElement) => {
    await user.click(within(all).getAllByRole('radio').at(-1)!);
    const button = within(all).queryByRole('button', { name: 'Put it back' });
    if (button) await user.click(button);
    const question = page.queryByRole('alertdialog');
    if (question) await user.click(within(question).getByRole('button', { name: 'Put it back' }));
  };
  it.each([
    ['the page waits for a new picture', undoSaved()],
    ['a record changed and its entry is not told yet', { t: 'record', op: 'delete', rev: 4, formId: 'customer', key: '901', rowVersion: 2 } as const],
  ])('no question while %s', async (_, event) => {
    const { line, hear } = await twoSaved();
    const all = await openHistory();
    await hear(event);
    await wishToPutBack(all);
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(line.restore).not.toHaveBeenCalled();
  });
  it('the shop files ask no question either', async () => {
    const { line, hear } = await twoSaved();
    await hear({ t: 'record', op: 'delete', rev: 4, formId: 'customer', key: '901', rowVersion: 2 });
    await wishToPutBack(await files());
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(line.restore).not.toHaveBeenCalled();
  });
  it('the question of the shop files names the copy, and ends when that copy is not in the list any more', async () => {
    const { line, hear } = await twoSaved();
    const all = await files();
    await user.click(within(all).getAllByRole('radio').at(-1)!);
    await user.click(within(all).getByRole('button', { name: 'Put it back' }));
    expect(page.getByRole('alertdialog')).toRead('Copy 2');
    await hear(book(3, [second()]));
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(all).toRead('Someone changed this');
    expect(line.restore).not.toHaveBeenCalled();
  });
  it('a yes waits while the page waits, and goes with the book that was asked about', async () => {
    const { line, hear } = await twoSaved();
    const all = await openHistory();
    await user.click(within(all).getAllByRole('radio').at(-1)!);
    await user.click(within(all).getByRole('button', { name: 'Put it back' }));
    const yes = () => within(page.getByRole('alertdialog')).getByRole('button', { name: 'Put it back' });
    await hear({ t: 'power', state: 'stop_asked' });
    await user.click(yes());
    expect(line.restore).not.toHaveBeenCalled();
    await hear(book(3, [first(), second()]));
    await user.click(yes());
    expect(line.restore).toHaveBeenCalledExactlyOnceWith(2, 3, expect.any(String));
  });
});

describe('an undo is only called done with its proof', () => {
  const wished = async () => {
    const open = await twoSaved();
    const all = await openHistory();
    await act(async () => open.store.set({ mine: [mine({}, { id: WISH, kind: 'undo', of: ID, send: {}, taken: true }), ...open.store.get().mine] }));
    return { ...open, all };
  };
  it('not on the word of an event before the new picture of the shop', async () => {
    const { hear, all } = await wished();
    await hear(undoSaved());
    expect(all).not.toRead('Entry undone.');
    await hear(book(4, [{ ...first(), state: 'undone', stateVersion: 5001 }, second(), { id: WISH, kind: 'undo', state: 'saved', stateVersion: 5002, receipt: undoSaved().t === 'job' ? receiptOf(WISH, 4, {}, { kind: 'undo', rowsBefore: 24, rowsAfter: 23 }) : undefined! }]));
    expect(all).toRead('Entry undone.');
  });
  it('and not while the entry still stands in the book', async () => {
    const { hear, all } = await wished();
    await hear(book(4, [first(), second(), { id: WISH, kind: 'undo', state: 'saved', stateVersion: 5002, receipt: receiptOf(WISH, 4, {}, { kind: 'undo', rowsBefore: 24, rowsAfter: 23 }) }]));
    expect(all).not.toRead('Entry undone.');
  });
});

it('who may not see the screen any more sees nothing of it, and hears nothing of it', async () => {
  const { hear, store } = await openPage({ entries: [mine()] });
  await hear(job(ID, 'typing'), box(ID, 'name', 'started'), screen('box-address'), box(ID, 'name', 'matched'));
  await act(async () => store.set({ cut: 'asked', when: 'now' }));
  await hear({ t: 'bytes', file: 'CVBCLIEN.DBF', at: 5754, hex: '53414d504c45' });
  await act(async () => store.set({ cut: 'stopped' }));
  const card = await page.findByRole('region', { name: 'Last seen before the power stopped' });
  expect(card).toRead('SAMPLE, MARIA');
  const spoken = () => [...card.querySelectorAll('[aria-label]')].map((el) => el.getAttribute('aria-label')).join(' ') + card.textContent;
  expect(card.querySelector('figure.bytes')!.getAttribute('aria-label')).toBeTruthy();
  await act(async () => store.set({ sees: false }));
  expect(spoken()).not.toMatch(/SAMPL/);
  expect(card.querySelector('figure')).toBeNull();
  expect(store.get().page).toMatchObject({ screen: undefined, bytes: undefined });
  await act(async () => store.set({ sees: true }));
  expect(spoken()).not.toMatch(/SAMPL/);
  expect(card.querySelector('figure')).toBeNull();
});

describe('the question about the power', () => {
  it('belongs to one shop, and says so when that one is gone', async () => {
    const { line, store } = await openPage({ entries: [mine(maria)] });
    await user.click(page.getByRole('button', { name: 'Desk' }));
    await user.click(page.getByRole('menuitem', { name: 'Power' }));
    await page.findByRole('radio', { name: 'Now' });
    await act(async () => store.set({ shopId: OTHER }));
    expect(page.queryByRole('radio', { name: 'Now' })).toBeNull();
    expect(page.queryByRole('button', { name: 'Cut it' })).toBeNull();
    expect(page.getByRole('alertdialog')).toRead('This copy of the shop has ended.');
    await user.click(within(page.getByRole('alertdialog')).getByRole('button'));
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(line.cut).not.toHaveBeenCalled();
  });
});

describe('the keyboard stays in the history, also in a browser that cannot tell what is hidden', () => {
  const style = () => { const el = document.createElement('style'); el.textContent = ".hist-one:has(.hist-undo:is([role='group'], [data-asking])) > .hist-with, .hist-acts:has(.hist-undo:is([role='group'], [data-asking])) > button { display: none; }"; document.head.append(el); return el; };
  it.each(['asking', 'shown'])('while an undo is %s', async (at) => {
    const css = style();
    expect('checkVisibility' in Element.prototype).toBe(false);
    await twoSaved({ line: { previewUndo: vi.fn(() => (at === 'shown' ? Promise.resolve(preview()) : new Promise<never>(() => undefined))) } });
    const all = await openHistory();
    await user.click(within(all).getAllByRole('radio').at(-1)!);
    await user.click(within(all).getByRole('button', { name: 'Undo this entry' }));
    const last = at === 'shown' ? await within(all).findByRole('button', { name: 'Undo' }) : within(all).getByRole('button', { name: 'Keep it' });
    last.focus();
    // True when the browser would have gone on by itself, and that is out of here.
    const leaves = (shiftKey: boolean) => fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
    expect(leaves(false)).toBe(false);
    expect(within(all).getByRole('button', { name: 'Close' })).toHaveKeyboard();
    expect(leaves(true)).toBe(false);
    expect(last).toHaveKeyboard();
    css.remove();
  });
});

describe('the wait for an undo is the one of the line', () => {
  it('a question that the person left says nothing on the phone when it fails later', async () => {
    let fail!: (why: Error) => void;
    await twoSaved({ line: { previewUndo: vi.fn((_id: string, signal?: AbortSignal) => new Promise<UndoPreview>((_, no) => { expect(signal).toBeInstanceOf(AbortSignal); fail = no; })) } });
    const all = await openHistory();
    await user.click(within(all).getAllByRole('radio').at(-1)!);
    await user.click(within(all).getByRole('button', { name: 'Undo this entry' }));
    await user.click(within(all).getByRole('button', { name: 'Keep it' }));
    const before = document.querySelector('.ph')!.textContent;
    await act(async () => fail(Error('too late')));
    expect(document.querySelector('.ph')!.textContent).toBe(before);
  });
  it('a shop that is too slow is no answer, and nothing was changed', async () => {
    const { line } = await twoSaved({ line: { previewUndo: vi.fn(async () => { throw new NoPreview('undoSlow'); }) } });
    const all = await openHistory();
    await user.click(within(all).getAllByRole('radio').at(-1)!);
    await user.click(within(all).getByRole('button', { name: 'Undo this entry' }));
    expect(all).toRead('No answer. Nothing was changed.');
    expect(line.undo).not.toHaveBeenCalled();
  });
});
