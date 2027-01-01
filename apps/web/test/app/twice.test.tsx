// Old words go into the book again only after a question that says there may be two, and what a closed tab left goes on in an open one.
import { screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { receiptFor } from '../../src/draft-assets/recorded';
import { parts } from '../../src/app/parts';
import type { Mine } from '../../src/session';
import { ID, maria, mine, openPage } from './open-page';
import { phone, waitingJob } from './real-line';

const user = userEvent.setup();
const [A, B, OTHER] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e03'];
const ASKS = 'It may be in already. Save it again?';
const button = (name: string) => page.getByRole('button', { name });
/** The oldest entry is the last one in the list. */
const openOld = async () => { if (page.queryByRole('button', { name: 'More' })) await user.click(button('More')); await user.click(page.getAllByRole('button', { name: /Sample, Maria/ }).at(-1)!); };
const sent = (line: { send: { mock: { calls: unknown[][] } } }) => line.send.mock.calls.map(([entry]) => entry as Mine);

it('refused words go again without a question once, and after that only when the person wants two', async () => {
  const { line } = await openPage({ now: { shopId: A }, entries: [mine(maria, { shopId: A, refused: true })] });
  await openOld();
  await user.click(button('Change it'));
  await user.click(button('Save'));
  expect(page.queryByText(ASKS)).toBeNull();
  expect(sent(line)).toHaveLength(1);

  // The same refused entry is taken from the list a second time.
  await user.click(button('Add another'));
  await openOld();
  await user.click(button('Change it'));
  await user.click(button('Save'));
  expect(page.getByText(ASKS)).toBeSeen();
  expect(page.getByText('Then there may be two.')).toBeSeen();
  // Another tap on Save is no answer to the question.
  await user.click(button('Save'));
  expect(sent(line)).toHaveLength(1);
  await user.click(button('Save it again'));
  expect(new Set([ID, ...sent(line).map((e) => e.id)]).size).toBe(3);
  expect(sent(line)[1]!.send).toEqual(sent(line)[0]!.send);
});

it('another tab saved the same refused words while they stood in this form', async () => {
  const { line, session } = await openPage({ now: { shopId: A }, entries: [mine(maria, { shopId: A, refused: true })] });
  await openOld();
  await user.click(button('Change it'));
  session.mark(ID, { kin: ID, heirs: [OTHER] });
  session.remember(mine(maria, { id: OTHER, shopId: A, kin: ID, heirs: [OTHER], tried: true }));
  await user.click(button('Save'));
  expect(page.getByText(ASKS)).toBeSeen();
  expect(sent(line)).toEqual([]);
});

it.each([
  ['it went out and nobody knows', { tried: true }, true],
  ['it never left this phone', {}, false],
  ['the shop before said no', { refused: true }, false],
] as const)('an entry of a shop that ended goes into the next one: %s', async (_, more, asks) => {
  const { line } = await openPage({ now: { shopId: B }, entries: [mine(maria, { shopId: A, ...more })] });
  await openOld();
  await user.click(button('Put it in the new shop'));
  await user.click(button('Save'));
  expect(!!page.queryByText(ASKS)).toBe(asks);
  expect(sent(line)).toHaveLength(asks ? 0 : 1);
  if (asks) await user.click(button('Save it again'));
  expect(sent(line)).toMatchObject([{ shopId: B, kind: 'add' }]);
  expect(sent(line)[0]!.id).not.toBe(ID);
});

it('a question that stands does not hold for the next form', async () => {
  const { line } = await openPage({ now: { shopId: B }, entries: [mine({ name: maria.name, postcode: maria.postcode, state: 'SP' }, { shopId: A, tried: true })] });
  await openOld();
  await user.click(button('Put it in the new shop'));
  await user.click(button('Save'));
  for (const box of page.getAllByRole('textbox')) await user.clear(box);
  expect(page.queryByText(ASKS)).toBeNull();
  for (const [name, text] of [['Name', 'Ann'], ['Postcode', '13010-000'], ['State', 'SP']] as const) await user.type(page.getByRole('textbox', { name }), text);
  await user.click(button('Save'));
  expect(sent(line)).toMatchObject([{ send: { name: 'ANN' } }]);
});

it('the same words typed again after the form was emptied are still the same words', async () => {
  const { line, session } = await openPage({ now: { shopId: B }, entries: [mine({ name: maria.name, postcode: maria.postcode, state: 'SP' }, { shopId: A, tried: true })] });
  await openOld();
  await user.click(button('Put it in the new shop'));
  for (const box of page.getAllByRole('textbox')) await user.clear(box);
  for (const [name, text] of [['Name', maria.name], ['Postcode', maria.postcode], ['State', 'SP']] as const) await user.type(page.getByRole('textbox', { name }), text!);
  await user.click(button('Save'));
  expect(page.getByText(ASKS)).toBeSeen();
  expect(sent(line)).toEqual([]);
  await user.click(button('Save it again'));
  expect(sent(line)).toHaveLength(1);
  // The old entry was not taken up again, so it is still here.
  expect(session.mine().map((e) => e.id)).toContain(ID);
});

it.each(['never sent', 'sent, and no answer came'])('a page that stays open brings in what a closed one left: %s', async (how) => {
  const { open, opened, sentTo, database, calls } = phone();
  const stays = open();
  await stays.is('busy');
  // The other page wrote its entry down, and was closed before the shop had it.
  stays.session.remember(mine(undefined, { shopId: opened[0], ...(how !== 'never sent' && { tried: true }) }));
  if (how !== 'never sent') database.read_job = async (id) => waitingJob({ id, kind: 'add' });
  // A page that nobody looks at keeps no database awake.
  const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  const quiet = calls.length;
  await stays.look();
  expect(calls).toHaveLength(quiet);
  seen.mockReturnValue('visible');
  await stays.look();
  await vi.waitFor(() => expect(stays.session.mine()[0]).toMatchObject({ id: ID, taken: true }));
  expect(sentTo()).toHaveLength(how === 'never sent' ? 1 : 0);
  // The next look has nothing more to do.
  const before = calls.length;
  await stays.look();
  expect(calls).toHaveLength(before);
  stays.line.close();
});

it('a page that slept while the browser went to another shop finds out by itself', async () => {
  const { open, sentTo } = phone();
  const stays = open();
  await stays.is('busy');
  stays.session.join({ shopId: B, guestCredential: 'y'.repeat(24), endsAt: '2099-01-01T00:00:00Z' });
  await stays.look();
  expect(stays.now.get().link).toBe('ended');
  expect(sentTo()).toEqual([]);
  stays.line.close();
});

it('a page that was still busy with its shop does not go back into it after the browser left', async () => {
  const { open, opened, database, sentTo } = phone();
  const first = open();
  await first.is('busy');
  first.session.remember(mine(undefined, { shopId: opened[0] }));
  first.line.close();
  let give!: () => void;
  database.add_job = (job) => new Promise((done) => { give = () => done(waitingJob(job)); });
  const next = open();
  await vi.waitFor(() => expect(give).toBeTruthy());
  next.session.join({ shopId: B, guestCredential: 'y'.repeat(24), endsAt: '2099-01-01T00:00:00Z' });
  window.dispatchEvent(new StorageEvent('storage', { key: '1994:shop' }));
  expect(next.now.get().link).toBe('ended');
  give();
  await new Promise((done) => { setTimeout(done, 50); });
  expect(next.now.get().link).toBe('ended');
  expect(sentTo()).toHaveLength(1);
  next.line.close();
});

it('"Keep mine" on a change that was kept already shows that one, and writes nothing again', async () => {
  const { open, opened, others, database, calls } = phone();
  const tab = open();
  await tab.is('busy');
  const row = { rev: 1, formId: 'customer', key: '923', rowVersion: 1, hash: 'a'.repeat(64), copy: 'a'.repeat(64), values: { name: 'SAMPLE, ANN' } };
  others.find_records = async () => [row];
  others.keep_mine = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'edit' });
  const change = mine({ address: '2 Way' }, { kind: 'edit', shopId: opened[0]!, taken: true, row: { key: '923', rowVersion: 1, seenHash: row.hash }, was: row.values });
  tab.session.remember(change);
  const kept = await tab.line.keepMine(change);
  const saved = { ...waitingJob({ id: kept, kind: 'edit' }), state: 'saved' as const, stateVersion: 4, queuePosition: undefined, receipt: { ...receiptFor(kept, { address: '2 WAY' }), kind: 'edit' as const, place: 'cloud' as const, rowsAfter: 22 } };
  database.read_job = async () => JSON.parse(JSON.stringify(saved));
  tab.now.set({ answers: new Map([[kept, saved]]) });
  expect(await tab.line.keepMine(change)).toBe(kept);
  expect(calls.filter(([name]) => name === 'keep_mine')).toHaveLength(1);
  tab.line.close();
});

it('a door that was asked for the shop before says nothing about this page', async () => {
  const { open, gate } = phone();
  let fail!: () => void;
  gate.door = () => new Promise((_, no) => { fail = () => no(new TypeError('Failed to fetch')); });
  const tab = open();
  await vi.waitFor(() => expect(fail).toBeTruthy());
  tab.session.join({ shopId: B, guestCredential: 'y'.repeat(24), endsAt: '2099-01-01T00:00:00Z' });
  window.dispatchEvent(new StorageEvent('storage', { key: '1994:shop' }));
  expect(tab.now.get().link).toBe('ended');
  fail();
  await new Promise((done) => { setTimeout(done, 20); });
  expect(tab.now.get().link).toBe('ended');
  tab.line.close();
});

it('a kept change that a closed page left is asked about at the second look, when no other tab can still be busy with it', async () => {
  const { open, opened, calls } = phone();
  const stays = open();
  await stays.is('busy');
  stays.session.remember(mine({ address: '2 Way' }, { kind: 'edit', of: OTHER, tried: true, shopId: opened[0]!, row: { key: '923', rowVersion: 1, seenHash: 'a'.repeat(64) } }));
  const asked = () => calls.filter(([name]) => name === 'read_job').length;
  await stays.look();
  expect(asked()).toBe(0);
  await stays.look();
  await vi.waitFor(() => expect(stays.session.mine()[0]).toMatchObject({ id: ID, refused: true }));
  expect(asked()).toBe(1);
  stays.line.close();
});

it('a page that begins in the shop before leaves the line of the shop that another page is in alone', async () => {
  const { open, opened } = phone();
  const old = open();
  await old.is('busy');
  const stays = open();
  await stays.is('busy');
  // The browser goes to another shop, and one page follows. The other begins once more, slowly, and still in the shop before.
  const next = { shopId: B, guestCredential: 'y'.repeat(24), endsAt: '2099-01-01T00:00:00Z' };
  stays.line.close();
  old.session.join(next);
  const here = open();
  await here.is('busy');
  old.session.keepShop({ ...next, shopId: opened[0]! });
  const late = open();
  await vi.waitFor(() => expect(late.now.get().shopId).toBe(opened[0]));
  late.session.keepShop(next);
  await late.is('busy');
  await new Promise((done) => { setTimeout(done, 50); });
  await here.save(mine(undefined, { shopId: B }));
  await vi.waitFor(() => expect(here.session.mine()[0]).toMatchObject({ id: ID, taken: true }));
  for (const tab of [old, here, late]) tab.line.close();
});

it('while nobody can say whether old words are in already, they stay in the form and nothing goes', async () => {
  const { line } = await openPage({ now: { shopId: A }, entries: [mine(maria, { shopId: A, refused: true })] });
  await openOld();
  await user.click(button('Change it'));
  const { twice } = parts;
  parts.twice = undefined;
  await user.click(button('Save'));
  expect(page.getByText('That did not work. Please try again.')).toBeSeen();
  expect(line.send).not.toHaveBeenCalled();
  expect(page.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).toBe('Sample, Maria');
  parts.twice = twice;
  await user.click(button('Save'));
  expect(sent(line)).toHaveLength(1);
});
