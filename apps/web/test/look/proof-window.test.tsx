// The window on the old computer shows three columns. What nobody sent is never called sent.
import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { JobInSnapshot, ReceiptView } from '@1994/contract';
import { atRest, openNow } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { receiptFor } from '../../src/draft-assets/recorded';
import { ProofWindow } from '../../src/look/desktop/ProofWindow';
import { initial } from '../../src/phone/page';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { ID, mine } from '../app/open-page';
import { ofChange } from '../app/real-line';

const words = await loadWords('en');
function open(receipt: ReceiptView, entry = mine(undefined, { shopId: 's', taken: true }), form = customer) {
  const job = { id: ID, kind: receipt.kind, state: 'saved', stateVersion: 4, receipt } as JobInSnapshot;
  const now = openNow({ ...atRest(true, [entry], 0), link: 'open', shopId: 's', phone: { mode: 'cloud' }, page: { ...initial('s'), headRev: 8, live: true, needSnapshot: false, proofs: new Map([[ID, { at: 1, plain: true }]]), power: 'on', jobs: new Map([[ID, job]]) } }).get();
  const { container } = render(<WordsContext value={words}><ProofWindow state={{ now, form, act: {} } as never} /></WordsContext>);
  return { container, cells: (key: string) => [...[...container.querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th')!.textContent === (customer.fields.find((f) => f.key === key)?.label ?? key))?.querySelectorAll('td') ?? []].map((td) => td.textContent) };
}
const whole = (): ReceiptView => ({ ...receiptFor(ID, mine().send), rev: 8 });

it('what this phone did not send is not "sent"', () => {
  // A change sends only some boxes, and the receipt can name the number of the record too.
  const receipt = ofChange(whole(), mine().send);
  receipt.fields = receipt.fields.map((f) => (f.key === 'code' ? { ...f, asked: '901' } : f));
  const { cells } = open(receipt, mine(undefined, { shopId: 's', taken: true, kind: 'edit', row: { key: '901', rowVersion: 1, seenHash: 'a'.repeat(64) } }));
  expect(cells('name')).toEqual(Array(3).fill('SAMPLE, MARIA'));
  expect(cells('code')).toEqual(['', '901', '901']);
});

it('a box that this person may not see is not in the window, also when the receipt itself holds it', () => {
  const form = { ...customer, fields: customer.fields.map((f) => (f.key === 'phone' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  const { container, cells } = open(whole(), undefined, form);
  expect(cells('name')).toEqual(Array(3).fill('SAMPLE, MARIA'));
  expect(whole().fields.find((f) => f.key === 'phone')!.found).toBe('00195550101');
  expect(container.textContent).not.toContain('0019');
  expect(container.querySelectorAll('tbody tr')).toHaveLength(whole().fields.length - 1);
});
