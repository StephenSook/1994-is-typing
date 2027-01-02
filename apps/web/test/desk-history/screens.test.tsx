import { act, fireEvent, render, screen as page, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense } from 'react';
import type { UndoPreview } from '@1994/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { box, job, receiptFor, screen, snapshot } from '../../src/draft-assets/recorded';
import { hidden, letGo } from '../../src/app/now';
import { Refused } from '../../src/app/preview';
import CutQuestion from '../../src/desk/history/CutQuestion';
import { customer } from '../../src/app/programs/sccv';
import { PowerQuestion } from '../../src/desk/Question';
import type { Ask, Question } from '../../src/desk/history/asked';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { ID, maria, mine, openPage } from '../app/open-page';
import { boxesOf, form } from './facts';

beforeEach(() => { Object.assign(window, { innerWidth: 1440, innerHeight: 900 }); });

const OTHER = '0b0b0b0b-42b8-4e89-b572-3596e1c9cede';
const WISH = '3e3e3e3e-42b8-4e89-b572-3596e1c9cede';
const user = userEvent.setup();
const entries = [mine({ name: 'Sample, Ann', postcode: '50010-000', state: 'PE' }, { id: OTHER }), mine()];
const receiptOf = (jobId: string, rev: number, sent: Record<string, string>) => ({ ...receiptFor(jobId, {}), rev, changedRowKey: String(900 + rev), fields: boxesOf(String(900 + rev), sent) });
const undoOf = (rev: number, more = {}) => ({ jobId: WISH, place: 'cloud' as const, kind: 'undo' as const, rev, device: 'Phone', ms: 5, rowsBefore: 24, rowsAfter: 23, fields: [], hidden: [], file: form.file, targetJobId: ID, goneRowKey: '902', laterJobsSame: true as const, ...more });
const first = (more = {}) => ({ id: ID, kind: 'add' as const, state: 'saved' as const, stateVersion: 5000, receipt: receiptOf(ID, 2, entries[1]!.send), ...more });
const second = (more = {}) => ({ id: OTHER, kind: 'add' as const, state: 'saved' as const, stateVersion: 5000, receipt: receiptOf(OTHER, 3, entries[0]!.send), ...more });
type Jobs = Parameters<typeof snapshot>[0];
const book = (headRev: number, jobs: Jobs) => ({ ...snapshot(jobs), headRev, eventNo: headRev });
const later = () => job(WISH, 'saved', { headRev: 4, receipt: receiptOf(WISH, 4, { name: 'LATER' }) });
const twoSaved = async (line: Parameters<typeof openPage>[0] = {}) => { const open = await openPage({ entries, ...line }); await open.hear(book(3, [first(), second()])); return open; };
const openHistory = async () => { await user.click(await page.findByRole('button', { name: 'What changed' })); return page.findByRole('dialog', { name: 'Shop history' }); };
const files = () => page.findByRole('region', { name: 'Shop files' });
const oldest = async (all: HTMLElement) => user.click(within(all).getAllByRole('radio').at(-1)!);
const press = async (all: HTMLElement, name: string) => {
  const button = within(all).getByRole('button', { name });
  // Some take an answer only after they stood there long enough to be read.
  if (button.getAttribute('aria-disabled')) await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'), { timeout: 3000 });
  await user.click(button);
};
const preview = (more: Partial<UndoPreview> = {}): UndoPreview => ({
  previewId: '1c1c1c1c-42b8-4e89-b572-3596e1c9cede', targetJobId: ID, expectedHead: 3, laterJobs: 1, endsAt: '2020-01-01T00:00:00Z',
  gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 24, key: '902', before: { code: '902', name: 'SAMPLE, MARIA', secret: 'XYZZY' }, after: null, beforeBytes: null, afterBytes: null }], ...more,
});

describe('the history', () => {
  it('lists each copy with its kind, its phone and what it is about, and leads back by Escape', async () => {
    await twoSaved();
    const all = await openHistory();
    expect(within(all).getAllByRole('radio')).toHaveLength(2);
    expect(all).toRead('Copy 3');
    expect(all).toRead('SAMPLE, ANN');
    expect(all).toRead('SAMPLE, MARIA');
    await user.keyboard('{Escape}');
    expect(page.queryByRole('dialog', { name: 'Shop history' })).toBeNull();
  });
  it('shows the store as it is now: nothing in another shop, or for who may not look', async () => {
    const { hear, store } = await twoSaved();
    const all = await openHistory();
    await act(async () => store.set({ ...hidden(store.get()), refused: true }));
    expect(all.textContent).not.toMatch(/SAMPLE/);
    expect(within(all).queryAllByRole('radio')).toEqual([]);
    await act(async () => store.set({ refused: false, valuesShown: true }));
    expect(all.textContent, 'the right that came back brings nothing old with it').not.toMatch(/SAMPLE/);
    await hear(book(3, [first(), second()]));
    expect(all).toRead('SAMPLE, MARIA');
    await act(async () => store.set({ shopId: OTHER }));
    expect(page.queryByRole('dialog', { name: 'Shop history' })?.textContent ?? '').not.toMatch(/SAMPLE/);
  });
  it('does not show what another tab asked as ours', async () => {
    const { store, hear } = await twoSaved();
    const all = await openHistory();
    await act(async () => store.set({ mine: [mine({}, { id: WISH, kind: 'undo', of: ID, send: {}, taken: true }), ...store.get().mine] }));
    await hear(book(4, [first({ state: 'undone', stateVersion: 5001 }), second(), { id: WISH, kind: 'undo', state: 'saved', stateVersion: 5002, receipt: undoOf(4) }]));
    expect(all.querySelector('.hist-jobs')).toBeNull();
  });
});

describe.each(['the history', 'the shop files'])('a copy in %s', (where) => {
  const open = () => (where === 'the history' ? openHistory() : files());
  const ask = async (all: HTMLElement) => { await oldest(all); await press(all, 'Put it back'); };
  it('is put back after a question that names it, over the book on the page', async () => {
    const { line, hear, store } = await twoSaved();
    const all = await open();
    if (where === 'the history') expect(within(all).queryByRole('button', { name: 'Put it back' }), 'the newest copy is there already').toBeNull();
    await ask(all);
    const yes = () => press(page.getByRole('alertdialog'), 'Put it back');
    expect(page.getByRole('alertdialog')).toRead('Copy 2');
    await act(async () => store.set({ page: { ...store.get().page!, needSnapshot: true } }));
    await user.click(within(page.getByRole('alertdialog')).getByRole('button', { name: 'Put it back' }));
    expect(line.restore, 'the page waits').not.toHaveBeenCalled();
    await hear(book(3, [first(), second()]));
    await yes();
    expect(line.restore).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'restore', target: '2', head: 3, jobId: ID }));
  });
  it.each(['a new copy', 'another shop', 'another machine'])('%s ends the question for good', async (what) => {
    const { line, hear, store } = await twoSaved();
    const all = await open();
    await ask(all);
    if (what === 'a new copy') await hear(later());
    if (what === 'another shop') await act(async () => store.set({ shopId: OTHER }));
    if (what === 'another machine') await act(async () => store.set({ page: { ...store.get().page!, fence: 9 } }));
    expect(page.queryByRole('alertdialog')).toBeNull();
    await hear(book(3, [first(), second()]));
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(line.restore).not.toHaveBeenCalled();
  });
  it('cannot be asked for while a record changed and its entry is not told yet', async () => {
    const { line, hear } = await twoSaved();
    const all = await open();
    await hear({ t: 'record', op: 'delete', rev: 4, formId: 'customer', key: '901', rowVersion: 2 });
    await oldest(all);
    await user.click(within(all).getByRole('button', { name: 'Put it back' }));
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(line.restore).not.toHaveBeenCalled();
  });
});

describe('an undo', () => {
  const start = async (line: object) => { const open = await twoSaved({ line }); const all = await openHistory(); await oldest(all); await press(all, 'Undo this entry'); return { ...open, all }; };
  const slow = () => { let answer!: (p: UndoPreview) => void; let fail!: (e: Error) => void; const previewUndo = vi.fn((_id: string, _signal?: AbortSignal) => new Promise<UndoPreview>((yes, no) => { answer = yes; fail = no; })); return { previewUndo, come: (p = preview()) => act(async () => answer(p)), fail: () => act(async () => fail(Error('too late'))), signal: () => previewUndo.mock.calls[0]![1]! }; };
  it('shows what goes and how much stays, and only the yes sends it, with the record that it is about', async () => {
    const asked = preview();
    const { line, all } = await start({ previewUndo: vi.fn(async () => asked), undo: vi.fn(async () => undefined) });
    const group = await within(all).findByRole('group', { name: 'Undo this entry?' });
    expect(group).toRead('NameSAMPLE, MARIA');
    expect(group).toRead('The rest of the row goes too.');
    expect(group.textContent, 'a column that the form does not know is not shown').not.toContain('XYZZY');
    expect(group).toRead('Later entries that stay: 1');
    const keep = within(group).getByRole('button', { name: 'Keep it' });
    expect(keep).toHaveKeyboard();
    expect(document.getElementById(keep.getAttribute('aria-describedby')!)).toRead('SAMPLE, MARIA');
    expect(line.undo).not.toHaveBeenCalled();
    await press(group, 'Undo');
    expect(line.undo).toHaveBeenCalledExactlyOnceWith(asked, expect.objectContaining({ kind: 'undo', jobId: ID, target: '902', file: 'CVBCLIEN.DBF', head: 3 }));
  });
  it('can be left at once, and an answer or a failure that comes later changes nothing', async () => {
    const { come, signal, previewUndo } = slow();
    const { all } = await start({ previewUndo });
    expect(all).toRead('Looking what would go');
    await press(all, 'Keep it');
    expect(signal().aborted).toBe(true);
    await come();
    expect(within(all).queryByRole('group', { name: 'Undo this entry?' })).toBeNull();
    expect(all).not.toRead('Looking what would go');
  });
  it('that fails after it was left says nothing on the phone', async () => {
    const { fail, previewUndo } = slow();
    const { all } = await start({ previewUndo });
    await press(all, 'Keep it');
    const before = document.querySelector('.ph')!.textContent;
    await fail();
    expect(document.querySelector('.ph')!.textContent).toBe(before);
  });
  it('never takes the keyboard from where the person went', async () => {
    const { come, previewUndo } = slow();
    const { all } = await start({ previewUndo });
    const close = within(all).getByRole('button', { name: 'Close' });
    close.focus();
    await come();
    expect(within(all).getByRole('group', { name: 'Undo this entry?' })).toBeSeen();
    expect(close).toHaveKeyboard();
  });
  it.each(['another entry', 'another shop', 'a new copy', 'closing'])('%s ends it', async (what) => {
    const { come, signal, previewUndo } = slow();
    const { all, store, hear, line } = await start({ previewUndo });
    if (what === 'another entry') await user.click(within(all).getAllByRole('radio')[0]!);
    if (what === 'another shop') await act(async () => store.set({ shopId: OTHER }));
    if (what === 'a new copy') await hear(later());
    if (what === 'closing') await press(all, 'Close');
    expect(signal().aborted).toBe(true);
    await come();
    expect(page.queryByRole('group', { name: 'Undo this entry?' })).toBeNull();
    expect(line.undo).not.toHaveBeenCalled();
    if (what === 'a new copy') expect(all).toRead('Something changed since then.');
  });
  it.each([['of an older book', preview({ expectedHead: 2 })], ['of another entry', preview({ targetJobId: OTHER })], ['that names no record', preview({ gone: [] })]])('an answer %s is none', async (_, wrong) => {
    const { all, line } = await start({ previewUndo: vi.fn(async () => wrong) });
    expect(all).toRead('No answer. Nothing was changed.');
    expect(line.undo).not.toHaveBeenCalled();
  });
  it.each([['undoSlow', 'Not ready yet. Nothing was changed.'], ['undoCannot', 'This entry cannot be undone.']] as const)('the shop says why there is none, %s: that stands here, and not on the phone too', async (why, words) => {
    const { all } = await start({ previewUndo: vi.fn(async () => { throw new Refused(why); }) });
    expect(all).toRead(words);
    expect(all).not.toRead('No answer');
    expect(document.querySelector('.ph')!.textContent).not.toContain(words);
  });
  it('a yes while the page waits for its picture sends nothing, and after the picture it goes', async () => {
    const { line, all, store, hear } = await start({ previewUndo: vi.fn(async () => preview()), undo: vi.fn(async () => undefined) });
    const group = await within(all).findByRole('group', { name: 'Undo this entry?' });
    const undo = within(group).getByRole('button', { name: 'Undo' });
    await waitFor(() => expect(undo.getAttribute('aria-disabled')).toBe('false'), { timeout: 3000 });
    await act(async () => store.set({ page: { ...store.get().page!, needSnapshot: true } }));
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    await user.click(undo);
    expect(line.undo).not.toHaveBeenCalled();
    expect(group).toBeSeen();
    await hear(book(3, [first(), second()]));
    await press(group, 'Undo');
    expect(line.undo).toHaveBeenCalledOnce();
  });
  it.each(['asking', 'shown'])('keeps the keyboard in the history while it is %s', async (at) => {
    const style = document.createElement('style');
    style.textContent = ".hist-one:has(.hist-undo:is([role='group'], [data-asking])) > .hist-with, .hist-acts:has(.hist-undo:is([role='group'], [data-asking])) > button { display: none; }";
    document.head.append(style);
    const { all } = await start({ previewUndo: vi.fn(() => (at === 'shown' ? Promise.resolve(preview()) : new Promise<never>(() => undefined))) });
    const last = at === 'shown' ? await within(all).findByRole('button', { name: 'Undo' }) : within(all).getByRole('button', { name: 'Keep it' });
    last.focus();
    const leaves = (shiftKey: boolean) => fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
    expect(leaves(false)).toBe(false);
    expect(within(all).getByRole('button', { name: 'Close' })).toHaveKeyboard();
    expect(leaves(true)).toBe(false);
    expect(last).toHaveKeyboard();
    style.remove();
  });
});

describe('what was asked', () => {
  const q: Question = { kind: 'undo', shopId: '', mode: 'cloud', gone: 0, fence: 1, head: 3, jobId: ID, target: '902', file: 'CVBCLIEN.DBF' };
  const asks = (said: Ask['said'], more: Partial<Question> = {}): Ask[] => [{ id: WISH, said, q: { ...q, ...more } }];
  it('has a title that says only that, and the state after it', async () => {
    const { store, hear, line } = await twoSaved();
    const all = await openHistory();
    await act(async () => store.set({ asks: asks('asked') }));
    expect(all).toRead('Undo: SAMPLE, MARIA. ');
    expect(all).not.toRead('Entry undone.');
    const jobs = (stateVersion: number, more = {}): NonNullable<Jobs> => [first({ state: 'undone', stateVersion: 5001 }), second(), { id: WISH, kind: 'undo', state: 'saved', stateVersion, receipt: undoOf(4, more) }];
    await hear(book(4, jobs(5002, { goneRowKey: '777' })));
    expect(all, 'the receipt names another record').not.toRead('Entry undone.');
    expect(all).toRead('Could not tell');
    await press(all, 'Look again');
    expect(line.lookAgain).toHaveBeenCalledExactlyOnceWith(WISH);
    await hear(book(4, jobs(5003)));
    expect(all).toRead('Entry undone.');
  });
});

describe('the power', () => {
  const ask = async () => { await user.click(page.getByRole('button', { name: 'Desk' })); await user.click(page.getByRole('menuitem', { name: 'Power' })); return page.findByRole('radio', { name: 'Now' }); };
  const free = () => page.getAllByRole('radio').map((r) => !(r as HTMLInputElement).disabled);
  it('offers a moment only for an entry that is there', async () => {
    const { line, hear } = await openPage({ entries: [mine(maria)] });
    await ask();
    expect(free()).toEqual([true, false, false, false]);
    await press(page.getByRole('alertdialog'), 'Leave it on');
    await hear(job(ID, 'typing'));
    await ask();
    expect(free()).toEqual([true, true, true, true]);
    await user.click(page.getByRole('radio', { name: 'Right after Save' }));
    await press(page.getByRole('alertdialog'), 'Cut it');
    expect(line.cut).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'cut', target: 'after_save_key', jobId: ID }));
  });
  it('knows no moment of an undo that runs, and tells of it after the cut', async () => {
    const { line, hear, store } = await openPage({ entries: [mine(maria)] });
    const undo = { id: WISH, kind: 'undo' as const };
    await hear(job(WISH, 'typing', { ...undo, stateVersion: 2 }));
    await ask();
    expect(free()).toEqual([true, false, false, false]);
    await press(page.getByRole('alertdialog'), 'Cut it');
    const [[q]] = line.cut.mock.calls as [[Question]];
    await act(async () => store.set({ asks: [{ id: OTHER, said: 'proven', q }] }));
    const card = await page.findByRole('region', { name: 'Power' });
    expect(card).toRead('Undo: The old program is typing');
    await hear(snapshot([{ ...undo, state: 'waiting', stateVersion: 3, queuePosition: 0 }]));
    expect(card).toRead('Undo: Waiting');
  });
  it.each(['the entry goes on', 'another shop', 'another machine', 'a new copy'])('%s closes the question', async (what) => {
    const { line, hear, store } = await openPage({ entries: [mine(maria)] });
    await hear(job(ID, 'typing'));
    await ask();
    // The person is on the yes when it goes away.
    page.getByRole('button', { name: 'Cut it' }).focus();
    if (what === 'the entry goes on') await hear(job(ID, 'checking'));
    if (what === 'another shop') await act(async () => store.set({ shopId: OTHER }));
    if (what === 'another machine') await act(async () => store.set({ page: { ...store.get().page!, fence: 9 } }));
    if (what === 'a new copy') await hear({ t: 'record', op: 'upsert', rev: 4, formId: 'customer', key: '901', rowVersion: 2, hash: 'a'.repeat(64), values: {} } as never);
    expect(page.queryByRole('button', { name: 'Cut it' })).toBeNull();
    expect(page.getByRole('alertdialog')).toRead('Something changed since then.');
    // Too late for the cut: the page says how far that entry is, and of another shop nothing.
    if (what === 'another shop') expect(page.getByRole('alertdialog').textContent).not.toMatch(/SAMPLE|typing/);
    else expect(page.getByRole('alertdialog')).toRead(`Something changed since then. SAMPLE, MARIA: ${what === 'the entry goes on' ? 'Checking the file' : 'The old program is typing'}`);
    expect(page.getByRole('button', { name: 'Close' })).toHaveKeyboard();
    expect(free()).toEqual([false, false, false, false]);
    await user.click(within(page.getByRole('alertdialog')).getByRole('button'));
    expect(page.queryByRole('alertdialog')).toBeNull();
    expect(line.cut).not.toHaveBeenCalled();
  });
  it('after it the card shows the one entry of the question, and nothing of it after the page let go of the shop', async () => {
    const { hear, store } = await openPage({ entries: [mine()] });
    await hear(job(ID, 'typing'), box(ID, 'name', 'started'), screen('box-address'));
    const q: Question = { kind: 'cut', shopId: '', mode: 'cloud', gone: 0, fence: 1, head: 1, jobId: ID, target: 'now' };
    await act(async () => store.set({ asks: [{ id: WISH, said: 'proven', q }] }));
    const card = await page.findByRole('region', { name: 'Power' });
    expect(card).toRead('SAMPLE, MARIA');
    await hear(later());
    expect(card.textContent).not.toMatch(/LATER/);
    await act(async () => store.set(letGo(store.get())));
    expect(page.queryByRole('region', { name: 'Power' })).toBeNull();
  });
});

// The question with the moments is a file of its own, and a plain one stands there until it has come. A person can be on its second answer by then.
it.each(['Cut it', 'Leave it on'])('the keyboard stays on "%s" when the question with the moments takes the place of the plain one', async (name) => {
  const { store } = await openPage();
  let come = (_: { default: typeof CutQuestion }): void => undefined;
  const Late = lazy(() => new Promise<{ default: typeof CutQuestion }>((done) => { come = done; }));
  const shared = { waits: false, onNo: vi.fn(), onYes: vi.fn() };
  const words = await loadWords('en');
  render(<WordsContext value={words}><Suspense fallback={<PowerQuestion empty {...shared} />}><Late {...shared} q={{ kind: 'cut', target: 'now' } as Question} now={store.get()} form={customer} /></Suspense></WordsContext>);
  const on = () => document.activeElement?.textContent;
  expect(on()).toBe('Leave it on');
  // Nothing is in the line, so nothing comes back.
  expect(page.getByRole('alertdialog')).toRead('Nothing to type.');
  if (name === 'Cut it') await user.tab();
  expect(on()).toBe(name);
  await act(async () => come({ default: CutQuestion }));
  await waitFor(() => expect(document.querySelector('.cut-when')).not.toBeNull());
  expect(on()).toBe(name);
  expect(document.activeElement!.isConnected).toBe(true);
  expect(page.getByRole('alertdialog')).toRead('Nothing to type.');
});
