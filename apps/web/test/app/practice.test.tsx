// The page with the copy of the program in this browser. The copy itself is a stand-in that speaks the contract;
// the real one runs in real browsers in test/local/browser.mjs and tests/e2e.
import { act, screen as page, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LiveEvent, type ReceiptView } from '@1994/contract';
import type { Now } from '../../src/app/now';
import { openPracticeLine } from '../../src/app/practiceLine';
import { customer } from '../../src/app/programs/sccv';
import { fieldsFor } from '../../src/app/reader';
import type { Practise } from '../../src/app/useLine';
import { offersPractice } from '../../src/desk/whatNow';
import { screen, snapshot } from '../../src/draft-assets/recorded';
import type { openPractice, Practice } from '../../src/local';
import { approve, BOXES, forPractice, map } from '../../src/local/sccv';
import { check } from '../../src/phone/rules';
import { plain } from '../look/see';
import { ripe } from './ripe';
import { openPage } from './open-page';

const user = userEvent.setup();
const SHOP = '7d1c5f1e-3a21-4c8e-9b63-1f0a2b3c4d5e';
const button = (name: string) => page.getByRole('button', { name: (n) => plain(n) === name });
const field = (name: string) => page.getByRole('textbox', { name });
const foot = () => document.querySelector<HTMLElement>('.ph-foot')!;
/** Name and postcode. The state is a list in the copy, so it comes after the start. */
const write = async () => { await user.type(field('Name'), 'Ann'); await user.type(field('Postcode'), '13010-000'); };
const START = 'Start practice, 1 MB';

/** Stands where the engine is. The test says what becomes of each entry. */
function standIn() {
  const kept = new Set<string>();
  const saved: { id: string; values: Record<string, string> }[] = [];
  let tell: (event: Record<string, unknown>) => void = () => undefined;
  let seq = 0;
  let version = 0;
  const calls = { cleared: 0, closed: 0, cut: 0, checked: 0, chosen: [] as [book: string, question: string][] };
  /** Another tab threw the book away. This one hears of it only when it looks. */
  const book = { gone: false, question: undefined as ReturnType<Practice['question']> };
  let back: () => void = () => undefined;
  const open = vi.fn(async ({ onEvent, onGone }: Parameters<typeof openPractice>[0]) => {
    seq = 0;
    tell = (event) => onEvent(LiveEvent.parse({ ...event, shopId: SHOP, fence: 1, seq: ++seq }));
    tell(snapshot());
    tell(screen('main-menu'));
    return {
      shopId: SHOP, stored: () => new Set(kept), look: vi.fn(), check: async () => { calls.checked++; if (book.gone) onGone?.('open_elsewhere'); }, cut: () => new Promise<void>((done) => { calls.cut++; back = done; }), records: () => [], question: () => book.question, lost: () => new Map(), choose: async (...answer: [string, string]) => { calls.chosen.push(answer); }, clear: vi.fn(), close: () => { calls.closed++; },
      files: () => [['CVBCLIEN.DBF', new Uint8Array([3, 126])], ['CVICLI1.NTX', new Uint8Array([6])]],
      save: async (values: Record<string, string>, id: string) => {
        saved.push({ id, values });
        tell({ t: 'job', id, kind: 'add', state: 'waiting', stateVersion: ++version, headRev: 1, queuePosition: 0 });
        return { id };
      },
    } as unknown as Practice;
  });
  const receipt = (id: string, values: Record<string, string>): ReceiptView => ({
    jobId: id, place: 'practice', kind: 'add', rev: 2, device: 'This browser', file: 'CVBCLIEN.DBF', changedRowKey: '23', rowsBefore: 22, rowsAfter: 23, ms: 1, hidden: [],
    // The program picks the number, and the copy puts the group in.
    fields: [{ key: 'code', shown: '23', found: '23' }, ...Object.entries({ ...values, group: 'N' }).map(([key, asked]) => ({ key, asked, shown: asked, found: asked }))],
  });
  return {
    open, saved, kept, calls, book,
    tell: (event: Record<string, unknown>) => act(async () => tell(event)),
    /** As the engine tells it: the whole state again, with the entry back in the line. */
    power: (power: 'stopped' | 'starting' | 'on') => act(async () => {
      const { id } = saved.at(-1)!;
      version++;
      tell({ ...snapshot([{ id, kind: 'add', state: 'waiting', stateVersion: version, queuePosition: 0 }]), eventNo: version, power });
      if (power === 'on') back();
    }),
    clear: async () => { calls.cleared++; kept.clear(); },
    say: (state: string, more: Record<string, unknown> = {}) => act(async () => {
      const { id, values } = saved.at(-1)!;
      if (state === 'saved' && more.stored !== false) kept.add(id);
      const { stored: _stored, ...rest } = more;
      tell({ t: 'job', id, kind: 'add', state, stateVersion: ++version, headRev: state === 'saved' ? 2 : 1, ...(state === 'saved' && { receipt: receipt(id, values) }), ...rest });
    }),
  };
}

const off: Partial<Now> = { link: 'off', shop: false };
async function openOff(engine = standIn(), more: Parameters<typeof openPage>[0] = {}) {
  const practise = vi.fn<Practise>((options) => openPracticeLine({ ...options, open: engine.open, clear: engine.clear }));
  const all = await openPage({ now: off, connected: false, on: false, practise, ...more });
  /** The copy runs, and its first picture is on the glass. */
  const started = () => waitFor(() => expect(all.store.get()).toMatchObject({ practice: 'open', link: 'open' }));
  return { ...all, engine, practise, started };
}


describe('the offer', () => {
  it('says first that there is no computer, then what runs here and how much it loads, and starts nothing before a tap', async () => {
    const { practise } = await openOff();
    const offer = document.querySelector<HTMLElement>('.offer')!;
    expect(within(offer).getByRole('heading')).toRead('The old computer is not connected yet.');
    expect(offer).toRead('No shop gets what you type.');
    expect(within(offer).getAllByRole('link').map((a) => a.textContent)).toEqual(['GPL-3.0', 'source', 'GPL-2.0', 'source']);
    expect(practise).not.toHaveBeenCalled();
    await user.click(button(START));
    expect(practise).toHaveBeenCalledOnce();
    expect(practise.mock.calls[0]![0].newBook).toBe(false);
  });

  it.each<[string, Partial<Now>, number | undefined, boolean]>([
    ['no address in this build', { link: 'off' }, undefined, true],
    ['the door says that all are taken', { link: 'busy' }, undefined, true],
    ['the door says that the service is off', { link: 'closed' }, undefined, true],
    ['lost a moment ago', { link: 'lost' }, 5, false],
    ['lost for a while', { link: 'lost' }, 20, true],
    ['asked a moment ago', { link: 'opening' }, 11, false],
    ['asked, and it says nothing', { link: 'opening' }, 12, true],
    ['it runs', { link: 'open' }, undefined, false],
  ])('%s', (_name, now, seconds, offered) => {
    expect(offersPractice(now as Now, seconds)).toBe(offered);
  });

  it('a damaged book is only thrown away by its own button', async () => {
    const engine = standIn();
    engine.open.mockRejectedValueOnce(Object.assign(Error('damaged'), { why: 'damaged' }));
    const { practise, started } = await openOff(engine);
    await user.click(button(START));
    expect(await page.findByText(/Your practice book is damaged/)).toRead('Your old practice entries are thrown away.');
    expect(engine.calls.cleared).toBe(0);
    await user.click(await ripe('Start a new book'));
    expect(practise.mock.calls[1]![0].newBook).toBe(true);
    await started();
    expect(engine.calls.cleared).toBe(1);
  });
});

describe('the page while the copy runs', () => {
  it('somebody who wrote nothing yet sees the example and its answer', async () => {
    const { engine, session, started } = await openOff();
    // This visitor saw no example yet.
    session.keepSample('');
    await user.click(button(START));
    await started();
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('typing');
    await engine.tell({ t: 'box', jobId: engine.saved[0]!.id, key: 'name', phase: 'started' });
    await engine.say('saved');
    expect(foot()).toRead('Saved in this browser');
  });

  it('amplify_down: one entry goes in, and it is never called plain Saved', async () => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    expect(field('Name'), 'the words of the person are still there').toHold('Ann');
    expect(document.querySelector('.ph-head')).toRead('Practice copy in your browser');
    await user.click(button('Save'));
    // The copy asks for the state, and has a fixed list for it.
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    expect(engine.saved[0]!.values).toEqual({ name: 'ANN', address: '', city: '', postcode: '13010000', state: 'SP', phone: '', rg: '', cic: '', birthday: '' });
    expect(foot()).toRead('Waiting');
    await engine.say('typing');
    expect(foot()).toRead('1994 is typing');
    await engine.say('checking');
    await engine.say('saved');
    expect(foot()).toRead('Saved in this browser');
    expect(foot()).toRead('Practice copy. No shop has it.');
    // Not on the phone, and not in any window of the desk.
    await user.click(button('Windows'));
    await user.click(page.getByRole('menuitem', { name: 'The line' }));
    expect(page.getByRole('region', { name: 'The line' })).toRead('AnnSaved in this browser');
    expect(page.queryAllByText((_, el) => plain(el?.textContent ?? '') === 'Saved')).toEqual([]);
    await user.click(button('Receipt'));
    expect(foot()).toRead('Row count matches');
    // The box that nobody is asked for is in the proof too, with its name and not with its key.
    expect(within(foot()).getByText('Savings group')).toBeSeen();
    expect(within(foot()).getByRole('link', { name: 'How do you know?' })).toHaveProperty('pathname', '/proof/');
  });

  it('says nothing good about a receipt that the browser did not keep', async () => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('saved', { stored: false });
    expect(document.body.textContent).not.toMatch(/Saved/);
  });

  it('storage_full_is_not_saved: it says why, and a new book makes room and keeps the words', async () => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('set_aside', { reason: 'storage_full' });
    expect(foot()).toRead('This browser has no room to keep it.');
    expect(foot().textContent).not.toMatch(/We stopped trying|Saved/);
    expect(page.queryByRole('button', { name: 'Try again' })).toBeNull();
    await user.click(await ripe('Start a new book'));
    await waitFor(() => expect(engine.calls.cleared).toBe(1));
    expect(field('Name')).toHold('Ann');
    expect(document.querySelector('.last'), 'the old entries are gone with their book').toBeNull();
  });

  it.each([
    ['the other tab says so', () => window.dispatchEvent(new StorageEvent('storage', { key: '1994:practice:set:book', newValue: '"x"' }))],
    ['somebody comes back to this tab', () => document.dispatchEvent(new Event('visibilitychange'))],
  ])('a tab whose book was thrown away in another tab says Saved no longer: %s', async (_, hears) => {
    const { engine, started, store } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('saved');
    expect(foot()).toRead('Saved in this browser');
    await act(async () => { hears(); });
    expect(foot(), 'the book is still there').toRead('Saved in this browser');
    engine.book.gone = true;
    await act(async () => { hears(); });
    expect(foot().textContent).not.toMatch(/Saved/);
    expect(store.get()).toMatchObject({ practice: 'open_elsewhere', phone: { mode: 'cloud' }, stored: undefined, page: null });
    expect(document.querySelector('.offer')).toRead('It is open in another tab.');
    // It has left that book, so it asks no more.
    const { checked } = engine.calls;
    await act(async () => { hears(); });
    expect(engine.calls.checked).toBe(checked);
  });

  it('a new book tells the other tabs, each time with another word', async () => {
    const engine = standIn();
    engine.open.mockRejectedValueOnce(Object.assign(Error('damaged'), { why: 'damaged' }));
    const { session, started } = await openOff(engine);
    await user.click(button(START));
    expect(session.practice().setting('book')).toBeNull();
    await user.click(await ripe('Start a new book'));
    await started();
    expect(session.practice().setting('book')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('"Try again" in the practice copy keeps the number, so no entry can get in twice', async () => {
    const { engine, started, store } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('set_aside', { reason: 'storage_closed' });
    await user.click(await ripe('Try again'));
    await waitFor(() => expect(engine.saved).toHaveLength(2));
    expect(engine.saved[1]).toEqual(engine.saved[0]);
    expect(store.get().mine).toHaveLength(1);
  });

  it.each([['Keep it', 'found'], ['Put it back', 'last']] as const)('the copy found something that it did not type, and both books wait for a person: %s', async (answer, book) => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    engine.book.question = { number: 'q1', id: engine.saved[0]!.id, files: [], usable: true };
    await engine.say('unsure', { reason: 'somebody_else' });
    expect(foot()).toRead('Could not tell');
    for (const words of ['Put this copy back?', 'The files hold changes that we did not type. If you put the copy back, they are gone.']) expect(foot()).toRead(words);
    expect(foot()).not.toRead('Is it there?');
    expect(foot()).not.toRead('Saved in this browser');
    // No other way out is offered here. "It is not there" would be a guess.
    expect(within(foot()).getAllByRole('button').map((b) => plain(b.textContent!))).toEqual(['Keep it', 'Put it back']);
    await user.click(await ripe(answer));
    await waitFor(() => expect(engine.calls.chosen).toEqual([[book, 'q1', []]]));
    expect(engine.saved).toHaveLength(1);
    engine.book.question = undefined;
    await engine.say('unsure', { reason: 'may_be_there' });
    expect(foot()).toRead('Please look at the screen. Is it there?');
  });

  it('the entry that the copy asks with comes up by itself, but never over words that somebody writes', async () => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('set_aside', { reason: 'storage_closed' });
    await engine.say('waiting', { queuePosition: 0 });
    await user.click(button('Add another'));
    await user.type(field('Name'), 'Bea');
    engine.book.question = { number: 'q1', id: engine.saved[0]!.id, files: [], usable: true };
    await engine.say('unsure', { reason: 'somebody_else' });
    expect(field('Name')).toHold('Bea');
    expect(foot()).not.toRead('Could not tell');
    await user.clear(field('Name'));
    expect(foot()).toRead('Could not tell');
  });

  it.each([['the disk cannot be used', { files: [], usable: false }, 'Put it back'], ['nobody could look', { usable: false }, 'Try again']] as const)('%s: one button, and it goes back to the last good book', async (_, found, name) => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    engine.book.question = { number: 'q1', id: engine.saved[0]!.id, ...found, files: 'files' in found ? [] : undefined };
    await engine.say('unsure', { reason: 'computer_lost' });
    expect(within(foot()).getAllByRole('button').map((b) => plain(b.textContent!))).toEqual([name]);
    await user.click(await ripe(name));
    await waitFor(() => expect(engine.calls.chosen).toEqual([['last', 'q1', []]]));
  });

  it('an entry that could not be written down at first goes in under its own number when it can', async () => {
    const engine = standIn();
    let shut = true;
    const real = engine.open.getMockImplementation()!;
    engine.open.mockImplementation(async (options) => {
      const practice = await real(options);
      return { ...practice, save: (...tap) => (shut ? Promise.reject(Object.assign(Error('closed'), { why: 'closed' })) : practice.save(...tap)) };
    });
    const { started, store, session } = await openOff(engine);
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(store.get().practice).toBe('closed'));
    shut = false;
    await user.click(await ripe('Try again'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    expect(session.practice().waiting(), 'nothing is left that a reload would send once more').toEqual([]);
    expect(engine.saved[0]!.id).toBe(session.practice().mine()[0]!.id);
    expect(store.get().practice).toBe('open');
  });

  it('an entry that this browser cannot remember is not typed, and the next one is never shown with its receipt', async () => {
    const room = { full: false };
    const { engine, started, session } = await openOff(standIn(), { room });
    await user.type(field('Name'), 'ANA');
    await user.type(field('Postcode'), '13010-000');
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    room.full = true;
    await user.click(button('Save'));
    expect(engine.saved).toEqual([]);
    expect(foot()).toRead('This phone has no room to keep it.');
    expect(field('Name')).toHold('ANA');
    room.full = false;
    await user.clear(field('Name'));
    await user.type(field('Name'), 'BEA');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved.map((e) => e.values.name)).toEqual(['BEA']));
    await engine.say('saved');
    expect(foot()).toRead('Saved in this browser');
    expect(session.practice().mine()).toHaveLength(1);
  });

  it('a receipt with the same number and other words is not the receipt of this entry', async () => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    engine.saved[0]!.values = { ...engine.saved[0]!.values, name: 'BEA' };
    await engine.say('saved');
    expect(foot().textContent).not.toMatch(/Saved/);
    expect(foot()).toRead('Could not tell');
  });

  it('shows one marked example, once in this browser', async () => {
    const { engine, session } = await openOff();
    await user.click(button(START));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    expect(engine.saved[0]!.values.name).toBe('SAMPLE, MARIA');
    expect(session.practice().sample()).toBe(engine.saved[0]!.id);
    expect(session.practice().mine()[0]).toMatchObject({ sample: true, shopId: SHOP });
  });

  it('the power of the copy can be cut, and the page says what is true meanwhile', async () => {
    const { engine, store, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('typing');
    await user.click(button('Desk'));
    await user.click(page.getByRole('menuitem', { name: 'Power' }));
    await user.click(await ripe('Cut it'));
    expect(engine.calls.cut).toBe(1);
    await engine.power('stopped');
    expect(foot()).toRead('Power is off');
    expect(document.querySelector('.win-cat')).not.toBeNull();
    await user.click(button('Desk'));
    expect(page.queryByRole('menuitem', { name: 'Power' }), 'what is off cannot be cut').toBeNull();
    await user.keyboard('{Escape}');
    await engine.power('starting');
    expect(foot()).toRead('Starting the old computer');
    await engine.power('on');
    await waitFor(() => expect(store.get().cut).toBe('ready'));
    await engine.say('typing');
    await engine.say('saved');
    expect(foot()).toRead('Saved in this browser');
  });

  it('offers nothing that the copy cannot do', async () => {
    const { engine, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    await engine.say('saved');
    expect(page.queryByRole('button', { name: 'Undo' })).toBeNull();
    await user.click(button('Add another'));
    await user.click(button('More'));
    expect(page.queryByRole('button', { name: 'Find a record' })).toBeNull();
    expect(page.queryByRole('button', { name: 'Paste a message' })).not.toBeNull();
  });
});

describe('the shop and the practice copy never mix', () => {
  it('an entry for the shop stays on the phone for the shop, and its words are in the form again', async () => {
    const { engine, session, started } = await openOff();
    await write();
    await user.type(field('State'), 'sp');
    await user.click(button('Save'));
    const [forShop] = session.waiting();
    expect(foot()).toRead('The old computer is not connected yet.');
    await user.click(button(START));
    await started();
    expect(field('Name')).toHold('Ann');
    expect(engine.saved, 'nothing goes in without a tap on Save').toEqual([]);
    expect(session.waiting()).toEqual([forShop]);
    expect(session.practice().waiting()).toEqual([]);
  });

  it('an open change of a record of the shop is no change in the practice book: the words of the person become a new entry there, and nothing of the record', async () => {
    const row = { rev: 1, formId: customer.id, key: '923', rowVersion: 1, hash: 'a'.repeat(64), copy: 'a'.repeat(64), values: { name: 'SAMPLE, ANN', city: 'RECIFE', postcode: '50010-000', state: 'PE' } };
    const engine = standIn();
    // The offer stands on the page when the shop cannot be reached for a while.
    const { store, started, session } = await openOff(engine, { connected: true, now: { link: 'open', shopId: SHOP }, line: { find: vi.fn(async () => [row]) } });
    await user.click(button('More'));
    await user.click(button('Find a record'));
    await user.keyboard('ann{Enter}');
    await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
    await user.type(field('Address'), '2 Way');
    await act(async () => store.set({ link: 'busy' }));
    await user.click(button(START));
    await started();
    expect(page.queryByRole('heading', { name: 'Change a record' })).toBeNull();
    expect([field('Name'), field('Address')].map((box) => (box as HTMLInputElement).value)).toEqual(['', '2 Way']);
    await user.type(field('Name'), 'Bea');
    await user.type(field('Postcode'), '13010-000');
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    expect(engine.saved[0]!.values).toMatchObject({ name: 'BEA', address: '2 WAY' });
    expect(JSON.stringify(engine.saved[0]!.values)).not.toMatch(/SAMPLE|RECIFE/);
    expect(session.practice().mine()[0]).toMatchObject({ kind: 'add' });
  });

  it('a copy that does not start gives the open record back: Save changes that customer and makes no second one', async () => {
    const row = { rev: 1, formId: customer.id, key: '923', rowVersion: 1, hash: 'a'.repeat(64), copy: 'a'.repeat(64), values: { name: 'SAMPLE, ANN', city: 'RECIFE', postcode: '50010-000', state: 'PE' } };
    const engine = standIn();
    engine.open.mockRejectedValueOnce(Error('This browser cannot run it'));
    const { store, line, hear } = await openOff(engine, { connected: true, now: { link: 'open', shopId: SHOP }, line: { find: vi.fn(async () => [row]) } });
    await user.click(button('More'));
    await user.click(button('Find a record'));
    await user.keyboard('ann{Enter}');
    await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
    await user.type(field('Address'), '2 Way');
    await act(async () => store.set({ link: 'busy' }));
    vi.spyOn(console, 'warn').mockImplementationOnce(() => undefined);
    await user.click(button(START));
    await waitFor(() => expect(store.get().practice).toBe('broken'));
    await act(async () => store.set({ link: 'open', shopId: SHOP }));
    await hear(snapshot());
    await waitFor(() => expect(field('Name')).toHold('SAMPLE, ANN'));
    expect(field('Address')).toHold('2 Way');
    expect(page.getByRole('heading', { name: 'Change a record' })).toBeSeen();
    await user.click(button('Save'));
    expect(line.send.mock.calls.at(-1)![0]).toMatchObject({ kind: 'edit', shopId: SHOP, send: { address: '2 WAY' }, row: { key: '923', rowVersion: 1, seenHash: row.hash } });
  });

  it('a late answer of the cloud does not write into the copy', async () => {
    let cloud: Parameters<NonNullable<Parameters<typeof openPage>[0]>['connect'] & object>[0] | undefined;
    const close = vi.fn();
    const { store, started } = await openOff(standIn(), {
      now: { link: 'busy', shop: false }, connected: true,
      connect: async (options) => { cloud = options; return { close } as never; },
    });
    await user.click(button(START));
    await started();
    expect(close).toHaveBeenCalledOnce();
    act(() => cloud!.now.set({ link: 'lost', shopId: 'another' }));
    expect(store.get()).toMatchObject({ link: 'open', shopId: SHOP });
  });
});

describe('the form of the copy', () => {
  // One source: programs/sccv/form.json. The copy has its own driver, so this is where the two must agree.
  const used = forPractice(customer);
  const box = (key: string) => BOXES.find((b) => b.key === key)!;

  it('the copy types into the same boxes and columns that were proven for the shop', () => {
    const proven = customer.fields.filter((f) => f.key !== 'code');
    expect(proven).toHaveLength(10);
    expect(BOXES.map((b) => b.key), 'in the same order').toEqual(proven.map((f) => f.key));
    for (const { key, box: rule } of proven) {
      const { at, column, required, date, number } = map.boxes.find((b) => b.key === key)!;
      expect({ key, at, column, required, date: date && [date.order, date.yearDigits, date.century?.from], number: number && [number.places, number.stored] })
        .toEqual({ key, at: rule.at, column: rule.column, required: rule.required, date: rule.date && [rule.date.order, rule.date.yearDigits, rule.date.century?.from], number: rule.number && [rule.number.places, rule.number.stored] });
      if (rule.mask) expect(box(key).pattern!.replaceAll('X', '9'), key).toBe(rule.mask);
    }
  });

  it('what the page approves, the copy approves', () => {
    const sent: Record<string, string> = { name: 'João', address: 'Rua 1', city: 'Campinas', postcode: '13010-000', state: 'sp', phone: '00195550101', rg: '1112223990', cic: '11122233344000', birthday: '14/03/1961', group: 'N' };
    const values = Object.fromEntries(used.fields.filter((f) => f.key !== 'code').map((f) => [f.key, check(f, used.text, sent[f.key]!).send!]));
    expect(Object.values(values)).not.toContain(null);
    expect(approve(values).values).toMatchObject({ name: 'JO\u00c3O', postcode: '13010000', birthday: '14/03/61', phone: '(0019)555-0101' });
  });

  it('takes only a state that the program takes, and never asks what has one answer', () => {
    const state = used.fields.find((f) => f.key === 'state')!;
    expect(check(state, used.text, 'sp').send).toBe('SP');
    expect(check(state, used.text, 'AL').problems).toEqual([{ code: 'choice' }]);
    expect(used.fields.map((f) => f.key).filter((key) => !fieldsFor(used, 'guest').some((f) => f.key === key))).toEqual(['code', 'group']);
  });
});

describe('entries that wait in the practice copy, after the page was loaded anew', () => {
  const note = () => document.querySelector('.ph-note');
  /** What the copy left in this browser. */
  async function left(engine: ReturnType<typeof standIn>, session: Awaited<ReturnType<typeof openOff>>['session']) { await engine.tell(screen('main-menu')); return session.practice().setting('waits'); }

  it('the copy writes down how many have no end yet, also when it dies before it answers', async () => {
    const { engine, session, started } = await openOff();
    await write();
    await user.click(button(START));
    await started();
    expect(await left(engine, session)).toBe('0');
    await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
    await user.click(button('Save'));
    await waitFor(() => expect(engine.saved).toHaveLength(1));
    for (const state of ['typing', 'checking', 'unsure', 'set_aside']) { await engine.say(state); expect(await left(engine, session), state).toBe('1'); }
    await engine.say('saved', { stored: false });
    expect(await left(engine, session), 'a receipt that was not kept').toBe('1');
    await engine.say('saved');
    expect(await left(engine, session)).toBe('0');
  });

  it.each(['1', '2'])('%s of them: the page says so at once, and starts nothing', async (waits) => {
    const { practise, started } = await openOff(standIn(), { practiceSettings: { waits } });
    await waitFor(() => expect(note()).toRead(`${waits} waiting on this phone`));
    expect(note()).toRead('Practice copy in your browser');
    expect(practise).not.toHaveBeenCalled();
    // The old screen has the button already.
    expect(page.getAllByRole('button', { name: /Start practice/ })).toHaveLength(1);
    await user.click(button(START));
    await started();
    expect(note()?.textContent ?? '').not.toMatch(/waiting on this phone/);
  });

  it('a shop is there: the line has the button itself', async () => {
    const practise = vi.fn<Practise>(() => new Promise(() => undefined));
    await openPage({ practise, practiceSettings: { waits: '1' }, now: { shopId: SHOP, link: 'open' } });
    await waitFor(() => expect(note()).toRead('1 waiting on this phone'));
    expect(practise).not.toHaveBeenCalled();
    await user.click(within(note() as HTMLElement).getByRole('button', { name: /Start practice/ }));
    expect(practise).toHaveBeenCalledOnce();
  });

  it('none waits: no word of it', async () => {
    await openOff(standIn(), { practiceSettings: { waits: '0' } });
    await new Promise((done) => { setTimeout(done, 50); });
    expect(document.body.textContent).not.toMatch(/waiting on this phone/);
  });
});
