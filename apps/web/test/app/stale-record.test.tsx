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
    const job = { id, kind: 'edit', state: 'saved', stateVersion: 4, receipt: { jobId: id, place: 'cloud', kind: 'edit', rev, device: 'phone', ms: 1, fields: [], hidden: true, changedRowKey: '923' } as ReceiptView } as const;
    if (how === 'missed') return all.hear({ t: 'snapshot', headRev: rev, eventNo: rev, power: 'on', paused: false, jobs: [job] });
    await all.hear({ t: 'record', op: 'upsert', rev, formId, key, rowVersion, hash, values }, { t: 'job', headRev: rev, ...job });
  };
  const save = async () => { await user.click(page.getByRole('button', { name: 'Save' })); return all.line.send.mock.calls.at(-1)?.[0]; };
  return { ...all, find, other, save };
}

it.each(['told', 'missed'] as const)('boxes that nobody touched here show what the book has now, and the change is made from there: %s', async (how) => {
  const { other, save, find } = await opened();
  expect(find, 'a record that was just read is not read twice').toHaveBeenCalledOnce();
  await user.clear(field('City'));
  await user.type(field('City'), 'Olinda');
  await other(version(2, { address: '9 NEW ROAD' }), how);
  await waitFor(() => expect(field('Address')).toHold('9 NEW ROAD'));
  expect(field('City')).toHold('Olinda');
  expect(await save()).toMatchObject({ kind: 'edit', send: { city: 'OLINDA' }, row: { key: '923', rowVersion: 2, seenHash: '2'.repeat(64) } });
});

it('where both wrote in the same box the words of the person stay, the phone says what the book has, and the shop can still say no', async () => {
  const { other, save } = await opened();
  await user.clear(field('Address'));
  await user.type(field('Address'), '2 Way');
  await other(version(2, { address: '9 NEW ROAD', city: 'OLINDA' }));
  await waitFor(() => expect(note()).toBe('Someone changed thisAddress: 9 NEW ROAD'));
  expect(field('Address')).toHold('2 Way');
  expect(field('City')).toHold('OLINDA');
  // A later change of another box does not make the first one forgotten.
  await other(version(3, { address: '9 NEW ROAD', city: 'NATAL' }));
  await waitFor(() => expect(field('City')).toHold('NATAL'));
  const sent = await save();
  expect(sent).toMatchObject({ kind: 'edit', row: { key: '923', rowVersion: 1, seenHash: first.hash } });
  expect(sent.send).toEqual({ address: '2 WAY' });
});
