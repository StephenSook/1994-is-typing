// The three words of each box behind Saved. The machine fills some boxes by itself, and this phone never sent those.
import { fireEvent, render, screen as page, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { ReceiptView, Vals } from '@1994/contract';
import cases from '../../../../packages/contract/stories/receipts.json';
import '../look/see';
import { customer } from '../../src/app/programs/sccv';
import { isFor } from '../../src/phone/match';
import { Proof } from '../../src/phone/view/Proof';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

const words = await loadWords('en');

it('a box that the machine filled by itself does not say that the phone sent it', () => {
  const { sent, job } = cases.find((c) => c.name === 'a new customer')! as never as { sent: { values: Vals }; job: { receipt: ReceiptView } };
  render(<WordsContext value={words}><Proof receipt={job.receipt} form={customer} sent={sent.values} /></WordsContext>);
  fireEvent.click(page.getByRole('button', { expanded: false }));
  const says = page.getAllByRole('listitem').filter((li) => li.querySelector('dl')).map((li) => [li.querySelector('strong')!.textContent, within(li).queryAllByRole('term').map((dt) => dt.textContent)] as const);
  const three = [words.t('sent'), words.t('shown'), words.t('found')];
  const label = (key: string) => customer.fields.find((f) => f.key === key)!.label;
  expect(says).toHaveLength(customer.fields.length);
  expect(Object.fromEntries(says)).toMatchObject({ [label('name')]: three, [label('group')]: three.slice(1), [label('code')]: three.slice(1) });
});

it('a box whose name every object of the language knows is a box like the others', () => {
  const { sent, job } = cases.find((c) => c.name === 'a new customer')! as never as { sent: { values: Vals }; job: { receipt: ReceiptView } };
  const send = sent.values;
  const receipt = job.receipt;
  for (const key of ['constructor', 'toString']) {
    const more: ReceiptView = { ...receipt, fields: [...receipt.fields, { key, asked: 'X', shown: 'X', found: 'X' }] };
    expect(isFor(more, { kind: 'add', send }), `${key}: the person left it empty`).toBe(false);
    const { unmount } = render(<WordsContext value={words}><Proof receipt={more} form={{ ...customer, fields: [...customer.fields, { ...customer.fields[0]!, key }] }} sent={send} /></WordsContext>);
    fireEvent.click(page.getByRole('button', { expanded: false }));
    expect(within(page.getAllByRole('listitem').at(-1)!).queryAllByRole('term').map((dt) => dt.textContent)).toEqual([words.t('shown'), words.t('found')]);
    unmount();
  }
  expect(isFor(receipt, { kind: 'add', send })).toBe(true);
});

it('a box that this person may not see is not shown, also when the receipt itself holds it', () => {
  const { sent, job } = cases.find((c) => c.name === 'a new customer')! as never as { sent: { values: Vals }; job: { receipt: ReceiptView } };
  const form = { ...customer, fields: customer.fields.map((f) => (f.key === 'name' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  const seen = form.fields.filter((f) => f.key !== 'name');
  const receipt = job.receipt;
  expect(receipt.hidden).toEqual([]);
  render(<WordsContext value={words}><Proof receipt={receipt} form={form} sent={sent.values} /></WordsContext>);
  fireEvent.click(page.getByRole('button', { expanded: false }));
  const cards = [...document.querySelectorAll('.cards li')].map((li) => li.querySelector('strong')!.textContent);
  expect(cards).toEqual(receipt.fields.flatMap((f) => seen.find((x) => x.key === f.key)?.label ?? []));
  expect(cards.length).toBeLessThan(receipt.fields.length);
});
