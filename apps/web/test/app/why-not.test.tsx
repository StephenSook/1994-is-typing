// Each reason for which Save takes nothing, with a sentence for it above the button. An old error never stands in front of it.
import { act, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { RecordRow } from '@1994/contract';
import { hidden } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { Refused } from '../../src/app/preview';
import { plain } from '../look/see';
import { mine, openPage } from './open-page';

const user = userEvent.setup();
const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const OTHER = '7d1c5f1e-3a21-4c8e-9b63-1f0a2b3c4d5e';
const field = (name: string) => page.getByRole('textbox', { name });
const button = (name: string) => page.getByRole('button', { name: (n) => plain(n) === name });
const foot = () => plain(document.querySelector('.ph-foot')!.textContent ?? '');
const ann = { name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE', postcode: '50010-000', state: 'PE' };
const version = (rowVersion: number, values: Record<string, string> = {}): RecordRow => ({ rev: rowVersion, formId: customer.id, key: '923', rowVersion, hash: String(rowVersion).repeat(64), copy: 'c'.repeat(64), values: { ...ann, ...values } });
const write = async (name: string, text: string) => { await user.clear(field(name)); await user.type(field(name), text); };
const LARGE = 'This record is too large to show here.';
const WIDE = 'Too many records match. Type more of the name.';

/** A page with Ann's record open, and "2 Way" written in it. `row` is what the shop answers, and an error is its no. */
async function opened() {
  const book: { row?: RecordRow | Error } = { row: version(1) };
  const room = { full: false };
  const find = vi.fn(async () => { if (book.row instanceof Error) throw book.row; return book.row ? [book.row] : []; });
  const all = await openPage({ now: { shopId: SHOP }, line: { find }, room });
  await user.click(button('More'));
  await user.click(button('Find a record'));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  await write('Address', '2 Way');
  const turns = async (row: RecordRow | Error | undefined, headRev: number) => {
    const asked = find.mock.calls.length;
    book.row = row;
    await all.hear({ t: 'snapshot', headRev, eventNo: headRev, rightsVersion: 1, power: 'on', paused: false, jobs: [] });
    await waitFor(() => expect(find.mock.calls.length).toBeGreaterThan(asked));
    await act(async () => undefined);
  };
  /** The person searches for something else, and the shop says that too many match. That error has nothing to do with Save. */
  const searches = async () => {
    const { row } = book;
    book.row = new Refused('findWide');
    if (!page.queryByRole('searchbox')) { if (!page.queryByRole('button', { name: /Find a record/ })) await user.click(button('More')); await user.click(button('Find a record')); }
    await user.type(page.getByRole('searchbox'), 'a{Enter}');
    await waitFor(() => expect(foot()).toContain(WIDE));
    book.row = row;
  };
  return { ...all, turns, book, find, room, searches };
}
type Opened = Awaited<ReturnType<typeof opened>>;
/** The values of the shop went and may be shown again, so the record is read once more. */
const loses = async ({ store, turns, book }: Opened) => { await act(async () => void store.set(hidden(store.get()))); await act(async () => void store.set({ valuesShown: true })); await turns(book.row, 30); };

it('the open record could not be read, and the next try works and finds another version: that error is over, and the person sees what to do', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { turns, line, book } = await opened();
  await turns(new Refused('findLarge'), 2);
  await waitFor(() => expect(foot()).toContain(LARGE));
  book.row = version(2, { address: '9 ROAD' });
  await waitFor(() => expect(foot()).toContain('Someone changed this'), { timeout: 8000 });
  expect(foot()).not.toContain(LARGE);
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  await user.click(button('Load it again'));
  // Both values stand there before anything goes.
  expect(foot()).toContain('9 ROAD');
  expect(foot()).toContain('2 Way');
  await user.click(button('Save'));
  expect(line.send.mock.calls.at(-1)![0]).toMatchObject({ kind: 'edit', row: { rowVersion: 2 }, send: { address: '2 WAY' } });
}, 15000);

/** `says` = the sentence, and the button that helps. */
const REASONS: [what: string, says: string[], make: (all: Opened) => Promise<unknown>][] = [
  ['nothing is changed', ['Nothing is changed yet.'], () => write('Address', '1 WAY')],
  ['a box needs a fix', ['Name'], async () => { await user.clear(field('Name')); }],
  ['somebody else changed the record', ['Someone changed this', 'Load it again'], ({ turns }) => turns(version(2, { city: 'OLINDA' }), 2)],
  ['the person looked, and then took what the shop has', ['Nothing is changed yet.'], async ({ turns }) => { await turns(version(2, { address: '9 ROAD' }), 2); await user.click(button('Load it again')); await write('Address', '9 ROAD'); }],
  ['the record is being read again', ['This takes a moment.'], async (all) => { all.find.mockImplementation(() => new Promise(() => undefined)); await loses(all); }],
  ['the record could not be read again', ['That did not work.', 'Try again'], async (all) => { all.book.row = Error('no'); await loses(all); await waitFor(() => expect(foot()).toContain('That did not work.')); }],
  ['the record is too large to be read again', [LARGE, 'Try again'], async (all) => { all.book.row = new Refused('findLarge'); await loses(all); await waitFor(() => expect(foot()).toContain(LARGE)); }],
  ['the record is gone', ['Nothing found.'], async (all) => { all.book.row = undefined; await loses(all); await waitFor(() => expect(foot()).toContain('Nothing found.')); }],
  ['the record has to be read again and the phone is offline', ['Your phone is offline'], async ({ store }) => { await act(async () => void store.set({ ...hidden(store.get()), phone: { ...store.get().phone, offline: true } })); }],
  ['the record has to be read again and the page gave its line up', ['Try again'], async ({ store }) => { await act(async () => void store.set({ ...hidden(store.get()), link: 'closed' })); expect(foot()).not.toContain('This takes a moment.'); }],
  ['the words are for another shop', ['These words were not written for this shop.'], ({ store }) => act(async () => void store.set({ shopId: OTHER }))],
  ['this phone has no room', ['This phone has no room to keep it.'], async ({ room }) => { room.full = true; }],
];
it.each(REASONS.flatMap(([what, says, make]) => [false, true].map((old) => [what, old, says, make] as const)))('Save takes nothing and the page says why: %s (after the error of a search: %s)', async (_, old, says, make) => {
  for (const name of ['warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
  const all = await opened();
  if (old) await all.searches();
  await make(all);
  await user.click(button('Save'));
  expect(all.line.send).not.toHaveBeenCalled();
  const seen = says[0] === 'Name' ? plain(document.querySelector('[data-field="name"] .row-problem')?.textContent ?? '') : foot();
  for (const words of says) expect(seen).toContain(words === 'Name' ? '.' : words);
  // Who only listens hears it too.
  if (says[0] !== 'Name') await waitFor(() => expect(plain(document.querySelector('.ph [role=status]')!.textContent ?? '')).toContain(says[0] === 'Try again' ? '' : says[0]!), { timeout: 3000 });
});

it.each([false, true])('the words may be in already, and the record changes while that question stands there: what the shop has comes first, and then the question again (after the error of a search: %s)', async (old) => {
  for (const name of ['warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
  const ASKS = 'It may be in already. Save it again?';
  const all = await opened();
  const row = { key: '923', rowVersion: 1, seenHash: '1'.repeat(64) };
  const change = mine({ address: '2 Way' }, { kind: 'edit', shopId: SHOP, row, refused: true });
  all.session.remember(change);
  act(() => all.store.set({ mine: all.session.mine() }));
  await user.click(page.getAllByRole('button').find((b) => b.closest('.last'))!);
  await user.click(button('Change it'));
  // Another tab saved the same words meanwhile.
  all.session.mark(change.id, { kin: change.id, heirs: [OTHER] });
  all.session.remember({ ...change, refused: undefined, id: OTHER, kin: change.id, heirs: [OTHER], tried: true });
  await all.turns(version(1), 2);
  if (old) await all.searches();
  await user.click(button('Save'));
  expect(foot()).toContain(ASKS);
  await all.turns(version(2, { city: 'OLINDA' }), 3);
  expect(foot()).toContain('Someone changed this');
  expect(foot()).not.toContain(ASKS);
  await user.click(button('Load it again'));
  await user.click(button('Save'));
  expect(foot()).toContain(ASKS);
  expect(all.line.send).not.toHaveBeenCalled();
});

it('both values of a box stand there, and an error that comes later stands under them', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const all = await opened();
  await all.turns(version(2, { address: '9 ROAD' }), 2);
  await user.click(button('Load it again'));
  await all.searches();
  for (const words of ['Someone changed this', '9 ROAD', '2 Way', WIDE]) expect(foot()).toContain(words);
});
