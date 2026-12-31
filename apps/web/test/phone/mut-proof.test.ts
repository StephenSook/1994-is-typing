import type { ReceiptView } from '@1994/contract';
import { expect, it } from 'vitest';
import { says } from '../../src/phone/says';
import { initial, receive } from '../../src/phone/store';
import { add, event, form, snapshot } from './recorded';

const saved = event('job-saved', 'job');
if (saved.state !== 'saved') throw Error('fixture');
const receipt = saved.receipt;
const page = (change: Partial<ReceiptView>) => receive(initial(add.shopId), {
  ...snapshot, headRev: receipt.rev, jobs: [{ ...saved, receipt: { ...receipt, ...change } }],
}, 0);

it('a receipt must name this job, its action and a revision the shop has reached', () => {
  for (const change of [{ jobId: crypto.randomUUID() }, { kind: 'undo' as const }, { rev: receipt.rev + 1 }]) {
    expect(says(page(change), add.id).key).toBe('refreshing');
  }
});

it('a saved add cannot confirm an edit or different words sent under that number', () => {
  expect(says(page({}), add.id, { words: { sent: 'edit' } }).key).toBe('unsure');
  expect(says(page({}), add.id, { words: { send: { name: 'JO', phone: '4045550100' } } }).key).toBe('unsure');
});

it('two copies of the same field are not independent proof of a saved entry', () => {
  expect(says(page({ fields: [...receipt.fields, receipt.fields[0]!] }), add.id).key).toBe('unsure');
});

it('screen padding counts when the form requires an exact reading', () => {
  const name = form.fields.find(f => f.key === 'name')!;
  const boxes = [{ ...name, box: { ...name.box, readBack: 'same' as const } }];
  const fields = [{ key: 'name', asked: 'JO', found: 'JO', shown: 'JO ' }];
  expect(says(page({ fields }), add.id, { words: { boxes } }).key).toBe('unsure');
});
