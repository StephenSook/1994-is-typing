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

const words = await loadWords('en');
function open(receipt: ReceiptView, entry = mine(undefined, { shopId: 's', taken: true })) {
  const job = { id: ID, kind: receipt.kind, state: 'saved', stateVersion: 4, receipt } as JobInSnapshot;
  const now = openNow({ ...atRest(true, [entry], 0), link: 'open', shopId: 's', phone: { mode: 'cloud' }, page: { ...initial('s'), headRev: 8, needSnapshot: false, power: 'on', jobs: new Map([[ID, job]]) } }).get();
  const { container } = render(<WordsContext value={words}><ProofWindow state={{ now, form: customer } as never} /></WordsContext>);
  return { container, cells: (key: string) => [...[...container.querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th')!.textContent === (customer.fields.find((f) => f.key === key)?.label ?? key))?.querySelectorAll('td') ?? []].map((td) => td.textContent) };
}
const whole = (): ReceiptView => { const r = receiptFor(ID, mine().send); return { ...r, rev: 8, fields: r.fields.filter((f) => f.key !== 'code') }; };
const machines = customer.fields.find((f) => !Object.hasOwn(mine().send, f.key) && !f.hiddenFor.includes('guest'))!.key;

it('what this phone did not send is not "sent"', () => {
  // A change sends only some boxes, and the receipt can name one more.
  const receipt: ReceiptView = { ...whole(), kind: 'edit', rowsAfter: undefined, rowsBefore: undefined };
  receipt.fields = [...receipt.fields, { key: machines, asked: '23', shown: '23', found: '23' }];
  const { cells } = open(receipt, mine(undefined, { shopId: 's', taken: true, kind: 'edit' }));
  expect(cells('name')).toEqual(Array(3).fill('SAMPLE, MARIA'));
  expect(cells(machines)).toEqual(['', '23', '23']);
});

it('a box that this person may not see is not in the window, also when the receipt itself holds it', () => {
  const secret = customer.fields.find((f) => f.key !== 'code' && f.hiddenFor.includes('guest'))!;
  const receipt = whole();
  receipt.fields = [...receipt.fields, { key: secret.key, asked: 'SECRET', shown: 'SECRET', found: 'SECRET' }, { key: 'code', asked: '23', shown: '23', found: '23' }];
  const { container, cells } = open(receipt);
  expect(cells('name')).toEqual(Array(3).fill('SAMPLE, MARIA'));
  expect(container.textContent).not.toContain('SECRET');
  // Nor one that the form does not have at all.
  expect(container.querySelectorAll('tbody tr')).toHaveLength(whole().fields.length);
});
