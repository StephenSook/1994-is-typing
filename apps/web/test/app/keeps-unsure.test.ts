// The short list of this phone, with an entry that a person has to decide about. opening.test.ts has the same for the practice copy.
import type { JobInSnapshot } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { mayLeave } from '../../src/app/now';
import type { Mine } from '../../src/session';
import { ID, mine } from './open-page';
import { phone, savedJob, settle, table, waitingJob } from './real-line';

type Page = ReturnType<ReturnType<typeof phone>['open']>;

let n = 0;
/** Others come after it. Is it still on the list then? */
const after = (page: Page, count: number) => {
  const { session } = page;
  for (let i = 0; i < count; i++) session.remember({ ...mine(), id: `later ${n++}`, taken: true, noted: 'there' } as Mine, (e) => mayLeave(page.now.get(), e));
  return session.mine().some((m) => m.id === ID);
};
async function inTheCloud() {
  const all = phone({ computer: true });
  const page = all.open();
  await page.hear(table([], 7));
  await page.save(mine());
  await vi.waitFor(() => expect(all.sentTo()).toHaveLength(1));
  let version = 2;
  const is = (state: JobInSnapshot['state']) => {
    const job = { ...waitingJob({ id: ID, kind: 'add' }), state, stateVersion: version, queuePosition: undefined } as JobInSnapshot;
    all.database.read_job = async () => job as never;
    return page.hear(table([job], 7 + version++));
  };
  return { all, page, is };
}

it.each(['unsure', 'set_aside', 'conflict'] as const)('%s: it stays, however many come after it, also after a reload', async (state) => {
  const { all, page, is } = await inTheCloud();
  await is(state);
  expect(after(page, 40)).toBe(true);
  page.line.close();
  const next = all.open();
  expect(after(next, 40)).toBe(true);
  next.line.close();
});
it('two words under one version speak against each other: nobody could tell, so it stays', async () => {
  const { page, is } = await inTheCloud();
  await is('typing');
  const job = { ...waitingJob({ id: ID, kind: 'add' }), state: 'checking', stateVersion: 2, queuePosition: undefined } as JobInSnapshot;
  await page.hear(table([job], 10));
  expect(page.session.mine().find((m) => m.id === ID)?.heard?.torn).toBe(true);
  expect(after(page, 40)).toBe(true);
  page.line.close();
});
it('the shop could tell after all, and a receipt proves it: it goes when twelve others came', async () => {
  const { all, page, is } = await inTheCloud();
  await is('unsure');
  const job = savedJob(mine(), 10);
  all.database.read_job = async () => job;
  await page.hear(table([job], 10));
  await vi.waitFor(() => expect(typeof page.now.get().page!.proofs.get(ID)).toBe('object'));
  expect(after(page, 11)).toBe(true);
  expect(after(page, 1)).toBe(false);
  page.line.close();
});
it('a person saw it on the old screen: that is a decision too', async () => {
  const { page, is } = await inTheCloud();
  await is('unsure');
  page.session.mark(ID, { noted: 'there' });
  expect(after(page, 12)).toBe(false);
  page.line.close();
});

it('other rights: what the shop said goes, and the entry of this person stays with its own words', async () => {
  const { all, page } = await inTheCloud();
  const word = 'WORD OF THE SHOP';
  const job = { ...waitingJob({ id: ID, kind: 'add' }), state: 'unsure', stateVersion: 2, queuePosition: undefined, reason: word, receipt: { note: word } } as unknown as JobInSnapshot;
  await page.hear(table([job], 9));
  expect(after(page, 40)).toBe(true);
  await page.hear({ ...table([], 9, 10), rightsVersion: 2 } as never);
  expect(page.now.get().page!.rights).toBe(2);
  expect(after(page, 40)).toBe(true);
  const kept = page.session.mine().find((m) => m.id === ID)!;
  expect(kept.values).toEqual(mine().values);
  expect(kept.heard).toEqual({ version: 2, state: 'unsure' });
  expect(page.now.get().page!.jobs.get(ID)?.receipt).toBeUndefined();
  expect([...all.all.values()].join()).not.toContain(word);
  page.line.close();
});
it.each([['the next shop of this visitor', false], ['the shop of other people', true]])('its shop has ended: it stays with its own words and its old shop, and it goes to no other one: %s', async (_, invited) => {
  const { all, page, is } = await inTheCloud();
  await is('unsure');
  await page.end();
  expect(after(page, 40)).toBe(true);
  expect(page.session.mine().find((m) => m.id === ID)).toMatchObject({ values: mine().values, heard: { state: 'unsure' } });
  if (invited) page.session.join({ shopId: '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02', guestCredential: 'x'.repeat(24), endsAt: '2099-01-01T00:00:00Z' });
  page.line.again();
  await vi.waitFor(() => expect(page.now.get().shopId).toBe(invited ? '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02' : all.opened[1]));
  await settle();
  // Nobody decided about it yet, so it does not vanish with its shop.
  for (const list of [page.session.mine(), page.now.get().mine]) expect(list.find((m) => m.id === ID)).toMatchObject({ shopId: all.opened[0], values: mine().values, heard: { state: 'unsure' } });
  expect(all.sentTo()).toEqual([{ id: ID, shopId: all.opened[0], kind: 'add' }]);
  page.line.close();
});
