// Old words go into the book again only after a question that says there may be two, and what a closed tab left goes on in an open one.
import { screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { parts } from '../../src/app/parts';
import type { Mine } from '../../src/session';
import { ID, maria, mine, openPage } from './open-page';
import { phone, waitingJob, settle } from './real-line';
import { ripe } from './ripe';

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
  await user.click(await ripe('Save it again'));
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
  if (asks) await user.click(await ripe('Save it again'));
  expect(sent(line)).toMatchObject([{ shopId: B, kind: 'add' }]);
  expect(sent(line)[0]!.id).not.toBe(ID);
});

it('the same words under a new number: what was known of the old number is not known of the new one', async () => {
  // The shop has it again, as an answer says it.
  const read = vi.fn(async () => { session.mark(ID, { gone: undefined }); return true; });
  const { line, session } = await openPage({ now: { shopId: A }, line: { read }, entries: [mine(maria, { shopId: A, tried: true, taken: true, gone: true, had: true, heard: { version: 4, state: 'saved' }, noted: 'missing' })] });
  await openOld();
  await user.click(await ripe('Try again'));
  await user.click(await ripe('Save it again'));
  const [next] = sent(line);
  expect(next!.id).not.toBe(ID);
  for (const word of ['tried', 'taken', 'gone', 'had', 'heard', 'noted'] as const) expect(next![word], word).toBeUndefined();
  expect(session.mine().find((e) => e.id === ID)).toMatchObject({ taken: true, had: true });
  expect(session.toGo(A)).toBe(1);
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
  await user.click(await ripe('Save it again'));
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
  // The next look sends nothing more. Only the right to see the values is asked about, because there is no line here.
  await settle();
  const before = calls.map(([name]) => name);
  await stays.look();
  expect(calls.map(([name]) => name).slice(before.length).filter((name) => name !== 'read_job')).toEqual([]);
  expect(calls.length).toBeLessThanOrEqual(before.length + 1);
  stays.line.close();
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
