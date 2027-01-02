// Words that come back into the form can be typed over until they are another customer. Then the entry they came from is still wanted.
import { act, screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { mayLeave } from '../../src/app/now';
import '../../src/phone/view/later';
import type { Mine } from '../../src/session';
import { ID, maria, mine, openPage } from './open-page';
import { ripe } from './ripe';

const user = userEvent.setup();
const [OLD, HERE] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e04', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02'];
const tick = () => act(async () => { await new Promise((done) => setTimeout(done, 100)); });
const ended = { shopId: OLD, tried: true, taken: true, heard: { version: 3, state: 'unsure' } } as const;
const refused = { shopId: HERE, tried: true, taken: true, heard: { version: 3, state: 'refused' } } as const;

/** Opens the entry, takes its words up, types over some of them, and saves. */
async function over(more: Partial<Mine>, button: string, typed: Record<string, string>) {
  const all = await openPage({ now: { shopId: HERE, link: 'open' }, entries: [mine(maria, more)] });
  await user.click(page.getAllByRole('button').find((x) => x.closest('.last'))!);
  await user.click(page.getByRole('button', { name: button }));
  for (const [name, words] of Object.entries(typed)) {
    const box = page.getByRole('textbox', { name });
    await user.clear(box);
    await user.type(box, words);
  }
  await user.click(page.getByRole('button', { name: 'Save' }));
  if (page.queryByRole('button', { name: 'Save it again' })) await user.click(await ripe('Save it again'));
  await vi.waitFor(() => expect(all.line.send).toHaveBeenCalledTimes(1));
  await tick();
  const list = () => all.session.mine().map((e) => e.id);
  return { ...all, list, next: all.session.mine().find((e) => e.id !== ID)! };
}
/** Everything that could push an entry out: a list that is full, and the next shop. */
const pushed = ({ session, store }: Awaited<ReturnType<typeof over>>) => {
  const now = { page: store.get().page, mine: session.mine() };
  const may = (e: Mine) => mayLeave(now, e);
  for (let i = 0; i < 20; i++) session.remember({ ...mine(), id: `later ${i}`, taken: true, noted: 'there' } as Mine, may);
  session.leaveOldShops('the next one', may);
  return session.mine().map((e) => e.id);
};

it.each([
  ['Put it in the new shop', 'another customer', ended, { Name: 'Sample, Bob' }],
  ['Put it in the new shop', 'the same name at another address', ended, { Address: '9 Other Street' }],
  ['Change it', 'another customer', refused, { Name: 'Sample, Bob' }],
  ['Change it', 'the same name at another address', refused, { Address: '9 Other Street' }],
] as const)('"%s", and %s is typed over it: the first entry stays until the person deletes it', async (button, _, more, typed) => {
  const all = await over(more, button, typed);
  expect(all.list()).toEqual([all.next.id, ID]);
  expect(pushed(all)).toContain(ID);
});

it('"Put it in the new shop" with the same words: they are kept under the new number, and the old entry goes', async () => {
  const all = await over(ended, 'Put it in the new shop', {});
  expect(all.next.values).toEqual(maria);
  await vi.waitFor(() => expect(all.list()).toEqual([all.next.id]));
});

it.each([['the same words', {}, true], ['another name', { name: 'SAMPLE, BOB' }, false], ['a word less', { address: '' }, false]] as const)('a later entry out of the same words, with %s: may the first one leave?', (_, typed, may) => {
  const old = mine(maria, refused);
  const next = mine(maria, { id: 'next', kin: ID, heirs: [ID, 'next'], values: { ...old.values, ...typed } });
  expect(mayLeave({ page: null, mine: [next, old] }, old)).toBe(may);
  expect(mayLeave({ page: null, mine: [next, old] }, next)).toBe(false);
});
it('a change is not a new customer, also with the same words', () => {
  const old = mine(maria, { ...refused, kind: 'edit', row: { key: 'k', rowVersion: 1, seenHash: 'h' } });
  expect(mayLeave({ page: null, mine: [mine(maria, { id: 'next', kin: ID }), old] }, old)).toBe(false);
});
