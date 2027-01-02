// A change belongs to one record in one shop, from the moment that it is opened.
import { act, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { JobInSnapshot, ReceiptView, RecordRow } from '@1994/contract';
import type { Practise } from '../../src/app/useLine';
import { onlyOwn } from '../../src/app/entry';
import { atRest, hidden } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { reread } from '../../src/app/reread';
import { plain } from '../look/see';
import { openPage } from './open-page';

const user = userEvent.setup();
const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const field = (name: string) => page.getByRole('textbox', { name });
const button = (name: string) => page.getByRole('button', { name: (n) => plain(n) === name });
const note = () => plain(document.querySelector('.ph-note')!.textContent ?? '');
const ann = { name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE', postcode: '50010-000', state: 'PE' };
const version = (rowVersion: number, values: Record<string, string> = {}, rev = rowVersion): RecordRow => ({ rev, formId: customer.id, key: '923', rowVersion, hash: String(rowVersion).repeat(64), copy: 'c'.repeat(64), values: { ...ann, ...values } });
/** Somebody else's job in this shop: what it was and which version of the book it made. */
const made = (kind: 'add' | 'edit' | 'restore', rev: number): JobInSnapshot => {
  const id = crypto.randomUUID();
  return { id, kind, state: 'saved', stateVersion: 4, receipt: { jobId: id, place: 'cloud', kind, rev, device: 'phone', ms: 1, fields: [{ key: 'code', shown: '923', found: '923' }], hidden: ['name'], file: 'CVBCLIEN.DBF', rowsBefore: 23, rowsAfter: kind === 'add' ? 24 : 23, ...(kind === 'restore' ? { sameAsRev: rev - 1, hidden: [], fields: [] } : { changedRowKey: '923' }), ...(kind === 'edit' && { restricted: true }) } as ReceiptView };
};

async function opened(practise?: Practise) {
  const book: { row?: RecordRow } = { row: version(1) };
  const find = vi.fn(async () => (book.row ? [book.row] : []));
  const all = await openPage({ now: { shopId: SHOP }, line: { find }, practise });
  await user.click(button('More'));
  await user.click(button('Find a record'));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  await user.clear(field('Address'));
  await user.type(field('Address'), '2 Way');
  const other = async (row: RecordRow | undefined, headRev: number, ...jobs: JobInSnapshot[]) => {
    const asked = find.mock.calls.length;
    book.row = row;
    await all.hear({ t: 'snapshot', headRev, eventNo: headRev, rightsVersion: 1, power: 'on', paused: false, jobs });
    await waitFor(() => expect(find.mock.calls.length).toBeGreaterThan(asked));
    await act(async () => undefined);
  };
  return { ...all, other, book, find };
}

it.each<[string, RecordRow, JobInSnapshot[]]>([
  ['deleted, and made again for somebody else', version(2, { name: 'EXAMPLE, BOB' }, 3), [made('add', 3)]],
  ['deleted, made again and then changed', version(3, { name: 'EXAMPLE, BOB' }, 4), [made('add', 3), made('edit', 4)]],
  ['an older copy of the book was put back', version(2, {}, 2), [made('restore', 2)]],
  ['nobody says what happened', version(2, { name: 'EXAMPLE, BOB' }, 3), []],
])('a number that comes back may be somebody else, so the change goes nowhere before the record is opened again: %s', async (_, row, jobs) => {
  const { other, line } = await opened();
  await other(row, row.rev, ...jobs);
  expect(field('Address'), 'the words of the person stay').toHold('2 Way');
  expect(field('Name'), 'and the record on the form is still the one that was opened').toHold(ann.name);
  expect(note()).toBe('Someone changed thisIt is not what you opened.Load it again');
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  expect(field('Address')).toHold('2 Way');
  await user.click(button('Load it again'));
  await waitFor(() => expect(field('Name')).toHold(row.values.name!));
  // Words for one person never stand on the form of another one.
  expect(field('Address')).toHold(row.values.name === ann.name ? '2 Way' : '1 WAY');
  await user.clear(field('City'));
  await user.type(field('City'), 'Natal');
  await user.click(button('Save'));
  expect(line.send.mock.calls.at(-1)![0]).toMatchObject({ kind: 'edit', shopId: SHOP, row: { key: '923', rowVersion: row.rowVersion, seenHash: row.hash } });
});

it('the proof can come a moment after the record', async () => {
  const { other, hear, line } = await opened();
  await other(version(2, { city: 'OLINDA' }), 2);
  const edit = made('edit', 2);
  await hear({ t: 'job', headRev: 2, ...edit, state: 'saved', receipt: edit.receipt! });
  await user.click(await page.findByRole('button', { name: 'Load it again' }));
  expect(field('City')).toHold('OLINDA');
  await user.click(button('Save'));
  expect(line.send.mock.calls.at(-1)![0]).toMatchObject({ send: { address: '2 WAY' }, row: { rowVersion: 2 } });
});

it('words that were written in the practice copy never become a change in the shop', async () => {
  let gone: (error: Error) => void = () => undefined;
  const { store, line } = await opened(async ({ now, onGone }) => {
    gone = onGone;
    now.set({ practice: 'open', shop: true, shopId: '7d1c5f1e-3a21-4c8e-9b63-1f0a2b3c4d5e', link: 'open' });
    return { close: () => undefined } as never;
  });
  await act(async () => store.set({ link: 'busy' }));
  await user.click(button('Start practice, 1 MB'));
  await waitFor(() => expect(store.get().practice).toBe('open'));
  expect(page.queryByRole('heading', { name: 'Change a record' })).toBeNull();
  await user.clear(field('Address'));
  await user.type(field('Address'), '9 Practice Road');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await act(async () => gone(Error('The book is gone')));
  await act(async () => store.set({ ...atRest(true, [], 0), link: 'open', shop: true, shopId: SHOP }));
  expect(page.queryByRole('heading', { name: 'Change a record' })).toBeNull();
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  expect(field('Address'), 'nothing that was written is lost').toHold('9 Practice Road');
});

it('a record that had to leave the form comes back by itself, and another one under its number only after a tap', () => {
  const reader = { lang: 'en', order: 'dmy' } as never;
  const how = { fields: customer.fields, reader, name: 'name' };
  const old = version(1);
  const gone = onlyOwn({ row: old, values: { ...old.values }, unsure: [] }, customer.fields, reader);
  expect([gone.values, gone.row!.values], 'nothing of it stays').toEqual([{}, {}]);
  expect(reread(gone, old, 1, how)).toMatchObject({ values: ann, bare: undefined });
  const other = version(2, { name: 'EXAMPLE, BOB' });
  const asks = reread(gone, other, 2, how);
  expect(asks.values).toEqual({});
  expect(asks.newer).toBe(other);
  // The same after it had to go a second time.
  expect(reread(onlyOwn(asks, customer.fields, reader), other, 3, how).newer).toBe(other);
});

it.each([1, 2])('the values of the shop go: the record on the form loses its own, and Save waits until it was read again (version %i)', async (next) => {
  const { store, other, line } = await opened();
  await act(async () => void store.set(hidden(store.get())));
  expect([field('Address'), field('Name'), field('City')].map((box) => (box as HTMLInputElement).value)).toEqual(['2 Way', '', '']);
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  await act(async () => void store.set({ valuesShown: true }));
  await other(version(next, { name: 'SAMPLE, ANNA' }), 30);
  expect(field('Address')).toHold('2 Way');
  if (next === 1) expect(field('Name')).toHold('SAMPLE, ANNA');
  await user.click(button('Save'));
  if (next === 1) {
    expect(line.send).toHaveBeenCalledWith(expect.objectContaining({ kind: 'edit', row: { key: '923', rowVersion: 1, seenHash: version(1).hash }, values: { address: '2 Way' } }));
  } else {
    expect(note()).toContain('Someone changed this');
    expect(line.send).not.toHaveBeenCalled();
  }
});
