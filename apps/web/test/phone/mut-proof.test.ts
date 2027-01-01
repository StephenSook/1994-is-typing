import type { ReceiptView } from '@1994/contract';
import { expect, it } from 'vitest';
import type { Reading } from '../../src/phone/proof';
import { says } from '../../src/phone/says';
import { initial, receive } from '../../src/phone/store';
import { add, answered, event, form, snapshot } from './recorded';

const saved = event('job-saved', 'job');
if (saved.state !== 'saved') throw Error('fixture');
const receipt = saved.receipt!;
const first = receive(initial(add.shopId), snapshot, 0);
/** What the page says after an answer with this receipt. */
const said = (change: Partial<ReceiptView>, reading: Reading = {}) => says(answered(first, { ...saved, receipt: { ...receipt, ...change } }, { reading }), add.id, reading).key;

it('a receipt must name this job and its action, and its revision may be newer than the last word of the line', () => {
  for (const change of [{ jobId: crypto.randomUUID() }, { kind: 'undo' as const }]) expect(said(change)).toBe('unsure');
  expect(said({ rev: receipt.rev + 1 })).toBe('saved');
});

it('a saved add cannot confirm an edit or different words sent under that number', () => {
  expect(said({}, { behind: () => ({ kind: 'edit', send: { name: 'MARIA EXAMPLE', phone: '4045550100' }, row: { key: '23' } }) })).toBe('unsure');
  expect(said({}, { behind: () => ({ kind: 'add', send: { name: 'JO', phone: '4045550100' } }) })).toBe('unsure');
});

it('two copies of the same field are not independent proof of a saved entry', () => {
  expect(said({ fields: [...receipt.fields, receipt.fields[0]!] })).toBe('unsure');
});

it('screen padding counts when the form requires an exact reading', () => {
  const name = form.fields.find(f => f.key === 'name')!;
  const boxes = [{ ...name, box: { ...name.box, readBack: 'same' as const } }];
  const fields = [{ key: 'name', asked: 'JO', found: 'JO', shown: 'JO ' }];
  expect(said({ fields }, { form: { ...form, fields: boxes } })).toBe('unsure');
});

it('an undo that comes after the answer takes the proof away', () => {
  const before = answered(first, saved);
  expect([says(before, add.id).key, before.jobs.get(add.id)?.receipt]).toEqual(['saved', receipt]);
  const after = receive(before, { ...event('job-undone', 'job'), seq: 2 }, 1);
  expect([says(after, add.id).key, after.jobs.get(add.id)?.receipt]).toEqual(['refreshing', undefined]);
});

it('an answer without a receipt, and one without the count of the rows, prove nothing', () => {
  expect(says(answered(first, { ...saved, receipt: undefined, receiptTooLarge: true }), add.id).key).toBe('unsure');
  expect(said({ rowsBefore: undefined, rowsAfter: undefined })).toBe('unsure');
});

it('an unexpected populated field outside the form prevents Saved', () => {
  const fields = [...receipt.fields, { key: 'note', asked: 'X', shown: 'X', found: 'X' }];
  const send = { name: 'MARIA EXAMPLE', phone: '4045550100' };
  expect(said({ fields }, { behind: () => ({ kind: 'add', send }) })).toBe('unsure');
});
