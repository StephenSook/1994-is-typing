// The three words of each box behind Saved. The machine fills some boxes by itself, and this phone never sent those.
import { fireEvent, render, screen as page, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { ReceiptView, Vals } from '@1994/contract';
import cases from '../../../../packages/contract/stories/receipts.json';
import '../look/see';
import { customer } from '../../src/app/programs/sccv';
import { Proof } from '../../src/phone/view/Proof';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

const words = await loadWords('en');

it('a box that the machine filled by itself does not say that the phone sent it', () => {
  const { sent, job } = cases.find((c) => c.name === 'a box that nobody is asked for is filled')!;
  render(<WordsContext value={words}><Proof receipt={job.receipt as ReceiptView} fields={customer.fields} sent={sent.values as unknown as Vals} /></WordsContext>);
  fireEvent.click(page.getByRole('button', { expanded: false }));
  const says = page.getAllByRole('listitem').filter((li) => li.querySelector('dl')).map((li) => [li.querySelector('strong')!.textContent, within(li).queryAllByRole('term').map((dt) => dt.textContent)] as const);
  const three = [words.t('sent'), words.t('shown'), words.t('found')];
  const label = (key: string) => customer.fields.find((f) => f.key === key)!.label;
  expect(says).toHaveLength(7);
  expect(Object.fromEntries(says)).toMatchObject({ [label('name')]: three, [label('group')]: three, [label('code')]: three.slice(1) });
});
