// Nothing is accepted that cannot be kept, nothing crosses from one shop to another, and no wish goes out under two numbers.
import { act, render, screen as page, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RecordRow } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { Join } from '../../src/join/Join';
import { openSession, type Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { ID, maria, mine, openPage } from './open-page';
import { LATER, phone, waitingJob } from './real-line';

const user = userEvent.setup();
const words = await loadWords('en');
const [A, B] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02'];
const HASH = 'a'.repeat(64);
const row: RecordRow = { rev: 1, formId: customer.id, key: '923', rowVersion: 1, hash: HASH, copy: HASH, values: { name: 'SAMPLE, ANN', address: '1 WAY', postcode: '13010-000', state: 'SP' } };
const button = (name: string) => page.getByRole('button', { name });
const field = (name: string) => page.getByRole('textbox', { name });
const fillIn = async () => { for (const [box, text] of [['Name', 'Ann'], ['Postcode', '13010-000'], ['State', 'SP']] as const) await user.type(field(box), text); };
const search = async () => { await user.click(button('More')); await user.click(button('Find a record')); await user.keyboard('ann{Enter}'); };

it.each(['connected', 'without an address of a shop'])('a browser that keeps nothing keeps the form, says so and sends nothing: %s', async (how) => {
  const { line, session, store } = await openPage({ lasting: false, ...(how !== 'connected' && { now: { link: 'off', shop: false }, on: false }) });
  await fillIn();
  await user.click(button('Save'));
  expect(page.getByText('This browser does not let us keep anything.')).toBeSeen();
  expect(field('Name')).toHold('Ann');
  expect(line.send).not.toHaveBeenCalled();
  expect([session.mine(), session.waiting(), store.get().waiting]).toEqual([[], [], 0]);
  expect(document.body.textContent).not.toMatch(/waiting on this phone/);
});

it('what was found in one shop is gone from the page in the next one', async () => {
  const { line, store } = await openPage({ now: { shopId: A }, line: { find: vi.fn(async () => [row]) } });
  await search();
  expect(await page.findByRole('button', { name: /SAMPLE, ANN/ })).toBeSeen();
  await act(async () => store.set({ shopId: B }));
  expect(page.queryByRole('button', { name: /SAMPLE, ANN/ })).toBeNull();
  expect(line.send).not.toHaveBeenCalled();
});

it('an answer of a search that comes after the browser went to another shop shows nothing', async () => {
  let found!: (rows: RecordRow[]) => void;
  const { store } = await openPage({ now: { shopId: A }, line: { find: vi.fn(() => new Promise<RecordRow[]>((done) => { found = done; })) } });
  await search();
  await act(async () => store.set({ shopId: B }));
  await act(async () => found([row]));
  expect(page.queryByRole('button', { name: /SAMPLE, ANN/ })).toBeNull();
});

it('a form that was begun in one shop is not saved into the next one without a tap that says so', async () => {
  const { line, store } = await openPage({ now: { shopId: A } });
  await fillIn();
  await act(async () => store.set({ shopId: B }));
  await user.click(button('Save'));
  expect(line.send).not.toHaveBeenCalled();
  expect(page.getByText('These words were not written for this shop.')).toBeSeen();
  await user.click(button('Put it in the new shop'));
  await user.click(button('Save'));
  expect(line.send.mock.calls).toMatchObject([[{ kind: 'add', shopId: B, send: { name: 'ANN' } }]]);
});

it('the line gives no record of a shop that the browser has left', async () => {
  const { open, others, opened } = phone();
  const first = open();
  await first.is('busy');
  let give!: (rows: RecordRow[]) => void;
  others.find_records = () => new Promise((done) => { give = done; });
  const finding = first.line.find(customer.id, 'ann');
  await vi.waitFor(() => expect(give).toBeTruthy());
  // Another tab goes to another shop, and this one has not heard of it.
  first.session.join({ shopId: B, guestCredential: 'y'.repeat(24), endsAt: LATER });
  give([row]);
  await expect(finding).rejects.toThrow(/ended/);
  await expect(first.line.find(customer.id, 'ann')).rejects.toThrow(/ended/);
  await expect(first.line.keepMine(mine(undefined, { kind: 'edit', row: { key: '923', rowVersion: 1, seenHash: HASH } }))).rejects.toThrow(/ended/);
  expect(opened).toHaveLength(1);
  first.line.close();
});

const edit = (shopId: string): Mine => mine({ address: '2 Way' }, { kind: 'edit', shopId, taken: true, row: { key: '923', rowVersion: 1, seenHash: HASH }, was: row.values });
it.each(['the shop had it', 'the shop never got it'])('"Keep mine" after a lost answer asks about its own number, and is never sent as a second one: %s', async (how) => {
  const { open, opened, others, database, calls } = phone();
  const tab = open();
  await tab.is('busy');
  tab.session.remember(edit(opened[0]!));
  others.find_records = async () => [row];
  const answers = [() => { throw { status: 503 }; }, (id: string) => ({ ...waitingJob({ id, kind: 'edit' }) })];
  others.keep_mine = async ({ request_id }) => answers.shift()!(String(request_id));
  await expect(tab.line.keepMine(edit(opened[0]!))).rejects.toBeTruthy();
  database.read_job = async (id) => (how === 'the shop had it' ? waitingJob({ id, kind: 'edit' }) : null);
  const next = await tab.line.keepMine(edit(opened[0]!));
  const numbers = calls.filter(([name]) => name === 'keep_mine').map(([, { request_id }]) => request_id);
  expect(new Set(numbers)).toEqual(new Set([next]));
  expect(numbers).toHaveLength(how === 'the shop had it' ? 1 : 2);
  const names = calls.map(([name]) => name).filter((name) => name === 'keep_mine' || name === 'read_job');
  expect(names.slice(0, 2)).toEqual(['keep_mine', 'read_job']);
  expect(tab.now.get().answers.get(next)?.state).toBe('waiting');
  tab.line.close();
});

it('after a clear no the next try of the same wish is a new one', async () => {
  const { open, opened, others, calls } = phone();
  const tab = open();
  await tab.is('busy');
  others.find_records = async () => [row];
  others.keep_mine = async () => { throw { status: 409, code: 'WRITE_CONFLICT' }; };
  for (let i = 0; i < 2; i++) await expect(tab.line.keepMine(edit(opened[0]!))).rejects.toBeTruthy();
  const numbers = calls.filter(([name]) => name === 'keep_mine').map(([, { request_id }]) => request_id);
  expect(new Set(numbers).size).toBe(2);
  expect(calls.some(([name]) => name === 'read_job')).toBe(false);
  expect(tab.session.mine()).toEqual([]);
  tab.line.close();
});

it('a clear no to a "Keep mine" that went out before keeps the entry in the list, because the first one can still be on its way', async () => {
  const { open, opened, others, database } = phone();
  const tab = open();
  await tab.is('busy');
  others.find_records = async () => [row];
  const codes = [{ status: 503 }, { status: 409, code: 'WRITE_CONFLICT' }];
  others.keep_mine = async () => { throw codes.shift(); };
  database.read_job = async () => null;
  for (let i = 0; i < 2; i++) await expect(tab.line.keepMine(edit(opened[0]!))).rejects.toBeTruthy();
  expect(tab.session.mine()).toEqual([expect.objectContaining({ kind: 'edit', refused: true })]);
  tab.line.close();
});

it('an entry whose line this browser lost is asked about when the page comes back', async () => {
  const { open, opened, database, sentTo, calls } = phone();
  const first = open();
  await first.is('busy');
  first.session.remember(mine(undefined, { shopId: opened[0], tried: true }));
  first.line.close();
  database.read_job = async (id) => waitingJob({ id, kind: 'add' });
  const again = open();
  await vi.waitFor(() => expect(again.session.mine()[0]).toMatchObject({ id: ID, taken: true }));
  expect([calls.filter(([name]) => name === 'read_job').length, sentTo().length]).toEqual([1, 0]);
  again.line.close();
});

it('a page that died between its two notes still sends the entry, once', async () => {
  const { open, opened, sentTo } = phone();
  const first = open();
  await first.is('busy');
  first.session.remember(mine(undefined, { shopId: opened[0] }));
  first.line.close();
  const again = open();
  await vi.waitFor(() => expect(sentTo()).toEqual([{ id: ID, shopId: opened[0], kind: 'add' }]));
  again.line.close();
});

it('never sent, perhaps sent, and refused are three different words', async () => {
  const { store, session } = await openPage({ now: { shopId: A } });
  const said = (more: Partial<Mine>) => {
    session.remember(mine(maria, { shopId: A, ...more }));
    store.set({ mine: session.mine(), waiting: session.toGo(A) });
    return statusOf(store.get(), ID, words, sccv).title;
  };
  expect(said({})).toBe('1 waiting on this phone');
  // The mark is written before the request goes, so a phone that loses its line right then has sent nothing. Nobody says "Sent" before an answer.
  expect(said({ tried: true })).toBe('Checking whether it arrived');
  expect(store.get().waiting).toBe(0);
  expect(said({ refused: true })).toBe('Not typed in');
  expect(store.get().waiting).toBe(0);
  store.set({ link: 'ended' });
  expect(said({ tried: true })).toBe('Could not tell');
  expect(said({})).toBe('Not typed in');
});

it('the page of an invitation and the question before "Forget everything" tell the three apart', async () => {
  const session = openSession();
  for (const [id, more] of [['1', {}], ['2', { tried: true }], ['3', { refused: true }]] as const) session.remember(mine(maria, { id, shopId: A, ...more }));
  render(<Join words={words} invitation="an-invitation" session={session} ask={async () => { throw Error('not asked'); }} onIn={() => undefined} />);
  expect(document.querySelector('.side-unsent')).toRead('Never sent: 1. Could not tell: 1. Not typed in: 1. They stay in this browser.');
  localStorage.clear();
  await openPage({ entries: [mine(maria, { shopId: A, tried: true })], now: { shopId: A } });
  await user.click(button('Forget everything on this browser'));
  const ask = page.getByRole('group', { name: 'Forget everything here?' });
  expect(ask).toRead('Could not tell: 1');
  expect(within(ask).queryByText(/Never sent/)).toBeNull();
});
