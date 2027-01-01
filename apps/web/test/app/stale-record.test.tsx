// A customer is open on this phone and somebody else changes the same customer.
import { screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { ReceiptView, RecordRow } from '@1994/contract';
import { customer } from '../../src/app/programs/sccv';
import { plain } from '../look/see';
import { openPage } from './open-page';

const user = userEvent.setup();
const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const field = (name: string) => page.getByRole('textbox', { name });
const note = () => plain(document.querySelector('.ph-note')!.textContent ?? '');
const version = (rowVersion: number, values: Record<string, string>): RecordRow => ({ rev: rowVersion, formId: customer.id, key: '923', rowVersion, hash: String(rowVersion).repeat(64), copy: 'c'.repeat(64), values: { name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE', postcode: '50010-000', state: 'PE', ...values } });
const first = version(1, {});

async function opened() {
  const book = { row: first };
  const find = vi.fn(async () => [book.row]);
  const all = await openPage({ now: { shopId: SHOP }, line: { find } });
  await user.click(page.getByRole('button', { name: 'More' }));
  await user.click(page.getByRole('button', { name: 'Find a record' }));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  await waitFor(() => expect(field('Address')).toHold('1 WAY'));
  /** The other phone saves, and the machine tells it. */
  const other = async (row: RecordRow, how: 'told' | 'missed' = 'told') => {
    book.row = row;
    const { rev, formId, key, rowVersion, hash, values } = row;
    // The receipt of that change. It is what proves that the record is still the same one.
    const id = crypto.randomUUID();
    const job = { id, kind: 'edit', state: 'saved', stateVersion: 4, receipt: { jobId: id, place: 'cloud', kind: 'edit', rev, device: 'phone', ms: 1, fields: [], hidden: ['name'], restricted: true, file: 'CVBCLIEN.DBF', changedRowKey: '923', rowsBefore: 23, rowsAfter: 23 } as ReceiptView } as const;
    if (how === 'missed') return all.hear({ t: 'snapshot', headRev: rev, eventNo: rev, rightsVersion: 1, power: 'on', paused: false, jobs: [job] });
    await all.hear({ t: 'record', op: 'upsert', rev, formId, key, rowVersion, hash, values }, { t: 'job', headRev: rev, ...job });
  };
  const save = async () => { await user.click(page.getByRole('button', { name: 'Save' })); return all.line.send.mock.calls.at(-1)?.[0]; };
  return { ...all, find, other, save };
}

it('a form that nobody wrote in shows by itself what the book has now', async () => {
  const { other } = await opened();
  await other(version(2, { address: '9 NEW ROAD' }));
  await waitFor(() => expect(field('Address')).toHold('9 NEW ROAD'));
});

it.each(['told', 'missed'] as const)('words in the form stay as they are, and nothing goes out before the person looked at the new record: %s', async (how) => {
  const { other, save, find, line } = await opened();
  expect(find, 'a record that was just read is not read twice').toHaveBeenCalledOnce();
  await user.clear(field('City'));
  await user.type(field('City'), 'Olinda');
  await other(version(2, { address: '9 NEW ROAD' }), how);
  await waitFor(() => expect(note()).toContain('Someone changed this'));
  expect(field('Address')).toHold('1 WAY');
  await save();
  expect(line.send).not.toHaveBeenCalled();
  await user.click(page.getByRole('button', { name: 'Load it again' }));
  expect(field('Address')).toHold('9 NEW ROAD');
  expect(field('City')).toHold('Olinda');
  expect(await save()).toMatchObject({ kind: 'edit', send: { city: 'OLINDA' }, row: { key: '923', rowVersion: 2, seenHash: '2'.repeat(64) } });
});

it('where both wrote in the same box both values stand there, and the save is made from the version that was shown', async () => {
  const { other, save, line } = await opened();
  await user.clear(field('Address'));
  await user.type(field('Address'), '2 Way');
  await other(version(2, { address: '9 NEW ROAD', city: 'OLINDA' }));
  await waitFor(() => expect(note()).toContain('Someone changed this'));
  await user.click(page.getByRole('button', { name: 'Load it again' }));
  expect(note()).toContain('9 NEW ROAD');
  expect(note()).toContain('2 Way');
  expect(field('Address')).toHold('2 Way');
  expect(field('City')).toHold('OLINDA');
  // One more change, before the tap on Save. That one was not seen, so nothing goes out.
  await other(version(3, { address: '9 NEW ROAD', city: 'NATAL' }));
  await waitFor(() => expect(page.getByRole('button', { name: 'Load it again' })).toBeTruthy());
  await save();
  expect(line.send).not.toHaveBeenCalled();
  await user.click(page.getByRole('button', { name: 'Load it again' }));
  expect(field('City')).toHold('NATAL');
  const sent = await save();
  expect(sent).toMatchObject({ kind: 'edit', row: { key: '923', rowVersion: 3, seenHash: '3'.repeat(64) } });
  expect(sent.send).toEqual({ address: '2 WAY' });
});
