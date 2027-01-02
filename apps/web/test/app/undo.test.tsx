// Somebody takes an entry back: the wait for the preview, the way out of it, and the keyboard in every step.
import type { ReceiptView, UndoPreview } from '@1994/contract';
import { act, screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Refused } from '../../src/app/preview';
import { receiptFor } from '../../src/draft-assets/recorded';
import { ID, mine, openPage } from './open-page';
import { ofChange, table, waitingJob } from './real-line';
import { ripe } from './ripe';

const user = userEvent.setup();
const later = <T,>() => { let done!: (v: T) => void; let fail!: (e: Error) => void; const promise = new Promise<T>((a, b) => { done = a; fail = b; }); return { promise, done, fail }; };
const preview: UndoPreview = {
  previewId: crypto.randomUUID(), targetJobId: ID, expectedHead: 8, laterJobs: 0, endsAt: '2099-01-01T00:00:00Z',
  gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 23, key: '901', before: { name: 'SAMPLE, MARIA' }, after: null, beforeBytes: null, afterBytes: null }],
};
const saved = (kind: 'add' | 'edit' = 'add') => ({ ...waitingJob({ id: ID, kind }), state: 'saved' as const, stateVersion: 4, queuePosition: undefined, receipt: { ...(kind === 'edit' ? ofChange(receiptFor(ID, mine().send), mine().send) : receiptFor(ID, mine().send)), rev: 8 } as ReceiptView });
const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const button = (name: string) => page.getByRole('button', { name });

const FIRST = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e03';
async function open(kind: 'add' | 'edit' = 'add') {
  const asked: { signal: AbortSignal; wait: ReturnType<typeof later<UndoPreview>> }[] = [];
  const previewUndo = vi.fn((_: string, signal: AbortSignal) => { const wait = later<UndoPreview>(); asked.push({ signal, wait }); return wait.promise; });
  const all = await openPage({ entries: [mine(undefined, { kind, shopId: SHOP, taken: true, ...(kind === 'edit' && { row: { key: '901', rowVersion: 1, seenHash: 'a'.repeat(64) } }) })], line: { previewUndo: previewUndo as never } });
  await user.click(document.querySelector<HTMLElement>('.last button')!);
  await all.hear(table([saved(kind)], 8) as never);
  return { ...all, asked, previewUndo };
}

it('undo is only offered on an entry that was added', async () => {
  const { unmount } = await open('add');
  expect(button('Undo')).toBeTruthy();
  unmount();
  await open('edit');
  expect(document.querySelector<HTMLElement>('.answer')!.dataset.key).toBe('saved');
  expect(page.queryByRole('button', { name: 'Undo' })).toBeNull();
});

it('says that it takes a moment, once, and shows then what would go', async () => {
  const { asked } = await open();
  // The place for the words is there before the words are, because only then does a screen reader hear them.
  const place = document.querySelector('.undo-say')!;
  expect(place.getAttribute('role')).toBe('status');
  const heard: string[] = [];
  const watch = new MutationObserver(() => heard.push(place.textContent));
  watch.observe(place, { childList: true, characterData: true, subtree: true });
  button('Undo').focus();
  await user.keyboard('{Enter}');
  expect(place.textContent).toBe('This takes a moment.');
  expect(document.activeElement).toBe(button('Keep it'));
  await act(async () => { asked[0]!.wait.done(preview); });
  expect(page.getByRole('group', { name: 'Undo this entry?' }).textContent).toContain('SAMPLE, MARIA');
  expect(document.activeElement).toBe(button('Keep it'));
  expect(document.querySelector('.undo-say')).toBe(place);
  expect(heard).toEqual(['This takes a moment.', '']);
  watch.disconnect();
});

it('Keep it ends the wait, and a preview that comes later is thrown away', async () => {
  const { asked, line } = await open();
  await user.click(button('Undo'));
  await user.click(button('Keep it'));
  expect(asked[0]!.signal.aborted).toBe(true);
  expect(document.activeElement).toBe(button('Undo'));
  await act(async () => { asked[0]!.wait.done(preview); });
  expect(page.queryByRole('group', { name: 'Undo this entry?' })).toBeNull();
  // No fault is said for something that the person wanted.
  await user.click(button('Undo'));
  await user.click(button('Keep it'));
  await act(async () => { asked[1]!.wait.fail(new DOMException('no', 'AbortError')); });
  expect(page.queryByRole('alert')).toBeNull();
  expect(line.undo).not.toHaveBeenCalled();
});

it.each([['undoSlow', 'Not ready yet. Nothing was changed.'], ['undoCannot', 'This entry cannot be undone.']] as const)('%s is said in words, and the keyboard goes on', async (says, words) => {
  const { asked } = await open();
  await user.click(button('Undo'));
  await act(async () => { asked[0]!.wait.fail(new Refused(says)); });
  expect(document.querySelector('.ph-foot > .ph-note')!.textContent).toBe(words);
  expect(page.queryByRole('button', { name: 'Keep it' })).toBeNull();
  expect(document.activeElement).toBe(button('Undo'));
});

it('the keyboard is not taken away from somebody who went on in the meantime', async () => {
  const { asked } = await open();
  await user.click(button('Undo'));
  const other = button('Add another');
  other.focus();
  await act(async () => { asked[0]!.wait.done(preview); });
  expect(document.activeElement).toBe(other);
});

it('a machine that starts for the preview does not end the wait for it', async () => {
  const { asked, hear, store } = await open();
  await user.click(button('Undo'));
  await act(async () => { store.set({ phone: { ...store.get().phone, machine: 'starting' } }); });
  expect(document.querySelector<HTMLElement>('.answer')!.dataset.key).toBe('saved');
  expect(asked[0]!.signal.aborted).toBe(false);
  await act(async () => { store.set({ phone: { ...store.get().phone, machine: undefined } }); });
  await act(async () => { asked[0]!.wait.done(preview); });
  expect(page.getByRole('group', { name: 'Undo this entry?' })).toBeTruthy();
  // Another entry on the page ends it.
  await user.click(button('Keep it'));
  await user.click(button('Undo'));
  await user.click(button('Add another'));
  expect(asked[1]!.signal.aborted).toBe(true);
  await hear();
});

it('an undo that worked says Undone, in the list and when it is opened, and never Saved', async () => {
  const { hear } = await openPage({ entries: [mine({}, { kind: 'undo', of: FIRST, goneRow: '23', shopId: SHOP, taken: true })] });
  const receipt = { ...receiptFor(ID, {}), kind: 'undo' as const, fields: [], changedRowKey: undefined, targetJobId: FIRST, goneRowKey: '23', laterJobsSame: true, rowsBefore: 23, rowsAfter: 22, rev: 8 } as ReceiptView;
  await hear(table([{ ...waitingJob({ id: ID, kind: 'undo' }), state: 'saved', stateVersion: 4, queuePosition: undefined, receipt }], 8) as never);
  const row = document.querySelector<HTMLElement>('.last button')!;
  expect(row).toRead(/This entry was undone/);
  await user.click(row);
  const answer = document.querySelector<HTMLElement>('.answer-say')!;
  expect(answer).toRead(/This entry was undone/);
  expect(answer.textContent).not.toMatch(/Saved/);
  // The fact stands there once.
  expect(answer.querySelectorAll('.answer-line')).toHaveLength(0);
});

it('a book that goes on ends the preview at once, and a new one is asked for', async () => {
  const { asked, hear, line } = await open();
  await user.click(button('Undo'));
  await act(async () => { asked[0]!.wait.done(preview); });
  expect(page.getByRole('group', { name: 'Undo this entry?' })).toBeTruthy();
  await hear(table([saved()], 9) as never);
  expect(page.queryByRole('group', { name: 'Undo this entry?' })).toBeNull();
  expect(asked).toHaveLength(2);
  expect(document.activeElement).toBe(button('Keep it'));
  await act(async () => { asked[1]!.wait.done({ ...preview, expectedHead: 9 }); });
  await user.click(await ripe('Undo'));
  expect(line.undo.mock.calls.map(([p]) => (p as UndoPreview).expectedHead)).toEqual([9]);
});

it('an undo that somebody else was faster than offers nothing that it cannot do', async () => {
  const { hear } = await openPage({ entries: [mine({}, { kind: 'undo', of: FIRST, goneRow: '23', shopId: SHOP, taken: true })] });
  await hear(table([{ ...waitingJob({ id: ID, kind: 'undo' }), state: 'conflict', stateVersion: 4, queuePosition: undefined }], 8) as never);
  await user.click(document.querySelector<HTMLElement>('.last button')!);
  expect(document.querySelector<HTMLElement>('.answer')!.dataset.key).toBe('conflict');
  expect(page.queryByRole('button', { name: /Keep mine/i })).toBeNull();
  expect(button('Add another')).toBeTruthy();
});

it('the keyboard stays where it is while an undo is on its way, and goes to the answer after it', async () => {
  const gone = later<undefined>();
  const { asked, line, hear } = await open();
  line.undo.mockImplementation(() => gone.promise);
  await user.click(button('Undo'));
  await act(async () => { asked[0]!.wait.done(preview); });
  (await ripe('Undo')).focus();
  await user.keyboard('{Enter}');
  expect(document.activeElement).toBe(button('Undo'));
  // A second Enter asks for nothing.
  await user.keyboard('{Enter}');
  expect([line.undo.mock.calls.length, asked.length]).toEqual([1, 1]);
  await act(async () => gone.done(undefined));
  expect(document.activeElement).toBe(button('Undo'));
  await hear(table([{ ...saved(), state: 'undone', stateVersion: 5 }], 9) as never);
  expect(document.querySelector<HTMLElement>('.answer')!.dataset.key).toBe('undone');
  expect(document.activeElement).toBe(document.querySelector('.ph-foot'));
});

it('a yes to a preview that is over: the next one is asked for and shown, once for each yes, and nobody waits for it after the phone went away', async () => {
  const { asked, line, unmount } = await open();
  const answers: ReturnType<typeof later<boolean>>[] = [];
  line.undo.mockImplementation(() => { const wait = later<boolean>(); answers.push(wait); return wait.promise; });
  const yes = async () => user.click(await ripe('Undo'));
  await user.click(button('Undo'));
  await act(async () => { asked[0]!.wait.done(preview); });
  await yes();
  await act(async () => { answers[0]!.done(false); });
  expect(asked).toHaveLength(2);
  expect(document.querySelector('.undo-say')!.textContent).toBe('This takes a moment.');
  await act(async () => { asked[1]!.wait.done({ ...preview, previewId: crypto.randomUUID(), gone: [{ ...preview.gone[0]!, before: { name: 'SAMPLE, EVA' } }] }); });
  expect(page.getByRole('group', { name: 'Undo this entry?' }).textContent).toContain('SAMPLE, EVA');
  await yes();
  unmount();
  await act(async () => { answers[1]!.done(false); });
  expect(asked).toHaveLength(2);
});
