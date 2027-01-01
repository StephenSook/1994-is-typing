import { act, render, screen as page, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { UndoPreview } from '@1994/contract';
import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { job, receiptFor } from '../../src/draft-assets/recorded';
import { customer } from '../../src/app/programs/sccv';
import { Differences } from '../../src/desk/history/Differences';
import { en } from '../../src/desk/history/words/en';
import { ID, maria, mine, openPage } from '../app/open-page';
import { done, id, now as idle, sent, SHOP } from './facts';
import type { Now } from '../../src/app/now';
import type { DeskState } from '../../src/desk/types';
import { UndoEntry } from '../../src/desk/history/UndoEntry';
import { useSay } from '../../src/desk/history/useSay';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

function UndoOf({ state, target }: { state: DeskState; target: string }) { return <UndoEntry state={state} target={target} say={useSay()} />; }

beforeEach(() => { Object.assign(window, { innerWidth: 1440, innerHeight: 900 }); });

const OTHER = '0b0b0b0b-42b8-4e89-b572-3596e1c9cede';
const ann = { name: 'Sample, Ann', postcode: '50010-000', state: 'PE' };
/** The recorded screen belongs to one entry. Any other one needs a screen of its own words. */
const receiptOf = (jobId: string, rev: number, sent: Record<string, string>) => ({ ...receiptFor(jobId, sent), rev, fields: Object.entries(sent).map(([key, value]) => ({ key, asked: value, shown: value, found: value })) });
const twoSaved = async (line: Parameters<typeof openPage>[0] = {}) => {
  const entries = [mine(ann, { id: OTHER }), mine()];
  const open = await openPage({ entries, ...line });
  await open.hear(job(ID, 'typing'), job(ID, 'checking'));
  await open.hear(job(ID, 'saved', { receipt: receiptFor(ID, entries[1]!.send) }));
  await open.hear(job(OTHER, 'typing'), job(OTHER, 'checking'));
  await open.hear(job(OTHER, 'saved', { headRev: 3, receipt: receiptOf(OTHER, 3, entries[0]!.send) }));
  return open;
};
const user = userEvent.setup();
const openHistory = async () => { await user.click(await page.findByRole('button', { name: 'What changed' })); return page.findByRole('dialog', { name: 'Shop history' }); };
const preview = (more: Partial<UndoPreview> = {}): UndoPreview => ({
  previewId: '1c1c1c1c-42b8-4e89-b572-3596e1c9cede', targetJobId: ID, expectedHead: 3, laterJobs: 1, endsAt: new Date(Date.now() + 60000).toISOString(),
  gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 24, key: '24', before: null, after: { name: 'SAMPLE, MARIA', secret: 'XYZZY' }, beforeBytes: null, afterBytes: null }], ...more,
});

it('the history lists each copy with its time, its kind, its phone and what it is about, and leads back by Escape', async () => {
  await twoSaved();
  const all = await openHistory();
  const rows = within(all).getAllByRole('radio').map((r) => r.closest('label')!);
  expect(rows).toHaveLength(2);
  expect(rows[0]!).toRead(/^Copy 3\d\d:\d\d ?(AM|PM)?New entry: SAMPLE, ANN.*\(you\)/);
  expect(rows[1]!).toRead(/^Copy 2\d\d:\d\d ?(AM|PM)?New entry: SAMPLE, MARIA/);
  await user.keyboard('{Escape}');
  expect(page.queryByRole('dialog')).toBeNull();
  expect(page.getByRole('button', { name: 'What changed' })).toHaveKeyboard();
  expect(page.getByRole('region', { name: 'Shop files' }), 'the window under it stays').toBeSeen();
});

it('any two moments can be picked', async () => {
  await twoSaved();
  const all = await openHistory();
  const heads = () => within(all).getAllByRole('heading', { level: 4 }).map((h) => h.textContent.replace(/[\u2066-\u2069]/g, ''));
  expect(heads()).toEqual(['+New: SAMPLE, ANN']);
  await user.selectOptions(within(all).getByLabelText('Compare with'), 'Copy 1');
  expect(heads()).toEqual(['+New: SAMPLE, MARIA', '+New: SAMPLE, ANN']);
});

it('an undo shows what goes and how much stays, and only the yes sends it', async () => {
  const asked = preview();
  const { line } = await twoSaved({ line: { previewUndo: vi.fn(async () => asked), undo: vi.fn(async () => undefined) } });
  const all = await openHistory();
  await user.click(within(all).getAllByRole('radio')[1]!);
  await user.click(within(all).getByRole('button', { name: 'Undo this entry' }));
  const group = await within(all).findByRole('group', { name: 'Undo this entry?' });
  expect(line.previewUndo).toHaveBeenCalledWith(ID, expect.any(AbortSignal));
  expect(group).toRead('NameSAMPLE, MARIA');
  expect(group).toRead('The rest of the row goes too.');
  expect(group.textContent, 'a column that the form does not know is not shown').not.toContain('XYZZY');
  expect(group).toRead('Later entries that stay: 1');
  expect(within(group).getByRole('button', { name: 'Keep it' })).toHaveKeyboard();
  expect(line.undo).not.toHaveBeenCalled();
  await user.click(within(group).getByRole('button', { name: 'Undo' }));
  expect(line.undo).toHaveBeenCalledExactlyOnceWith(asked);
});

describe('while the shop tries an undo', () => {
  const slow = async () => {
    let answer!: (p: UndoPreview) => void;
    const previewUndo = vi.fn((_id: string, _signal?: AbortSignal) => new Promise<UndoPreview>((done) => { answer = done; }));
    const undo = vi.fn(async () => undefined);
    const now = { ...idle([done(2, { found: { name: 'ANN' } }), done(3, { found: { name: 'BEA' } })], [sent(2), sent(3)]), shopId: SHOP };
    const at = (more: Partial<Now>, target = id(2)) => <WordsContext value={words}><UndoOf key={target} target={target} state={{ now: { ...now, ...more }, form: customer, act: { previewUndo, undo } } as unknown as DeskState} /></WordsContext>;
    const words = await loadWords('en');
    const view = await act(async () => render(<Suspense>{at({})}</Suspense>));
    await user.click(await page.findByRole('button', { name: 'Undo this entry' }));
    return { ...view, previewUndo, undo, show: (more: Partial<Now>, target?: string) => act(async () => view.rerender(<Suspense>{at(more, target)}</Suspense>)), come: () => act(async () => answer(preview({ targetJobId: id(2) }))), signal: () => previewUndo.mock.calls[0]![1]! };
  };
  it('the person can say no at once, and an answer that comes later is thrown away', async () => {
    const { come, signal } = await slow();
    expect(document.body).toRead('Looking what would go');
    expect(signal().aborted).toBe(false);
    await user.click(page.getByRole('button', { name: 'Keep it' }));
    expect(signal().aborted).toBe(true);
    await come();
    expect(page.queryByRole('group')).toBeNull();
    expect(document.body.textContent).not.toContain('Looking what would go');
  });
  it('an answer in time is shown', async () => {
    const { come } = await slow();
    await come();
    expect(page.getByRole('group', { name: 'Undo this entry?' })).toRead('Later entries that stay: 1');
  });
  it.each([['another shop', { shopId: OTHER }, undefined], ['another entry', {}, id(3)]] as const)('%s ends the question', async (_, more, target) => {
    const { come, signal, show } = await slow();
    await show(more, target);
    expect(signal().aborted).toBe(true);
    await come();
    expect(page.queryByRole('group')).toBeNull();
    expect(page.getByRole('button', { name: 'Undo this entry' })).toBeSeen();
  });
  it('closing ends the question', async () => {
    const { signal, unmount } = await slow();
    unmount();
    expect(signal().aborted).toBe(true);
  });
  it('a change is never asked about', async () => {
    const previewUndo = vi.fn();
    const words = await loadWords('en');
    const state = { now: { ...idle([done(2, { kind: 'edit' })], [sent(2, { kind: 'edit' })]), shopId: SHOP }, form: customer, act: { previewUndo, undo: vi.fn() } } as unknown as DeskState;
    await act(async () => render(<Suspense><WordsContext value={words}><UndoOf target={id(2)} state={state} /></WordsContext></Suspense>));
    await user.click(await page.findByRole('button', { name: 'Undo this entry' }));
    expect(previewUndo).not.toHaveBeenCalled();
  });
});

it('a preview for an older book is asked for again and never used', async () => {
  const { line, hear } = await twoSaved({ line: { previewUndo: vi.fn(async () => preview()), undo: vi.fn(async () => undefined) } });
  const all = await openHistory();
  await user.click(within(all).getAllByRole('radio')[1]!);
  await user.click(within(all).getByRole('button', { name: 'Undo this entry' }));
  await within(all).findByRole('group', { name: 'Undo this entry?' });
  const more = '2d2d2d2d-42b8-4e89-b572-3596e1c9cede';
  await hear(job(more, 'saved', { headRev: 4, receipt: receiptOf(more, 4, { name: 'LATER' }) }));
  expect(within(all).queryByRole('group', { name: 'Undo this entry?' })).toBeNull();
  expect(all).toRead("The shop's files changed since then.");
  await user.click(within(all).getByRole('button', { name: 'Look again' }));
  expect(line.previewUndo).toHaveBeenCalledTimes(2);
  expect(line.undo).not.toHaveBeenCalled();
});

it('a copy is put back only after a question that names it', async () => {
  const { line } = await twoSaved();
  const all = await openHistory();
  expect(within(all).queryByRole('button', { name: 'Put it back' }), 'the newest copy is there already').toBeNull();
  await user.click(within(all).getAllByRole('radio')[1]!);
  await user.click(within(all).getByRole('button', { name: 'Put it back' }));
  expect(page.getByRole('alertdialog')).toRead('Copy 2');
  expect(line.restore).not.toHaveBeenCalled();
  await user.click(within(page.getByRole('alertdialog')).getByRole('button', { name: 'Put it back' }));
  expect(line.restore).toHaveBeenCalledExactlyOnceWith(2, 3, SHOP);
});

it.each(['the history', 'the shop files'])('the question of %s about a copy ends when the shop changes, and nothing is put back', async (where) => {
  const { line, hear, store } = await twoSaved();
  const all = where === 'the history' ? await openHistory() : await page.findByRole('region', { name: 'Shop files' });
  const ask = async () => { await user.click(within(all).getAllByRole('radio').at(-1)!); await user.click(within(all).getByRole('button', { name: 'Put it back' })); };
  await ask();
  const more = '2d2d2d2d-42b8-4e89-b572-3596e1c9cede';
  await hear(job(more, 'saved', { headRev: 4, receipt: receiptOf(more, 4, { name: 'LATER' }) }));
  expect(page.queryByRole('alertdialog')).toBeNull();
  expect(all).toRead(where === 'the history' ? "The shop's files changed since then." : 'Someone changed this');
  // The person can ask again, about the shop as it is now.
  await ask();
  expect(page.getByRole('alertdialog')).toBeSeen();
  await act(async () => store.set({ shopId: OTHER }));
  expect(page.queryByRole('alertdialog')).toBeNull();
  expect(line.restore).not.toHaveBeenCalled();
});

it('the history stays open, with its list, while the page waits for a new picture of the shop', async () => {
  const { hear } = await twoSaved();
  const all = await openHistory();
  await user.click(within(all).getAllByRole('radio')[1]!);
  await hear({ t: 'power', state: 'stopped' });
  expect(all.isConnected).toBe(true);
  expect(within(all).getAllByRole('radio').map((r) => (r as HTMLInputElement).checked)).toEqual([false, true]);
});

it('a change of boxes that nobody here may see is not called no difference', async () => {
  const words = await loadWords('en');
  const found = { entries: [{ id: 'row:1', what: 'changed' as const, title: 'ANN', boxes: [], same: 2, hidden: true }], unclear: [], unknown: [] };
  const say = Object.assign((key: keyof typeof en, slots: Record<string, unknown> = {}) => en[key].replace(/\{(\w+)\}/g, (_, k: string) => String(slots[k])), {});
  const { container } = render(<WordsContext value={words}><Differences found={found} older={2} newer={3} form={customer} say={say as never} /></WordsContext>);
  expect(container.textContent).toContain('Changed: ANN');
  expect(container.textContent).toContain('Some boxes are hidden from you.');
  expect(container.textContent).not.toContain('No difference');
  expect(container.querySelector('table'), 'no empty table').toBeNull();
});

it('a moment that is over is chosen again, and never becomes another cut', async () => {
  const { line, hear } = await openPage({ entries: [mine(maria)] });
  await hear(job(ID, 'typing'));
  await user.click(page.getByRole('button', { name: 'Desk' }));
  await user.click(page.getByRole('menuitem', { name: 'Power' }));
  await user.click(await page.findByRole('radio', { name: 'Right after Save' }));
  // Another entry waits. It is not the one that was meant.
  await hear(job(OTHER, 'waiting', { queuePosition: 0 }), job(ID, 'checking'));
  expect(page.getAllByRole('radio').filter((r) => (r as HTMLInputElement).checked)).toEqual([]);
  await user.click(page.getByRole('button', { name: 'Cut it' }));
  expect(line.cut).not.toHaveBeenCalled();
  expect(page.getByRole('alertdialog')).toRead('When?');
  await user.click(page.getByRole('radio', { name: 'Before the copy' }));
  await user.click(page.getByRole('button', { name: 'Cut it' }));
  expect(line.cut).toHaveBeenCalledExactlyOnceWith('before_copy', ID);
});

it('the power question offers a moment only for an entry that is there', async () => {
  const { line, hear } = await openPage({ entries: [mine(maria)] });
  const ask = async () => { await user.click(page.getByRole('button', { name: 'Desk' })); await user.click(page.getByRole('menuitem', { name: 'Power' })); return page.findByRole('radio', { name: 'Now' }); };
  expect(await ask()).toHaveProperty('checked', true);
  expect(page.getByRole('radio', { name: 'Right after Save' })).toHaveProperty('disabled', true);
  await user.keyboard('{Escape}');
  await hear(job(ID, 'typing'));
  await ask();
  await user.click(page.getByRole('radio', { name: 'Right after Save' }));
  await user.click(page.getByRole('button', { name: 'Cut it' }));
  expect(line.cut).toHaveBeenCalledExactlyOnceWith('after_save_key', ID);
});
