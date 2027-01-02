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
const GONE = 'This record is not in the book any more.';
const WIDE = 'Too many records match. Type more of the name.';

/** A page with Ann's record open, and "2 Way" written in it. `row` is what the shop answers, and an error is its no. */
async function opened() {
  const book: { row?: RecordRow | Error } = { row: version(1) };
  const room = { full: false };
  const find = vi.fn(async () => { if (book.row instanceof Error) throw book.row; return book.row ? [book.row] : []; });
  const all = await openPage({ now: { shopId: SHOP, link: 'open' }, line: { find }, room });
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
  ['the record was deleted while it stands here', [GONE, 'Add another'], ({ turns }) => turns(undefined, 2)],
  ['the record was deleted, and a box needs a fix', [GONE], async ({ turns }) => { await user.clear(field('Name')); await turns(undefined, 2); }],
  ['the record was deleted after somebody else had changed it', [GONE], async ({ turns }) => { await turns(version(2, { city: 'OLINDA' }), 2); await turns(undefined, 3); expect(foot()).not.toContain('Someone changed this'); }],
  ['the record was deleted, and then the phone went offline', [GONE], async ({ store, turns }) => { await turns(undefined, 2); await act(async () => void store.set({ phone: { ...store.get().phone, offline: true } })); }],
  ['the record is gone, and its values went from here too', [GONE, 'Add another'], async (all) => { all.book.row = undefined; await loses(all); await waitFor(() => expect(foot()).toContain(GONE)); }],
  ['the record has to be read again and the phone is offline', ['Your phone is offline'], async ({ store }) => { await act(async () => void store.set({ ...hidden(store.get()), phone: { ...store.get().phone, offline: true } })); }],
  ['the record has to be read again and the page gave its line up', ['Try again'], async ({ store }) => { await act(async () => void store.set({ ...hidden(store.get()), link: 'closed' })); expect(foot()).not.toContain('This takes a moment.'); }],
  ...([['busy', 'All computers are busy.'], ['lost', 'The connection is lost.'], ['opening', 'The old computer does not answer.'], ['off', 'The old computer is not connected yet.']] as const).map(([link, says]): typeof REASONS[number] =>
    [`the record has to be read again and the line is ${link}`, [says], async ({ store }) => { await act(async () => void store.set({ ...hidden(store.get()), link })); expect(foot()).not.toContain('This takes a moment.'); }]),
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

const ASKS = 'It may be in already. Save it again?';
/** Ann's record is open with "2 Way", and Save asks if those words go again: another tab has sent the same ones meanwhile. */
async function asked(old = false) {
  for (const name of ['warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
  const all = await opened();
  const row = { key: '923', rowVersion: 1, seenHash: '1'.repeat(64) };
  const change = mine({ address: '2 Way' }, { kind: 'edit', shopId: SHOP, row, refused: true });
  all.session.remember(change);
  act(() => all.store.set({ mine: all.session.mine() }));
  await user.click(page.getAllByRole('button').find((b) => b.closest('.last'))!);
  await user.click(button('Change it'));
  all.session.mark(change.id, { kin: change.id, heirs: [OTHER] });
  const other = { ...change, refused: undefined, id: OTHER, kin: change.id, heirs: [OTHER], tried: true };
  all.session.remember(other);
  await all.turns(version(1), 2);
  if (old) await all.searches();
  await user.click(button('Save'));
  expect(foot()).toContain(ASKS);
  return { ...all, other };
}
const reads = async () => { await act(async () => undefined); if (page.queryByRole('button', { name: (n) => plain(n) === 'Load it again' })) await user.click(button('Load it again')); };

it.each([false, true])('the words may be in already, and the record changes while that question stands there: what the shop has comes first, and then the question again (after the error of a search: %s)', async (old) => {
  const all = await asked(old);
  await all.turns(version(2, { city: 'OLINDA' }), 3);
  expect(foot()).toContain('Someone changed this');
  expect(foot()).not.toContain(ASKS);
  await user.click(button('Load it again'));
  expect(foot()).not.toContain(ASKS);
  await user.click(button('Save'));
  expect(foot()).toContain(ASKS);
  expect(all.line.send).not.toHaveBeenCalled();
});

const NEWER = version(2, { address: '9 ROAD' });
it.each<[string, (all: Awaited<ReturnType<typeof asked>>) => Promise<unknown>]>([
  ['the shop tells of a newer one', ({ turns }) => turns(NEWER, 3)],
  ['the values went and came back', async (all) => { all.book.row = NEWER; await loses(all); }],
  ['it could not be read, and the next look works', async (all) => {
    all.book.row = Error('no'); await loses(all);
    await waitFor(() => expect(foot()).toContain('That did not work.'));
    all.book.row = NEWER; await user.click(button('Try again'));
  }],
  ['the shop took the entry that it asked about', async ({ store, session, other, turns }) => {
    session.mark(other.id, { taken: true }); await act(async () => void store.set({ mine: session.mine() })); await turns(NEWER, 3);
  }],
  ['that entry ends as a conflict', async ({ hear, turns }) => {
    await hear({ t: 'job', headRev: 2, id: OTHER, kind: 'edit', state: 'conflict', stateVersion: 3 }); await turns(NEWER, 3);
  }],
])('somebody else changed the same box while "Save it again?" stood there, and %s: the question is over, both values stand there, and nothing went', async (_, make) => {
  const all = await asked();
  await make(all);
  await waitFor(() => expect(foot()).toContain('Someone changed this'));
  await reads();
  for (const words of ['Someone changed this', '9 ROAD', '2 Way']) expect(foot()).toContain(words);
  expect(foot()).not.toContain(ASKS);
  expect(page.queryByRole('button', { name: /Save it again/ })).toBeNull();
  expect(all.line.send).not.toHaveBeenCalled();
}, 15000);

it('the same record comes back as it was, so the question about it still stands', async () => {
  const all = await asked();
  await loses(all);
  await waitFor(() => expect(foot()).toContain(ASKS));
  expect(all.line.send).not.toHaveBeenCalled();
});

it('the open record is too large to be read, and that stands only above its own form, not under another entry', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const all = await opened();
  all.session.remember(mine({ name: 'BOB' }, { shopId: SHOP, tried: true, taken: true }));
  act(() => all.store.set({ mine: all.session.mine() }));
  await all.turns(new Refused('findLarge'), 2);
  await waitFor(() => expect(foot()).toContain(LARGE));
  await user.click(page.getAllByRole('button').find((b) => b.closest('.last'))!);
  expect(foot()).not.toContain(LARGE);
  await waitFor(() => expect(plain(document.querySelector('.ph [role=status]')!.textContent ?? '')).not.toContain(LARGE), { timeout: 3000 });
});

it('both values of a box stand there, and an error that comes later stands under them', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const all = await opened();
  await all.turns(version(2, { address: '9 ROAD' }), 2);
  await user.click(button('Load it again'));
  await all.searches();
  for (const words of ['Someone changed this', '9 ROAD', '2 Way', WIDE]) expect(foot()).toContain(words);
});

const box = (name: string) => (field(name) as HTMLInputElement).value;
it('the record was deleted while somebody writes in it: what stands in the boxes stays, and only their own step makes it a new entry', async () => {
  const all = await opened();
  const boxes = () => page.getAllByRole('textbox').map((b) => (b as HTMLInputElement).value);
  const [before, at] = [boxes(), document.activeElement];
  expect(before).toContain('2 Way');
  await all.turns(undefined, 2);
  expect(foot()).toContain(GONE);
  expect(boxes()).toEqual(before);
  expect(document.activeElement).toBe(at);
  // They may write on, and that is no answer to it either.
  await write('City', 'Olinda');
  await user.click(button('Save'));
  expect(foot()).toContain(GONE);
  expect(all.line.send).not.toHaveBeenCalled();
  await user.click(button('Add another'));
  expect(foot()).not.toContain(GONE);
  expect([box('Name'), box('Address'), box('City')]).toEqual(['SAMPLE, ANN', '2 Way', 'Olinda']);
  expect(all.line.send).not.toHaveBeenCalled();
  await user.click(button('Save'));
  const sent = all.line.send.mock.calls.at(-1)![0];
  expect(sent).toMatchObject({ kind: 'add', send: { name: 'SAMPLE, ANN', address: '2 WAY', city: 'OLINDA' } });
  expect(sent.row).toBeUndefined();
});

it('nothing was written yet, and the record was deleted: the person sees it at once, and not only after Save', async () => {
  const all = await opened();
  await write('Address', '1 WAY');
  await all.turns(undefined, 2);
  expect(foot()).toContain(GONE);
  expect(box('Name')).toBe('SAMPLE, ANN');
});

it.each<[string, RecordRow, string[], number]>([
  ['as it was', version(1), [], 1],
  ['under a newer version, with the same words', version(2), ['Someone changed this', 'Load it again'], 2],
  ['under a newer version, with other words in the same box', version(3, { address: '9 ROAD' }), ['Someone changed this', 'Load it again'], 3],
])('the record was deleted and is back %s: that sentence goes, what was typed stays, and Save changes the record', async (_, back, says, rowVersion) => {
  const all = await opened();
  await all.turns(undefined, 2);
  expect(foot()).toContain(GONE);
  await all.turns(back, 3);
  expect(foot()).not.toContain(GONE);
  for (const words of says) expect(foot()).toContain(words);
  expect(box('Address')).toBe('2 Way');
  if (says.length) await user.click(button('Load it again'));
  expect(box('Address')).toBe('2 Way');
  await user.click(button('Save'));
  expect(all.line.send.mock.calls.at(-1)![0]).toMatchObject({ kind: 'edit', row: { key: '923', rowVersion }, send: { address: '2 WAY' } });
});

it('the record was deleted while "Save it again?" stands there: that question waits, and a new entry is asked about again', async () => {
  const all = await asked();
  await all.turns(undefined, 3);
  expect(foot()).toContain(GONE);
  expect(foot()).not.toContain(ASKS);
  expect(page.queryByRole('button', { name: /Save it again/ })).toBeNull();
  await user.click(button('Save'));
  expect(all.line.send).not.toHaveBeenCalled();
  await user.click(button('Add another'));
  await user.click(button('Save'));
  expect(foot()).toContain(ASKS);
  expect(all.line.send).not.toHaveBeenCalled();
});
