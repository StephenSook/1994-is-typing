import { act, render, screen as page, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { statusOf } from '../../src/app/usePhone';
import { customer, sccv } from '../../src/app/programs/sccv';
import { box, job, receiptFor, screen, snapshot } from '../../src/draft-assets/recorded';
import { boxesRight, fourChecks } from '../../src/phone/view/checks';
import { replaceAt, twinOf } from '../../src/phone/view/letters';
import { Proof } from '../../src/phone/view/Proof';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { plain } from '../look/see';
import { ID, maria, mine, openPage } from './open-page';

const user = userEvent.setup();
const answer = () => within(document.querySelector<HTMLElement>('.ph-foot')!);
const shown = () => document.querySelector<HTMLElement>('.answer-say')!;
const says = (words: string) => page.getByText(words, { normalizer: plain });
const field = (name: string) => page.getByRole('textbox', { name });
/** What the old program asks for before it takes a new customer. */
const fillIn = async () => { for (const [box, text] of [['Name', 'Ann'], ['Postcode', '13010-000'], ['State', 'SP']] as const) await user.type(field(box), text); };
/** Opens an entry of this phone from its own list. */
const openLast = () => user.click(document.querySelector<HTMLElement>('.last button')!);

it('has one field for each first box, with its own label, and one Save', async () => {
  await openPage();
  for (const label of ['Name', 'Address', 'Postcode', 'State']) expect(field(label)).toHold('');
  expect(page.getAllByRole('button', { name: 'Save' })).toHaveLength(1);
});

it('the whole form works by keyboard only', async () => {
  const { line } = await openPage();
  field('Name').focus();
  for (const text of ['Ann', '1 Way', '50010-000', 'pe']) await user.keyboard(`${text}{Enter}`);
  expect(line.send).toHaveBeenCalledTimes(1);
  expect(line.send.mock.calls[0]![0]).toMatchObject({ kind: 'add', values: { name: 'Ann', address: '1 Way' }, send: { name: 'ANN', address: '1 WAY', postcode: '50010000', state: 'PE' } });
  expect(document.activeElement?.className).toBe('ph-foot');
});

it('capitals_shown_before_save', async () => {
  await openPage();
  expect(page.queryByText('1994 turns plain letters into capitals.', { normalizer: plain })).toBeNull();
  await user.type(field('Name'), 'Ann');
  expect(says('1994 turns plain letters into capitals.')).toBeSeen();
  expect(field('Name')).toHold('Ann');
});

it('the old pattern is shown before Save', async () => {
  await openPage();
  await user.click(page.getByRole('button', { name: 'More' }));
  await user.type(field('Phone'), '00195550101');
  expect(field('Phone')).toBeExplained('1994 writes (0019)555-0101');
});

it('letter_that_cannot_fit_is_shown', async () => {
  const { line } = await openPage();
  await user.type(field('Name'), 'Mari\u0142a');
  expect(says('1994 has no letter \u0142')).toBeSeen();
  expect(field('Name').getAttribute('aria-invalid')).toBe('true');
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).not.toHaveBeenCalled();
  expect(field('Name')).toHaveKeyboard();
  await user.click(page.getByRole('button', { name: (n) => plain(n) === 'Use l' }));
  expect(field('Name')).toHold('Marila');
});

it('offers a twin only for a letter that has one, and never changes text by itself', () => {
  expect(twinOf('\u00e3')).toBe('a');
  expect(twinOf('\u0416')).toBeUndefined();
  expect(replaceAt('a\ud83d\ude00b', 1, '')).toBe('ab');
});

it('an empty box is not called a mistake before a tap on Save', async () => {
  const { line } = await openPage();
  expect(page.queryByText(/first\.$/)).toBeNull();
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).not.toHaveBeenCalled();
  expect(field('Name').getAttribute('aria-invalid')).toBe('true');
  expect(field('Name')).toHaveKeyboard();
});

it('shows the box that is being typed: old letters first, then what is still to come', async () => {
  const { container, hear } = await openPage({ entries: [mine(maria, { sample: true })] });
  await hear(job(ID, 'waiting'), job(ID, 'typing'), box(ID, 'name', 'started'), screen('name-key-10'));
  const row = container.querySelector('[data-phase="started"]')!;
  expect(row).toRead('Name');
  expect(row).toRead('SAMPLE, MA');
  expect(row.querySelector('.row-rest')).toRead(/^ria$/);
  expect(container.querySelectorAll('[data-phase="started"]')).toHaveLength(1);
  expect(shown()).toRead('1994 is typing');
  expect(page.getByText('Example')).toBeSeen();
});

it('the marked example never blocks the visitor', async () => {
  const { hear } = await openPage({ entries: [mine(maria, { sample: true })] });
  await hear(job(ID, 'typing'), box(ID, 'name', 'started'), screen('name-key-10'));
  await user.click(page.getByRole('button', { name: 'Your turn' }));
  expect(field('Name')).toHold('');
});

it('the example does not come into the form of a person who already writes', async () => {
  const { hear } = await openPage({ entries: [mine(maria, { sample: true })] });
  await user.type(field('Name'), 'Ann');
  await hear(job(ID, 'typing'), box(ID, 'name', 'started'), screen('name-key-10'));
  expect(field('Name')).toHold('Ann');
});

it('Saved is said only for a saved entry with a receipt', async () => {
  const { hear, store } = await openPage({ entries: [mine()] });
  const words = await loadWords('en');
  const said = () => statusOf(store.get(), ID, words, sccv);
  for (const state of ['waiting', 'typing', 'checking'] as const) {
    await hear(job(ID, state));
    expect(`${said().title} ${said().more}`, state).not.toMatch(/saved|found in the shop/i);
  }
  await hear(job(ID, 'saved', { receipt: receiptFor(ID, mine().send) }));
  expect(said()).toMatchObject({ key: 'saved', title: 'Saved' });
});

it('a receipt with the same number and other words is not called Saved', async () => {
  const { hear, store } = await openPage({ entries: [mine(undefined, { taken: true })] });
  const words = await loadWords('en');
  await hear(job(ID, 'saved', { receipt: receiptFor(ID, { ...mine().send, name: 'BEA' }) }));
  expect(statusOf(store.get(), ID, words, sccv)).toMatchObject({ key: 'unsure', title: 'Could not tell' });
  const { city: _city, ...less } = mine().send;
  // A list that is older than the book gives no answer at all. One of today does.
  await hear(snapshot(), job(ID, 'saved', { receipt: receiptFor(ID, less) }));
  expect(statusOf(store.get(), ID, words, sccv)).toMatchObject({ key: 'refreshing' });
  await hear({ ...snapshot(), headRev: 2 } as ReturnType<typeof snapshot>, job(ID, 'saved', { receipt: receiptFor(ID, less) }));
  expect(statusOf(store.get(), ID, words, sccv)).toMatchObject({ key: 'unsure' });
});

it.each(['the list of entries', 'the entry that waits'])('a phone without room for %s says so, sends nothing and keeps the form', async (what) => {
  const { line, session, store } = await openPage();
  await fillIn();
  const real = { remember: session.remember, wait: session.wait };
  if (what === 'the list of entries') session.remember = () => false; else session.wait = () => false;
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).not.toHaveBeenCalled();
  expect(page.getByText('This phone has no room to keep it.')).toBeSeen();
  expect(field('Name')).toHold('Ann');
  expect([session.waiting(), session.mine(), store.get().waiting]).toEqual([[], [], 0]);
  Object.assign(session, real);
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).toHaveBeenCalledOnce();
});

it('a saved entry keeps its ticks after a new start of the old computer, from its receipt', async () => {
  const { container, hear } = await openPage({ entries: [mine()] });
  await openLast();
  const receipt = receiptFor(ID, mine().send);
  const ticks = () => container.querySelectorAll('.row .tick').length;
  // A new connection begins with a snapshot. It names no boxes, and an entry that is not saved has no tick from nowhere.
  await hear(snapshot([{ id: ID, kind: 'add', state: 'checking', stateVersion: 4 }]));
  expect(ticks()).toBe(0);
  // One box is wrong in the file, so the phone says "Could not tell", and then no box has a tick.
  await hear(snapshot([{ id: ID, kind: 'add', state: 'saved', stateVersion: 5, receipt: { ...receipt, rev: 1, fields: receipt.fields.map((f) => (f.key === 'city' ? { ...f, found: 'RECIF' } : f)) } }]));
  expect(ticks()).toBe(0);
  await hear(snapshot([{ id: ID, kind: 'add', state: 'saved', stateVersion: 6, receipt: { ...receipt, rev: 1 } }]));
  // Every box that the person filled. The number and the group are on no form of a guest.
  expect(ticks()).toBe(Object.keys(mine().send).length);
});

it('Saved shows one new row, and the checks of its receipt behind one tap', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  await openLast();
  await hear(job(ID, 'typing'), job(ID, 'saved', { receipt: receiptFor(ID, mine().send) }));
  expect(shown()).toRead("SavedFound in the shop's file. 1 new row. 22 old rows the same.");
  expect(answer().getByText('Row count matches').closest('[hidden]')).not.toBeNull();
  await user.click(page.getByRole('button', { name: 'Receipt' }));
  for (const line of ['Screen matches (11/11)', 'File matches (11/11)', 'Row count matches']) expect(answer().getByText(line)).toBeSeen();
  // The receipt says nothing about a second opening, so the page does not either.
  expect(answer().queryByText('Still there after reopening')).toBeNull();
});

it('the checks come from the receipt, so a lost letter or a lost row shows', async () => {
  const { t } = await loadWords('en');
  const whole = receiptFor(ID, mine().send);
  expect(fourChecks(whole, t).every((c) => c.ok)).toBe(true);
  const lost = { ...whole, rowsAfter: whole.rowsBefore, fields: whole.fields.map((f) => (f.key === 'name' ? { ...f, shown: 'SAMPLE, MARI', found: 'SAMPLE, MARI' } : f)) };
  expect(fourChecks(lost, t).map((c) => c.ok)).toEqual([false, false, false]);
  // What the receipt does not carry gets no line, good or bad.
  expect(fourChecks({ ...whole, rowsAfter: undefined }, t).map((c) => c.key)).toEqual(['screen', 'file']);
  expect(fourChecks({ ...whole, hidden: whole.fields.map(({ key }) => key), fields: [] }, t).map((c) => c.key)).toEqual(['rows']);
  expect(fourChecks({ ...whole, kind: 'undo', rowsBefore: 23, rowsAfter: 22, fields: [] }, t)).toEqual([]);
  const hides = { ...whole, fields: whole.fields.map(({ shown, ...f }) => (f.key === 'name' ? { ...f, notSeenOnScreen: true } : { ...f, shown })) };
  expect(fourChecks(hides, t)[0]).toMatchObject({ ok: true, words: expect.stringContaining('10/10') as string });
  // The mark excuses a picture that is missing, and never one that says something else.
  const other = { ...whole, fields: whole.fields.map((f) => (f.key === 'name' ? { ...f, shown: 'BOB', notSeenOnScreen: true } : f)) };
  expect(fourChecks(other, t)[0]).toMatchObject({ ok: false, words: expect.stringContaining('10/11') as string });
  expect(boxesRight(other)).toBe(10);
  const { container } = render(<WordsContext value={await loadWords('en')}><Proof receipt={other} form={customer} sent={mine().send} /></WordsContext>);
  expect([...container.querySelectorAll('[data-ok=false] bdi')].map((e) => e.textContent)).toEqual(['BOB']);
});

it('old_refusal_stays_in_its_language', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  await openLast();
  await hear(job(ID, 'typing'), job(ID, 'refused', { reason: 'CODIGO JA CADASTRADO' }));
  expect(page.getByText('CODIGO JA CADASTRADO').closest('[lang]')?.getAttribute('lang')).toBe('pt');
  await user.click(page.getByRole('button', { name: 'Change it' }));
  expect(field('Name')).toHold('Sample, Maria');
});

it.each([
  ['nobody could tell', { state: 'unsure', reason: 'strange_screen' }],
  ['the receipt does not agree', { state: 'saved', receipt: { ...receiptFor(ID, mine().send), fields: receiptFor(ID, mine().send).fields.filter((f) => f.key !== 'name') } }],
] as const)('a new number only after the shop was asked about the old one, and after a question that says there can be two: %s', async (_, { state, ...more }) => {
  let there!: (known: boolean) => void;
  const { hear, line, session } = await openPage({ entries: [mine(maria, { taken: true })], line: { read: vi.fn(() => new Promise<boolean>((done) => { there = done; })) } });
  await hear(job(ID, 'typing'), job(ID, state, more));
  await openLast();
  expect(shown()).toRead(/^Could not tell/);
  await user.click(page.getByRole('button', { name: 'It is not there' }));
  expect(session.mine()[0]).toMatchObject({ id: ID, noted: 'missing' });
  await user.click(page.getByRole('button', { name: 'Try again' }));
  // The shop has not answered yet, so nothing went and nothing is offered.
  expect(line.read.mock.calls).toEqual([[ID]]);
  expect(line.send).not.toHaveBeenCalled();
  expect(page.queryByRole('group', { name: 'It may be in already. Save it again?' })).toBeNull();
  await act(async () => there(true));
  const question = page.getByRole('group', { name: 'It may be in already. Save it again?' });
  expect(question).toRead('Then there may be two.');
  expect(line.send).not.toHaveBeenCalled();
  await user.click(within(question).getByRole('button', { name: 'Save it again' }));
  expect(line.send).toHaveBeenCalledTimes(1);
  const [sent] = line.send.mock.calls[0]! as [Mine];
  expect(sent.id).not.toBe(ID);
  expect(sent.send).toEqual(mine().send);
  expect([sent.taken, sent.tried, sent.noted]).toEqual([undefined, undefined, undefined]);
});

it('a shop that does not have the old number gets the same number again, and no new one', async () => {
  const { hear, line } = await openPage({ entries: [mine(maria, { taken: true })], line: { read: vi.fn(async () => false) } });
  await hear(job(ID, 'typing'), job(ID, 'set_aside', { reason: 'failed_twice' }));
  await openLast();
  await user.click(page.getByRole('button', { name: 'Try again' }));
  expect([line.read.mock.calls, line.ask.mock.calls, line.send.mock.calls]).toEqual([[[ID]], [[ID]], []]);
});

it('an entry that was set aside and is there now is shown as it is, and nothing is sent', async () => {
  const { hear, line } = await openPage({ entries: [mine(maria, { taken: true })], line: { read: vi.fn(async () => true) } });
  await hear(job(ID, 'typing'), job(ID, 'set_aside', { reason: 'failed_twice' }));
  await openLast();
  await user.click(page.getByRole('button', { name: 'Try again' }));
  await hear(job(ID, 'saved', { receipt: receiptFor(ID, mine().send) }));
  expect(shown()).toRead(/^Saved/);
  expect(page.queryByRole('group', { name: 'It may be in already. Save it again?' })).toBeNull();
  expect(line.send).not.toHaveBeenCalled();
});

it('an entry that the machine no longer lists is read from the database, and never shows an old state as the present one', async () => {
  const { hear, line } = await openPage({ entries: [mine(maria, { taken: true })] });
  await hear(job(ID, 'refused', { reason: 'NO' }));
  await openLast();
  expect(line.read).not.toHaveBeenCalled();
  // A picture of the same book says nothing about it. One of a newer book can have changed it.
  await hear(snapshot());
  expect(line.read).not.toHaveBeenCalled();
  const later = snapshot() as unknown as { headRev: number };
  await hear({ ...later, headRev: later.headRev + 1 } as never);
  expect(line.read.mock.calls).toEqual([[ID]]);
});

it('when nobody could tell, one tap asks again with the same number, and there is no way to send it as another one', async () => {
  const { line, store } = await openPage({ entries: [mine(maria, { tried: true })] });
  await act(async () => store.set({ failed: new Map([[ID, 'unknown']]) }));
  await openLast();
  expect(shown()).toRead(/^Could not tell/);
  expect(page.queryByRole('button', { name: 'Change it' })).toBeNull();
  await user.click(answer().getByRole('button', { name: 'Try again' }));
  expect(line.ask.mock.calls).toEqual([[ID]]);
  expect(line.send).not.toHaveBeenCalled();
});

it('offline says how many entries are only on this phone', async () => {
  const { store } = await openPage();
  await fillIn();
  store.set({ phone: { ...store.get().phone, offline: true } });
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(shown()).toRead('1 waiting on this phone');
  expect(document.body.textContent).not.toMatch(/saved/i);
});

it('without an address of an old computer the page says so, keeps the entry and sends nothing', async () => {
  const { line, session } = await openPage({ now: { link: 'off', shop: false }, on: false });
  expect(document.querySelector('.old-none, .wake, .old')).toRead(/not connected/i);
  await fillIn();
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(session.waiting()).toMatchObject([{ values: { name: 'Ann' } }]);
  expect(line.send).not.toHaveBeenCalled();
  expect(shown()).toRead('1 waiting on this phone');
});

it('of an old record only the changed boxes go out', async () => {
  const row = { rev: 1, formId: customer.id, key: '923', rowVersion: 1, hash: 'a'.repeat(64), copy: 'a'.repeat(64), values: { name: 'SAMPLE, ANN', address: '1 WAY' } };
  const { line } = await openPage({ now: { shopId: '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01' }, line: { find: vi.fn(async () => [row]) } });
  await user.click(page.getByRole('button', { name: 'More' }));
  await user.click(page.getByRole('button', { name: 'Find a record' }));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  expect(page.getByRole('heading', { name: 'Change a record' })).toHaveKeyboard();
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).not.toHaveBeenCalled();
  expect(page.getByText('Nothing is changed yet.')).toBeSeen();
  await user.clear(field('Address'));
  await user.type(field('Address'), '2 Way');
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send.mock.calls[0]![0]).toMatchObject({ kind: 'edit', send: { address: '2 WAY' }, row: { key: '923', rowVersion: 1 } });
  expect(Object.keys((line.send.mock.calls[0]![0] as { send: object }).send)).toEqual(['address']);
});

it.each(['refused by the old program', 'refused by the shop', 'after a reload'])('"Change it" after a refused change is still a change of that record: %s', async (how) => {
  const shopId = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
  const row = { rev: 1, formId: customer.id, key: '923', rowVersion: 4, hash: 'a'.repeat(64), copy: 'a'.repeat(64), values: { name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE', postcode: '50010-000', state: 'PE' } };
  const opened = await openPage({ now: { shopId }, line: { find: vi.fn(async () => [row]) } });
  let { line, hear, store } = opened;
  await user.click(page.getByRole('button', { name: 'More' }));
  await user.click(page.getByRole('button', { name: 'Find a record' }));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  await user.clear(field('Address'));
  await user.type(field('Address'), '2 Way');
  await user.clear(field('City'));
  await user.click(page.getByRole('button', { name: 'Save' }));
  const first = line.send.mock.calls[0]![0] as Mine;
  if (how === 'after a reload') {
    const entries = opened.session.mine();
    opened.unmount();
    ({ line, hear, store } = await openPage({ now: { shopId }, entries: [...entries], line: { find: vi.fn(async () => [row]) } }));
    await openLast();
  }
  if (how === 'refused by the shop') await act(async () => store.set({ failed: new Map([[first.id, 'P0001']]) }));
  else await hear(job(first.id, 'refused', { kind: 'edit', reason: 'ENDERECO INVALIDO' }));
  await user.click(page.getByRole('button', { name: 'Change it' }));
  expect(await page.findByRole('heading', { name: 'Change a record' })).toBeSeen();
  await waitFor(() => expect(field('Name')).toHold('SAMPLE, ANN'));
  for (const [box, text] of [['Name', 'SAMPLE, ANN'], ['Address', '2 Way'], ['City', ''], ['State', 'PE']] as const) expect(field(box)).toHold(text);
  await user.clear(field('Address'));
  await user.type(field('Address'), '3 Way');
  await user.click(page.getByRole('button', { name: 'Save' }));
  const again = line.send.mock.calls.at(-1)![0] as Mine;
  expect(again).toMatchObject({ kind: 'edit', shopId, send: { address: '3 WAY', city: '' }, row: { key: '923', rowVersion: 4, seenHash: row.hash } });
  expect(Object.keys(again.send).sort()).toEqual(['address', 'city']);
  expect(again.id).not.toBe(first.id);
});

it('a change for a shop that ended is not typed in, and a tap makes it a new entry for the new shop', async () => {
  const [a, b] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02'];
  const row = { rev: 1, formId: customer.id, key: '923', rowVersion: 1, hash: 'a'.repeat(64), copy: 'a'.repeat(64), values: { name: 'SAMPLE, ANN', address: '1 WAY' } };
  const { line, store } = await openPage({ now: { shopId: a }, line: { find: vi.fn(async () => [row]) } });
  await user.click(page.getByRole('button', { name: 'More' }));
  await user.click(page.getByRole('button', { name: 'Find a record' }));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  await user.clear(field('Address'));
  await user.type(field('Address'), '2 Way');
  // The shop ends and the next one opens while the form is still open.
  await act(async () => store.set({ shopId: b }));
  // The record was of the shop before, so nothing goes to this one before the person says so.
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).not.toHaveBeenCalled();
  expect(page.getByText('These words were not written for this shop.')).toBeSeen();
  expect(field('Address')).toHold('2 Way');
  await user.click(page.getByRole('button', { name: 'Put it in the new shop' }));
  expect(field('Address')).toHold('2 Way');
  // The new shop has no such record, so all its words go along.
  expect(field('Name')).toHold('SAMPLE, ANN');
  await user.type(field('Postcode'), '13010-000');
  await user.type(field('State'), 'SP');
  await user.click(page.getByRole('button', { name: 'Save' }));
  const sent = line.send.mock.calls[0]![0] as Mine;
  expect(sent).toMatchObject({ kind: 'add', shopId: b, send: { name: 'SAMPLE, ANN', address: '2 WAY' } });
  expect(sent.row).toBeUndefined();
});

it('an entry of an ended shop goes away when its words are in the next shop, and not before', async () => {
  const [before, now] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01'];
  const { line, session } = await openPage({ now: { shopId: now }, entries: [mine(maria, { shopId: before })] });
  await openLast();
  expect(shown()).toRead(/^Not typed in/);
  // Reading it takes nothing away.
  expect(session.mine()).toMatchObject([{ id: ID }]);
  await user.click(page.getByRole('button', { name: 'Put it in the new shop' }));
  // The words are only in the form now. A page that dies here still has them.
  expect(session.mine()[0]).toMatchObject({ id: ID });
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(line.send).toHaveBeenCalledOnce();
  await waitFor(() => expect(session.mine()).toMatchObject([{ shopId: now, values: { name: maria.name } }]));
});

it('after the end of the shop a tap opens the next one, and nothing goes by itself', async () => {
  const shopId = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
  const { line, session } = await openPage({ now: { link: 'ended', shop: false, shopId }, on: false });
  await fillIn();
  await user.click(page.getByRole('button', { name: 'Save' }));
  expect(session.mine()[0]).toMatchObject({ kind: 'add', shopId });
  expect(shown()).toRead(/^Not typed in/);
  await user.click(page.getByRole('button', { name: 'Put it in the new shop' }));
  expect(line.again).toHaveBeenCalledTimes(1);
  expect(line.send).toHaveBeenCalledTimes(1);
  expect(field('Name')).toHold('Ann');
});

it('an empty form says in words that the power is off', async () => {
  const { store } = await openPage();
  await act(async () => store.set({ cut: 'stopped', link: 'lost' }));
  expect(document.querySelector('.ph-note')).toRead('Power is off');
});
