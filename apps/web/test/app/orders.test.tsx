// Nineteen orders of events that an outside review found in an earlier version of this page. Each one is what a person does, and what may not come of it.
// The page, its line, its store and its form are the real ones. Only the database, the door, the socket and the lock of the browser are stand-ins.
import type { JobInSnapshot, LiveEvent, RecordRow, UndoPreview } from '@1994/contract';
import { act, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import '../look/see';
import '../../src/phone/view/later';
import { openLine } from '../../src/app/line';
import { atRest, openNow, type Line } from '../../src/app/now';
import { oneTab } from '../../src/app/oneTab';
import { customer } from '../../src/app/programs/sccv';
import { Visit } from '../../src/app/Visit';
import { receiptFor, screen } from '../../src/draft-assets/recorded';
import type { DeskState } from '../../src/desk/types';
import { Inside } from '../../src/look/desktop/Inside';
import { LineWindow } from '../../src/look/desktop/LineWindow';
import { Proof } from '../../src/phone/view/Proof';
import { reloadPage } from '../../src/phone/view/useLater';
import { openSession, type Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { ID, mine } from './open-page';
import { LATER, phone, table } from './real-line';
import { lockManager } from './tabs';

const words = await loadWords('en');
const user = userEvent.setup();
const close: (() => void)[] = [];
afterEach(() => { for (const end of close.splice(0)) end(); vi.restoreAllMocks(); vi.useRealTimers(); });
type Bare = LiveEvent extends infer E ? (E extends unknown ? Omit<E, 'shopId' | 'fence' | 'seq'> : never) : never;
const door = (sees: 'everything' | 'no_screen') => async () => Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees });
const settle = () => act(async () => { for (let n = 0; n < 10; n++) await new Promise<void>((done) => { setImmediate(done); }); });

/** One browser. Each `open` is one more tab of it. */
function browser() {
  const all = phone({ computer: true });
  const locks = lockManager();
  const open = async (entries: (shopId: string | undefined) => Mine[] = () => [], began = true) => {
    const tab = oneTab(() => all.store as Storage, locks as never);
    // Two tabs are two processes. What one writes can reach the other one a moment later, and `behind` is that moment.
    let behind: Map<string, string> | undefined;
    const seen = () => behind ?? all.all;
    const own = {
      getItem: (key: string) => seen().get(key) ?? null, key: (n: number) => [...seen().keys()][n] ?? null, get length() { return seen().size; },
      setItem(key: string, value: string) { all.store.setItem(key, value); behind?.set(key, value); }, removeItem(key: string) { all.store.removeItem(key); behind?.delete(key); },
    };
    const lag = () => { behind = new Map(all.all); };
    const session = openSession(() => own);
    session.keepSample('none');
    for (const entry of entries(all.opened[0])) session.remember(entry);
    const store = openNow(atRest(true, session.mine(), 0));
    const sockets: { onmessage: WebSocket['onmessage']; onclose: WebSocket['onclose'] }[] = [];
    class Socket { onmessage = null; onclose = null; onerror = null; close = vi.fn(); send = vi.fn(); constructor() { sockets.push(this); } }
    let line: Line | undefined;
    const connect = async (options: Parameters<typeof openLine>[0]) => (line = openLine({ ...options, ...all.stand, Socket: Socket as never }));
    const view = render(<Visit begin={() => ({ session, store })} connect={connect as never} practise={() => Promise.reject(Error('no copy here'))} words={words} {...{ tab }} />);
    close.push(view.unmount);
    await settle();
    const page = within(view.container);
    let seq = 0;
    const hear = async (...events: Bare[]) => {
      await act(async () => { for (const e of events) sockets.at(-1)?.onmessage?.call(null as never, new MessageEvent('message', { data: JSON.stringify({ ...e, shopId: store.get().shopId, fence: 2, seq: ++seq }) })); });
      await settle();
    };
    /** A frame is lost on the way, or nobody can read it. */
    const skip = () => { seq++; };
    const raw = async (data: string) => { await act(async () => { sockets.at(-1)?.onmessage?.call(null as never, new MessageEvent('message', { data })); }); await settle(); };
    const again = async () => { seq = 0; await act(async () => line!.again()); await settle(); };
    const tap = async (name: string | RegExp) => { const button = page.queryAllByRole('button', { name }).at(-1); if (button) await user.click(button); await settle(); return !!button; };
    const box = (name: string) => page.queryByRole('textbox', { name }) as HTMLInputElement | null;
    const type = async (name: string, text: string) => { const el = box(name); if (!el) return; await user.clear(el); await user.type(el, text); };
    const answer = () => view.container.querySelector<HTMLElement>('.answer')?.dataset.key;
    const end = async () => { all.gate.door = async () => new Response(null, { status: 410 }); await again(); };
    const one = { ...all, lag, view, page, store, session, hear, skip, raw, again, tap, box, type, answer, end, line: () => line!, show: () => tap(/SAMPLE|Sample/) };
    if (began) await hear(table([], 1), screen('main-menu'));
    return one;
  };
  return { ...all, open };
}
const sent = (calls: [string, Record<string, unknown>][], name = 'add_job') => calls.filter(([n]) => n === name).map(([, args]) => args as { job: Mine & { editsRow: { rowVersion: number } } } & Record<string, unknown>);
const ann = (rowVersion: number, more: Record<string, string> = {}): RecordRow => ({ rev: rowVersion, formId: customer.id, key: '923', rowVersion, hash: String(rowVersion).repeat(64), copy: 'c'.repeat(64), values: { name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE', postcode: '50010-000', state: 'PE', ...more } });
const whole = receiptFor(ID, mine().send);
const saved = (stateVersion = 4, more: Partial<JobInSnapshot> = {}) => ({ id: ID, kind: 'add', state: 'saved', stateVersion, receipt: whole, ...more }) as JobInSnapshot;
const undone = { id: ID, kind: 'add', state: 'undone', stateVersion: 5 } as JobInSnapshot;
type Page = Awaited<ReturnType<ReturnType<typeof browser>['open']>>;
/** Opens Ann's record from the search. */
async function find(page: Page) {
  await page.tap('More');
  await page.tap('Find a record');
  await user.keyboard('ann{Enter}');
  await settle();
  await page.tap(/SAMPLE, ANN/);
  await waitFor(() => expect(page.box('Address')).toHold('1 WAY'));
}
/** A tab whose entry was saved, with the receipt, and opened in the foot of the phone. */
async function proven(all = browser()) {
  const page = await all.open(() => []);
  page.session.remember(mine(undefined, { shopId: all.opened[0], tried: true, taken: true }));
  act(() => page.store.set({ mine: page.session.mine() }));
  all.database.read_job = async () => saved();
  await page.hear(table([saved()], 8), screen('main-menu'));
  await user.click(page.view.container.querySelector<HTMLElement>('.last button')!);
  await settle();
  expect(page.answer()).toBe('saved');
  return { ...all, ...page };
}

it('1. the same refused entry is open in two tabs, and both send its words again: one goes', async () => {
  const all = browser();
  const a = await all.open();
  a.session.remember(mine(undefined, { shopId: all.opened[0], refused: true }));
  act(() => a.store.set({ mine: a.session.mine() }));
  const b = await all.open();
  for (const tab of [a, b]) {
    const last = tab.view.container.querySelector<HTMLElement>('.last button');
    if (last) await user.click(last);
    await tab.tap('Change it');
  }
  for (const tab of [a, b]) tab.lag();
  await act(async () => { for (const tab of [a, b]) tab.page.queryByRole('button', { name: 'Save' })?.click(); });
  await settle();
  await waitFor(() => expect(sent(all.calls).length).toBeGreaterThan(0));
  await new Promise((done) => { setTimeout(done, 200); });
  await settle();
  expect(sent(all.calls)).toHaveLength(1);
});

it('2. after a conflict nothing goes out before the other value stood on the page, and then that version goes', async () => {
  const all = browser();
  let row = ann(1);
  all.others.find_records = async () => [row];
  const page = await all.open();
  await find(page);
  await page.type('Address', '2 Way');
  await page.tap('Save');
  const [{ job }] = sent(all.calls) as [ReturnType<typeof sent>[0]];
  row = ann(2, { address: '9 NEW ROAD' });
  await page.hear({ t: 'job', headRev: 1, id: job.id, kind: 'edit', state: 'conflict', stateVersion: 3 } as Bare);
  await page.tap(/Keep mine|Change it/);
  expect(all.calls.some(([name]) => name === 'keep_mine')).toBe(false);
  expect(sent(all.calls)).toHaveLength(1);
  const note = page.view.container.querySelector('.ph-note')!.textContent;
  expect(note).toContain('9 NEW ROAD');
  expect(note).toContain('2 Way');
  await page.tap('Save');
  expect(sent(all.calls).at(-1)!.job.editsRow.rowVersion).toBe(2);
});

it('3. a yes to an older copy is a yes over the book that was on the page, not over what came after it', async () => {
  const all = browser();
  const page = await all.open();
  const other = '5fa9664a-42b8-4e89-b572-000000000002';
  const two = { ...saved(), id: other, receipt: { ...whole, jobId: other, rev: 9 } } as JobInSnapshot;
  page.database.read_job = async (id) => (id === other ? two : saved());
  await page.hear(table([saved(), two], 9));
  const desk = () => <WordsContext value={words}><Inside id="files" state={{ now: page.store.get(), act: { see: page.store.see, restore: (...a: [never]) => page.line().restore(...a).catch(() => undefined) } } as unknown as DeskState} /></WordsContext>;
  const view = render(desk());
  close.push(view.unmount);
  await settle();
  view.rerender(desk());
  const files = within(view.container);
  await user.click(files.getAllByRole('radio').at(-1)!);
  await user.click(files.getByRole('button', { name: words.t('buttonRestore') }));
  const third = '5fa9664a-42b8-4e89-b572-000000000003';
  await page.hear({ t: 'job', headRev: 10, ...saved(), id: third, receipt: { ...whole, jobId: third, rev: 10 } } as Bare);
  view.rerender(desk());
  const question = files.queryByRole('alertdialog');
  if (question) await user.click(within(question).getByRole('button', { name: words.t('buttonRestore') }));
  await settle();
  expect(sent(all.calls, 'restore_copy').filter((args) => args.expected_head !== 9)).toEqual([]);
});

it('4. a tab that knows less does not bring Saved back after another one heard Undone', async () => {
  const all = browser();
  const a = await proven(all);
  const b = await all.open();
  await b.hear(table([saved()], 8));
  all.database.read_job = async () => undone;
  await a.hear({ t: 'job', headRev: 9, ...undone } as Bare);
  await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: '1994:mine' })));
  await b.hear({ t: 'here' } as Bare);
  await a.end();
  expect(a.answer()).not.toBe('saved');
  expect(a.session.mine()[0]!.heard?.state).not.toBe('saved');
});

it('5. Undone from the database before the first picture of a new line, and then the shop ends: nobody says Saved', async () => {
  const page = await proven();
  await page.again();
  page.database.read_job = async () => undone;
  await act(async () => void await page.line().read(ID));
  await page.end();
  expect(page.answer()).not.toBe('saved');
});

it.each(['the right to see it', 'the shop', 'the shop, and practice begins'])('6. an open record goes from the form with %s, and the words of the person stay', async (what) => {
  const all = browser();
  all.others.find_records = async () => [ann(1)];
  const page = await all.open();
  await find(page);
  await page.type('Address', '2 Way');
  all.gate.door = door('no_screen');
  if (what === 'the right to see it') await page.again(); else await page.end();
  if (what.endsWith('begins')) await act(async () => page.store.set({ practice: 'open', phone: { mode: 'practice' } }));
  const form = [...page.view.container.querySelectorAll<HTMLInputElement>('.ph input, .ph select')].map((el) => el.value).join(' ');
  expect(form).toContain('2 Way');
  expect(form).not.toMatch(/SAMPLE|RECIFE|50010/);
  expect(JSON.stringify([page.session.mine(), [...all.all]])).not.toMatch(/SAMPLE, ANN|RECIFE/);
});

/** What tells the page that this person may see more or less: the door, or only a higher number in a picture while the door says the same as before. */
const told = {
  'the door': (all: ReturnType<typeof browser>, sees: 'everything' | 'no_screen') => { all.gate.door = door(sees); return 1; },
  'a higher number': (() => { let rights = 1; return () => ++rights; })(),
};
const WAYS = Object.keys(told) as (keyof typeof told)[];
const under = (rightsVersion: number, picture: Bare) => ({ ...picture, rightsVersion }) as Bare;

it.each(WAYS)('7. by %s: an open list of what an undo takes away goes with the right to see it', async (way) => {
  const all = browser();
  const preview: UndoPreview = { previewId: '5fa9664a-42b8-4e89-b572-0000000000aa', targetJobId: ID, expectedHead: 8, gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 23, key: '901', before: { code: '901', name: 'SECRET, BOB' }, after: null, beforeBytes: null, afterBytes: null }], laterJobs: 0, endsAt: LATER } as never;
  all.others.preview_undo = async () => preview;
  const page = await proven(all);
  await page.tap('Undo');
  await waitFor(() => expect(page.view.container.textContent).toContain('SECRET, BOB'));
  const less = told[way](all, 'no_screen');
  if (way === 'the door') await page.again(); else await page.hear(under(less, table([saved()], 8, 20)));
  expect(page.view.container.textContent).not.toContain('SECRET, BOB');
});

it('8. an answer that comes after the shop ended does not fill it again, and does not enter the next one', async () => {
  const page = await proven();
  await page.again();
  let give!: (job: unknown) => void;
  page.database.read_job = () => new Promise((done) => { give = done; });
  void page.line().read(ID).catch(() => undefined);
  await settle();
  await page.end();
  const before = page.answer();
  // The book of an ended shop is another one for the page, so it can ask once more. That answer comes at once.
  page.database.read_job = async () => saved();
  await act(async () => give(saved()));
  await settle();
  expect(page.answer()).toBe(before);
  expect(page.store.get().page?.jobs.size ?? 0).toBe(0);
  page.gate.door = undefined;
  await page.again();
  expect(page.store.get().page?.jobs.size ?? 0).toBe(0);
});

it('9. a receipt that lost a box does not get it back when a later picture leaves the job out', async () => {
  const page = await proven();
  page.database.read_job = async () => saved();
  await act(async () => void await page.line().read(ID));
  page.database.read_job = async () => { throw { status: 503 }; };
  const less = { ...whole, hidden: ['cic'], fields: whole.fields.filter((f) => f.key !== 'cic') };
  await page.hear(under(2, { ...table([saved(4, { receipt: less } as never)], 8), eventNo: 9 } as Bare), under(2, { ...table([], 8), eventNo: 10 } as Bare));
  expect(JSON.stringify([...page.store.get().page!.jobs.values()])).not.toContain('11122233344000');
});

it('10. an entry of a full browser does not go to a shop that nobody chose', async () => {
  const all = browser();
  const first = openSession(() => all.store);
  first.remember(mine());
  first.wait(mine());
  all.full.of = (name) => !name.includes('shop');
  const invited = { shopId: crypto.randomUUID(), guestCredential: 'y'.repeat(24), endsAt: LATER };
  const joined = first.join(invited);
  if (joined) first.forgetShop(invited.shopId);
  all.full.of = () => false;
  await all.open(undefined, true);
  await settle();
  // Either the invitation was not taken, and the entry is for the shop of this browser as before. Or it was, and then the entry goes nowhere else.
  expect(sent(all.calls)).toHaveLength(joined ? 0 : 1);
});

it('11. a page that loads itself anew looks once more whether somebody began to write', async () => {
  let empty = true;
  let give!: (r: Response) => void;
  vi.stubGlobal('fetch', () => new Promise((done) => { give = done as never; }));
  const asked = vi.fn(() => empty);
  const done = reloadPage(asked);
  empty = false;
  const before = asked.mock.calls.length;
  give(new Response('', { status: 200 }));
  await done;
  expect(asked.mock.calls.length, 'the form is looked at again after the wait').toBeGreaterThan(before);
});

it('12. a tap on "Load it again" does not take away what is written after it', async () => {
  const all = browser();
  let row = ann(1);
  let wait = Promise.resolve();
  all.others.find_records = async () => { await wait; return [row]; };
  const page = await all.open();
  await find(page);
  await page.type('City', 'Olinda');
  row = ann(2, { address: '9 NEW ROAD' });
  const { rev: _r, copy: _c, ...seen } = row;
  await page.hear({ t: 'record', op: 'upsert', rev: 2, ...seen } as Bare);
  let go!: () => void;
  wait = new Promise((done) => { go = done; });
  await page.tap('Load it again');
  await page.type('City', 'Natal');
  await act(async () => go());
  await settle();
  expect(page.box('City')).toHold('Natal');
});

it('13. what was proven stays Saved while the phone is offline and while the line comes back', async () => {
  const page = await proven();
  await act(async () => void window.dispatchEvent(new Event('offline')));
  // Without a line it speaks of the time of its proof.
  expect(page.answer()).toBe('saved_at');
  await act(async () => void window.dispatchEvent(new Event('online')));
  await page.again();
  expect(page.answer()).toBe('saved_at');
  // The first picture of the new line, and the answer to the question after it.
  await page.hear(table([saved()], 8, 9));
  expect(page.answer()).toBe('saved');
});

it('14. an undo that worked has one word, on the phone and on the desk', async () => {
  const page = await proven();
  const undo = '5fa9664a-42b8-4e89-b572-00000000000b';
  page.session.remember(mine({}, { id: undo, kind: 'undo', of: ID, goneRow: whole.changedRowKey, shopId: page.opened[0], tried: true, taken: true }));
  act(() => page.store.set({ mine: page.session.mine() }));
  const receipt = { jobId: undo, place: 'cloud', kind: 'undo', rev: 9, device: 'phone', file: 'CVBCLIEN.DBF', targetJobId: ID, goneRowKey: whole.changedRowKey, laterJobsSame: true, rowsBefore: 23, rowsAfter: 22, ms: 900, hidden: [], fields: [] };
  const two = { id: undo, kind: 'undo', state: 'saved', stateVersion: 4, receipt };
  page.database.read_job = async (id) => (id === undo ? two : undone);
  await page.hear({ ...table([undone, two as never], 9) } as Bare);
  const desk = render(<WordsContext value={words}><LineWindow state={{ now: page.store.get(), act: { see: page.store.see }, program: { yearProof: '' } } as unknown as DeskState} /></WordsContext>);
  close.push(desk.unmount);
  expect([...desk.container.querySelectorAll('li > span')].map((el) => el.textContent)).toEqual([words.t('undone'), words.t('undone')]);
});

it('15. an undo without a receipt that fits is never called done', async () => {
  const page = await proven();
  const undo = '5fa9664a-42b8-4e89-b572-00000000000b';
  page.session.remember(mine({}, { id: undo, kind: 'undo', of: ID, goneRow: whole.changedRowKey, shopId: page.opened[0], tried: true, taken: true }));
  act(() => page.store.set({ mine: page.session.mine() }));
  const wrong = { jobId: undo, place: 'cloud', kind: 'undo', rev: 9, device: 'phone', file: 'CVBCLIEN.DBF', targetJobId: ID, goneRowKey: '999', laterJobsSame: true, rowsBefore: 23, rowsAfter: 22, ms: 900, hidden: [], fields: [] };
  const two = { id: undo, kind: 'undo', state: 'saved', stateVersion: 4, receipt: wrong };
  page.database.read_job = async (id) => (id === undo ? two : saved());
  await page.hear(table([saved(), two as never], 9) as Bare);
  const desk = render(<WordsContext value={words}><LineWindow state={{ now: page.store.get(), act: { see: page.store.see }, program: { yearProof: '' } } as unknown as DeskState} /></WordsContext>);
  close.push(desk.unmount);
  expect([...desk.container.querySelectorAll('li')].map((el) => el.dataset.state)).toContain('unsure');
});

it('16. a receipt does not show a guest a box that the form hides from guests', () => {
  const form = { ...customer, fields: customer.fields.map((f) => (f.key === 'cic' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  const { container } = render(<WordsContext value={words}><Proof receipt={{ ...whole, place: 'cloud' }} form={form} sent={mine().send} /></WordsContext>);
  expect(container.textContent).toContain('00195550101');
  expect(container.textContent).not.toContain('11122233344');
});

it('18. the same digits in another order of day and month are another day, and go out', async () => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
  const all = browser();
  all.others.find_records = async () => [ann(1, { birthday: '04/03/90' })];
  const page = await all.open();
  await find(page);
  const birthday = page.view.container.querySelector<HTMLInputElement>('[name=birthday]')!;
  await user.clear(birthday);
  await user.click(birthday);
  await user.paste('04/03/90');
  await page.type('City', 'Natal');
  await page.tap('Save');
  expect(sent(all.calls).at(-1)!.job).toMatchObject({ values: { city: 'NATAL', birthday: '03/04/90' } });
});

it.each(WAYS)('%s: the search goes when this person may see more or less: no row that was found before, and no answer that was asked for before', async (way) => {
  const all = browser();
  all.others.find_records = async () => [ann(1)];
  const page = await all.open();
  const search = async () => { await page.tap('More'); await page.tap('Find a record'); await user.keyboard('ann{Enter}'); await settle(); };
  const found = () => page.page.queryAllByRole('button', { name: /SAMPLE, ANN/ }).length;
  await search();
  expect(found()).toBe(1);
  const less = told[way](all, 'no_screen');
  await page.again();
  await page.hear(under(less, table([], 1, 2)));
  expect(found()).toBe(0);
  // Now the answer is slow, and the change comes first.
  let give!: () => void;
  all.others.find_records = () => new Promise((done) => { give = () => done([ann(1)]); });
  await user.keyboard('ann{Enter}');
  if (!give) await search();
  expect(give).toBeTruthy();
  const more = told[way](all, 'everything');
  await page.again();
  await page.hear(under(more, table([], 1, 3)));
  await act(async () => give());
  await settle();
  expect(found()).toBe(0);
});

it.each(WAYS)('%s: the open record and the open entry are asked for again when this person may see more, also when the book is the same', async (way) => {
  const all = browser();
  const asked = vi.fn(async () => [ann(1)]);
  all.others.find_records = asked;
  all.gate.door = door('no_screen');
  const record = await all.open();
  await find(record);
  await settle();
  const before = asked.mock.calls.length;
  const more = told[way](all, 'everything');
  asked.mockResolvedValue([ann(1, { id_card: '1112223334' })]);
  await record.again();
  await record.hear(under(more, table([], 1, 2)));
  await waitFor(() => expect(asked.mock.calls.length).toBeGreaterThan(before));
  await waitFor(() => expect(record.box('Address')).toHold('1 WAY'));

  const one = browser();
  one.gate.door = door('no_screen');
  const entry = await proven(one);
  let now = 1;
  const read = vi.fn(async () => ({ ...saved(), shopId: one.opened[0], rightsVersion: now }));
  one.database.read_job = read as never;
  now = told[way](one, 'everything');
  await entry.again();
  // The machine lists only the last jobs, and this one is not among them. The book is the same.
  await entry.hear(under(now, table([], 8, 20)));
  await waitFor(() => expect(read).toHaveBeenCalled());
  await waitFor(() => expect(entry.answer()).toBe('saved'));
});

it('the open entry is asked for when the machine sent a word about it that nobody could read', async () => {
  const all = browser();
  const page = await proven(all);
  expect(page.answer()).toBe('saved');
  const read = vi.fn(async () => ({ ...saved(), shopId: all.opened[0] }));
  all.database.read_job = read as never;
  // The receipt of another entry under this number. The same book, and no newer picture comes.
  await page.hear(table([saved(4, { receipt: { ...whole, jobId: crypto.randomUUID() } })], 8, 20));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(page.answer()).toBe('saved'));
});

it.each([['one record', { key: '923', rowVersion: 2 }], ['the whole form', {}]])('the machine says that %s is too large to be told: what stands here of it goes, and its own words stay', async (_, which) => {
  const all = browser();
  const asked = vi.fn(async () => [ann(1)]);
  all.others.find_records = asked;
  const page = await all.open();
  await find(page);
  await settle();
  await page.type('City', 'Natal');
  expect(page.box('Address')).toHold('1 WAY');
  asked.mockRejectedValue(Object.assign(Error(), { code: 'P0001', details: 'answer_too_large' }));
  await page.hear({ t: 'record', op: 'too_large', rev: 9, formId: 'customer', ...which } as never);
  await settle();
  expect(page.box('Address')).not.toHold('1 WAY');
  expect(page.box('City')).toHold('Natal');
  expect(page.page.getByText('This record is too large to show here.')).toBeTruthy();
});

it('a record that is found again after that is shown', async () => {
  const all = browser();
  all.others.find_records = async () => [ann(1)];
  const page = await all.open();
  await page.hear({ t: 'record', op: 'too_large', rev: 9, formId: 'customer' } as never);
  await find(page);
  await settle();
  expect(page.box('Address')).toHold('1 WAY');
});

it.each([['it sleeps and says nothing', () => new Promise(() => undefined)], ['each call fails at once', async () => { throw Error('no network'); }]])('twenty entries and a database that is dead for ten minutes, %s: it is asked with growing waits, and never by all of them at once', async (_, dead) => {
  for (const name of ['warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
  const all = browser();
  const page = await all.open();
  // Half of them were named by the shop once, and of the other half this phone knows only that they went out.
  for (let n = 0; n < 20; n++) page.session.remember({ ...mine(undefined, { shopId: all.opened[0], tried: true, ...(n % 2 && { taken: true }) }), id: crypto.randomUUID() });
  act(() => page.store.set({ mine: page.session.mine() }));
  let [open, most, asked] = [0, 0, 0];
  // The page gives a question up after 25 seconds, so one that hangs counts for so long.
  page.database.read_job = async () => { asked++; most = Math.max(most, ++open); try { return await Promise.race([dead(), new Promise((_, no) => { setTimeout(() => no(Error('given up')), 25000); })]) as never; } finally { open--; } };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  await page.again();
  await page.hear(table([], 2));
  await act(async () => page.view.container.querySelector<HTMLElement>('.last button')!.click());
  await settle();
  for (let n = 0; n < 600; n++) { await act(async () => { vi.advanceTimersByTime(1000); }); await settle(); }
  expect(asked).toBeGreaterThan(5);
  // The line of sends and the open entry each wait longer and longer, and ask one question at a time.
  expect(asked).toBeLessThanOrEqual(60);
  expect(most).toBeLessThanOrEqual(3);
}, 60000);

/** The door cannot be reached any more, and the time goes on. */
async function noDoor(all: Pick<Page, 'gate' | 'database'>, page: Pick<Page, 'hear' | 'again'>) {
  for (const name of ['warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'], now: new Date('2027-01-04T10:33:00') });
  const nothing = async () => { throw new TypeError('Failed to fetch'); };
  all.gate.door = nothing;
  all.database.read_job = nothing;
  await page.hear({ t: 'here' } as Bare);
  await page.again();
  return async (seconds: number) => { for (let n = 0; n < seconds; n++) { await act(async () => { vi.advanceTimersByTime(1000); }); await settle(); } };
}
/** The same, with the time of its proof. */
async function provenAt(time: string) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(time) });
  return proven();
}
it('without the door the details of a saved entry stay for half a minute, and it says when it was saved', async () => {
  const all = await provenAt('2027-01-04T10:32:50');
  const pass = await noDoor(all, all);
  const title = () => all.view.container.querySelector('.answer')!.textContent;
  const receipt = () => all.store.get().page?.jobs.get(ID)?.receipt;
  const ticks = () => all.view.container.querySelectorAll('.ph [data-phase="matched"]').length;
  await pass(25);
  expect([all.answer(), !!receipt()]).toEqual(['saved_at', true]);
  expect(title()).toMatch(/^Saved at .?10:32/);
  // It speaks of then, so it does not look like the Saved of now, and nothing can be taken back without a line.
  const box = all.view.container.querySelector('.answer')!;
  expect([box.getAttribute('data-tone'), box.querySelector('.answer-say > svg')]).toEqual(['plain', null]);
  expect(ticks()).toBe(0);
  expect(all.view.queryByRole('button', { name: 'Undo' })).toBeNull();
  await pass(8);
  expect([all.answer(), !!receipt()]).toEqual(['saved_at', false]);
  expect(title()).toMatch(/^Saved at .?10:32/);
  // It comes back with the signal.
  all.gate.door = door('everything');
  all.database.read_job = async () => saved();
  await pass(31);
  await all.hear(table([saved()], 8));
  expect([all.answer(), !!receipt(), ticks()]).toEqual(['saved', true, 7]);
  expect(title()).not.toMatch(/10:32/);
});
it('without the door the values of an open record go after half a minute, and the words of the person stay', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-04T10:32:50') });
  const all = browser();
  all.others.find_records = async () => [ann(1)];
  const page = await all.open();
  await find(page);
  await page.type('Address', '2 Way');
  const pass = await noDoor(all, page);
  const form = () => [...page.view.container.querySelectorAll<HTMLInputElement>('.ph input, .ph select')].map((el) => el.value).join(' ');
  await pass(25);
  expect(form()).toMatch(/SAMPLE/);
  await pass(8);
  expect(form()).toContain('2 Way');
  expect(form()).not.toMatch(/SAMPLE|RECIFE|50010/);
});
it.each([
  ['nothing came', undefined, 'saved_at'],
  ['it was undone', undone, 'refreshing'],
  ['it did not fit', { id: ID, kind: 'add', state: 'conflict', stateVersion: 5 }, 'conflict'],
  ['the same version has two contents', saved(4, { receipt: { ...whole, rev: 7 } }), 'unsure'],
])('without the door an answer that was on its way ends the word Saved, also after the half minute: %s', async (_, word, want) => {
  const all = await provenAt('2027-01-04T10:32:50');
  let give!: (job: unknown) => void;
  all.database.read_job = () => new Promise((done) => { give = done; });
  void all.line().read(ID).catch(() => undefined);
  await settle();
  const asked = give;
  const pass = await noDoor(all, all);
  await act(async () => { if (word) asked(word); });
  await settle();
  await pass(40);
  expect(all.answer()).toBe(want);
  // What this phone wrote down says the same after a reload.
  expect(typeof all.session.mine().find((e) => e.id === ID)?.heard?.on === 'object').toBe(want === 'saved_at');
});
it.each([
  ['a gap', async (all: Awaited<ReturnType<typeof proven>>) => { all.skip(); await all.hear({ t: 'here' } as Bare); }],
  ['a frame that nobody can read', async (all: Awaited<ReturnType<typeof proven>>) => all.raw('{')],
])('a Saved that was taken away by %s does not come back because the door is away, and not by a reload', async (_, loss) => {
  const all = await proven();
  all.database.read_job = async () => { throw new TypeError('Failed to fetch'); };
  await loss(all);
  expect(all.answer()).toBe('refreshing');
  const pass = await noDoor(all, all);
  for (const seconds of [5, 20, 20]) { await pass(seconds); expect(all.answer()).toBe('refreshing'); }
  expect(all.session.mine().find((e) => e.id === ID)?.heard?.on).toBe('gone');
});
it('a page without a mark of its own never says when it was saved', async () => {
  const all = browser();
  const nothing = async () => { throw new TypeError('Failed to fetch'); };
  all.database.read_job = nothing;
  const page = await all.open((shopId) => [mine(undefined, { shopId, tried: true, taken: true })]);
  await page.view.findAllByRole('button');
  const pass = await noDoor(all, page);
  for (const seconds of [0, 20, 20]) {
    await pass(seconds);
    const words = [...page.view.container.querySelectorAll('.last li button')].map((el) => (el as HTMLElement).dataset.key);
    expect(words).toEqual(['refreshing']);
  }
});
it('on another day the date stands beside the time', async () => {
  const all = await provenAt('2027-01-02T10:32:00');
  await noDoor(all, all);
  expect(all.view.container.querySelector('.answer-title')!.textContent!.replace(/[\u2068\u2069\u202f]/g, ' ').replace(/ +/g, ' ')).toMatch(/^Saved on Jan 2, 2027 at 10:32/);
});
