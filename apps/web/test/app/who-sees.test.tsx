// What a person may no longer see is nowhere on the page: not in the store, not on the old screen, not in what is read out.
import type { JobInSnapshot, ReceiptView } from '@1994/contract';
import { act, fireEvent, render, screen as page } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OldScreen } from '../../src/look/crt';
import { machineOf } from '../../src/desk/machine';
import { OldComputer } from '../../src/desk/OldComputer';
import { whatNow } from '../../src/desk/whatNow';
import { atRest, jobOf, type Now } from '../../src/app/now';
import { sccv, customer } from '../../src/app/programs/sccv';
import { startPractice } from '../../src/app/startPractice';
import { statusOf } from '../../src/app/usePhone';
import { initial, seeded } from '../../src/phone/page';
import { job, receiptFor, screen } from '../../src/draft-assets/recorded';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { answered } from '../phone/recorded';
import { ID, mine, openPage } from './open-page';
import { LATER, ofChange, phone, table } from './real-line';

const words = await loadWords('en');
afterEach(() => vi.useRealTimers());
const SHOP = '7c0f2f8a-3a55-4c1b-8d2e-90b1f0a4c5d6';
const SECRET = '11122233344000';
const whole = receiptFor(ID, mine().send);
const less: ReceiptView = { ...whole, hidden: ['cic'], fields: whole.fields.filter((f) => f.key !== 'cic') };
const saved = (receipt: ReceiptView): JobInSnapshot => ({ id: ID, kind: 'add', state: 'saved', stateVersion: 4, receipt });
const door = (sees: 'everything' | 'no_screen') => async () => Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees });
/** The person's own words stay, and everything that the shop told is looked at. */
const told = ({ page: p, typed }: Now) => JSON.stringify([[...p?.jobs.values() ?? []], typed, p?.screen && [...p.screen.cells], p?.bytes]);
const said = (now: { get: () => Now }) => statusOf(now.get(), ID, words, sccv).key;
/** The form of somebody who may not see this box. */
const without = (key: string) => ({ ...customer, fields: customer.fields.map((f) => (f.key === key ? { ...f, hiddenFor: ['guest' as const] } : f)) });
const bytes = { t: 'bytes', file: 'CVBCLIEN.DBF', at: 1, hex: '53' } as const;

async function open() {
  const all = phone({ computer: true });
  const tab = all.open();
  await tab.hear(table([], 1));
  tab.session.remember(mine(undefined, { shopId: all.opened[0], tried: true }));
  tab.now.set({ mine: tab.session.mine() });
  // Each place where somebody reads the entry says so, and the database answers with what this person may see.
  all.database.read_job = async () => saved(whole);
  await tab.hear(table([saved(whole)], 8), screen('main-menu'), bytes);
  expect(told(tab.now.get())).toContain(SECRET);
  expect(tab.now.get().page!.screen).toBeTruthy();
  return { ...all, ...tab };
}

it('a picture under other rights, with fewer boxes in a receipt of the same version, is taken as it is', async () => {
  const { hear, now, line, database } = await open();
  database.read_job = async () => ({ ...saved(less), rightsVersion: 2 });
  now.set({ form: without('cic') });
  await hear({ ...table([saved(less)], 8), eventNo: 9, rightsVersion: 2 } as never);
  await line.read(ID);
  expect(told(now.get())).not.toContain(SECRET);
  expect(jobOf(now.get(), ID)?.receipt?.fields).toEqual(less.fields);
  line.close();
});

it('with the right to see the screen everything goes at once, and nothing of it comes back with the right', async () => {
  const { hear, now, line, gate, newSocket, database } = await open();
  database.read_job = async () => ({ ...saved(less), rightsVersion: 2 });
  now.set({ form: without('cic') });
  gate.door = door('no_screen');
  await newSocket();
  const gone = () => { expect([now.get().page?.screen, now.get().page?.bytes, now.get().typed]).toEqual([undefined, undefined, undefined]); expect(told(now.get())).not.toContain(SECRET); };
  gone();
  expect(now.get().sees).toBe(false);
  // A machine that sends them by mistake changes nothing.
  await hear({ ...table([saved(less)], 8), eventNo: 9, rightsVersion: 2 } as never, screen('main-menu'), bytes);
  await line.read(ID);
  gone();
  expect(jobOf(now.get(), ID)?.receipt?.fields).toEqual(less.fields);
  gate.door = door('everything');
  database.read_job = async () => { throw { status: 503 }; };
  await newSocket();
  gone();
  expect(jobOf(now.get(), ID)?.receipt).toBeUndefined();
  // An older picture is not believed either, because the page still knows how far the entry was.
  await hear({ ...table([{ ...saved(whole), state: 'checking', stateVersion: 3, receipt: undefined }], 8), eventNo: 9, rightsVersion: 3 } as never);
  expect(jobOf(now.get(), ID)).toMatchObject({ state: 'saved', stateVersion: 4 });
  line.close();
});

it('an answer that was given to somebody who might see more is asked for again', async () => {
  const { now, line, gate, newSocket, database, session, calls } = await open();
  let answer = (_: unknown) => {};
  database.read_job = () => new Promise((done) => { answer = done; });
  const reading = line.read(ID);
  await vi.waitFor(() => expect(calls.some(([name]) => name === 'read_job')).toBe(true));
  gate.door = door('no_screen');
  await newSocket();
  database.read_job = async () => saved(less);
  answer(saved(whole));
  // The same question goes out once more by itself, and only that answer counts.
  await reading;
  expect(calls.filter(([name]) => name === 'read_job').length).toBeGreaterThan(1);
  expect(told(now.get())).not.toContain(SECRET);
  expect(session.mine()[0]!.taken).toBe(true);
  line.close();
});

it.each([401, 410])('a shop that ends with %i leaves nothing of itself on the page, and what was proven is saved all the same, with its time', async (status) => {
  const { now, line, gate, is, session } = await open();
  gate.door = async () => new Response(null, { status });
  line.again();
  await is('ended');
  expect(now.get().page).toBeNull();
  expect(told(now.get())).not.toContain(SECRET);
  expect(machineOf(now.get())).toBe('none');
  const at = new Date((session.mine()[0]!.heard!.on as { at: number }).at);
  const said = statusOf(now.get(), ID, words, sccv);
  // The mark begins in this test, so its day is today.
  expect(said).toMatchObject({ key: 'saved_at', title: words.t('saved_at', { time: words.date(at, { timeStyle: 'short' }) }), marked: true });
  expect(said.more).toBe('Its details can no longer be shown here.');
  line.close();
});

it('a mark begins with a proof, goes with a newer word, and comes with no value of the book', async () => {
  const all = phone({ computer: true });
  const { hear, session, now, line } = all.open();
  const { gate } = all;
  await hear(table([], 1));
  session.remember(mine(undefined, { shopId: all.opened[0], tried: true }));
  now.set({ mine: session.mine() });
  const proven = () => { const on = session.mine()[0]!.heard?.on; return typeof on === 'object' ? on.at : undefined; };
  const database = async (job: object) => { all.database.read_job = async () => job; await line.read(ID).catch(() => undefined); };
  // Saved by the word of the database, and its receipt is about other words.
  await database(saved({ ...whole, fields: whole.fields.map((f) => (f.key === 'name' ? { ...f, asked: 'X', found: 'X', shown: 'X' } : f)) }));
  expect([proven(), said(now)]).toEqual([undefined, 'unsure']);
  // The same version cannot say two things. A newer one counts.
  await database({ ...saved(whole), stateVersion: 5 });
  expect(proven()).toBeTypeOf('number');
  const { values, send, ...rest } = session.mine()[0]!;
  expect(JSON.stringify([values, send])).toContain('MARIA');
  expect(JSON.stringify(rest)).not.toContain('MARIA');
  // Now it was taken back at the desk, and then the shop ends.
  all.database.read_job = async () => { throw { status: 503 }; };
  await hear({ ...table([{ ...saved(whole), state: 'undone', stateVersion: 6 }], 9), eventNo: 10 } as never);
  expect([proven(), said(now)]).toEqual([undefined, 'refreshing']);
  gate.door = async () => new Response(null, { status: 410 });
  line.again();
  await vi.waitFor(() => expect(now.get().link).toBe('ended'));
  expect(said(now)).toBe('unknown');
  line.close();
});

it('a change stays saved when the box that it changed is hidden from this person later', async () => {
  const all = phone({ computer: true });
  const { hear, session, now, line, newSocket, skip } = all.open();
  const { gate } = all;
  await hear(table([], 1));
  session.remember(mine(undefined, { shopId: all.opened[0], tried: true, kind: 'edit', row: { key: '901', rowVersion: 1, seenHash: 'a'.repeat(64) } }));
  now.set({ mine: session.mine() });
  const edit = ofChange(whole, mine().send);
  const few = { ...saved({ ...edit, hidden: ['name'], restricted: true, fields: edit.fields.filter((f) => f.key !== 'name') }), kind: 'edit' as const };
  all.database.read_job = async () => ({ ...saved(edit), kind: 'edit' });
  await hear(table([{ ...saved(edit), kind: 'edit' }], 8));
  expect(said(now)).toBe('saved');
  gate.door = door('no_screen');
  all.database.read_job = async () => ({ ...few, rightsVersion: 2 });
  now.set({ form: without('name') });
  await newSocket();
  await hear({ ...table([few], 8), eventNo: 9, rightsVersion: 2 } as never);
  await line.read(ID);
  expect(statusOf(now.get(), ID, words, sccv)).toMatchObject({ key: 'saved', marked: false });
  // Something was lost, so it is in doubt. The next answer with the same few boxes is enough to end that.
  all.database.read_job = async () => { throw { status: 503 }; };
  skip();
  await hear({ t: 'here' } as never);
  expect(said(now)).toBe('refreshing');
  all.database.read_job = async () => ({ ...few, rightsVersion: 2 });
  await hear({ ...table([few], 8), eventNo: 10, rightsVersion: 2 } as never);
  await line.read(ID);
  expect(statusOf(now.get(), ID, words, sccv)).toMatchObject({ key: 'saved', marked: false });
  line.close();
});

it('the practice copy begins without the shop, and the shop begins without the practice copy', async () => {
  const { now, line, session } = await open();
  const begin = { now, session, newBook: false, practise: () => new Promise<never>(() => undefined), leave: () => line.close(), cloud: async () => undefined };
  let gone = (_: unknown) => {};
  startPractice({ ...begin, open: (how, who) => { void how({ session: who, now, form: customer, onError: () => undefined }); return new Promise((_, fail) => { gone = fail; }); } });
  expect(told(now.get())).not.toContain(SECRET);
  expect(now.get().page).toBeNull();
  now.set({ page: { ...initial('practice'), jobs: new Map([[ID, saved(whole)]]) } });
  gone(Error('The book is gone'));
  // Only the versions stay, for the way back. No word and no picture.
  await vi.waitFor(() => expect([...now.get().page?.jobs.values() ?? []].filter((j) => j.receipt)).toEqual([]));
  expect([now.get().page?.screen, now.get().page?.bytes, now.get().left]).toEqual([undefined, undefined, undefined]);
  expect(session.mine().find((e) => e.id === ID)?.heard?.version).toBe(4);
  expect(told(now.get())).not.toContain(SECRET);
});

it('the words of the old screen go in the same moment as its picture, also those that are read out', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const event = (name: string) => { const { cells, colours, ...rest } = screen(name) as { cells: string; colours: string; rows: 25; cols: 80; frame: number; cursor: [number, number]; table: string }; const of = (t: string) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); return { ...rest, cells: of(cells), colours: of(colours) }; };
  const { rerender, container } = render(<OldScreen label="x" lang="pt" screen={event('main-menu')} />);
  const now = () => ['.crt-words', '.crt-say'].map((c) => container.querySelector(c)!.textContent!.trim() !== '');
  act(() => { vi.advanceTimersByTime(3000); });
  expect(now()).toEqual([true, true]);
  rerender(<OldScreen label="x" lang="pt" screen={null} />);
  expect(now()).toEqual([false, false]);
  act(() => { vi.advanceTimersByTime(3000); });
  expect(now()).toEqual([false, false]);
});

it('who may not see the screen is not asked to look at it, and reads no words of it', async () => {
  const { hear, store } = await openPage({ entries: [mine()] });
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  await hear(job(ID, 'unsure'));
  expect(page.getByText('Please look at the screen. Is it there?')).toBeTruthy();
  act(() => store.set({ sees: false }));
  const foot = document.querySelector<HTMLElement>('.ph-foot')!;
  expect(foot.textContent).toContain('Someone who sees the screen has to look.');
  expect(foot.textContent).not.toContain('Is it there?');
  expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Add another']);
  await hear({ ...job(ID, 'refused', { reason: 'CODIGO JA CADASTRADO' }), stateVersion: 40 } as never);
  expect(foot.textContent).toContain('The old program said no');
  expect(foot.textContent).not.toContain('CODIGO');
});

const base: Now = { ...atRest(true, [], 0), link: 'open', shop: true, shopId: 's', phone: { mode: 'cloud', machine: 'aws' } };
const at = (change: Partial<Now>, own = {}) => ({ ...base, ...change, page: { ...initial('s'), seq: 1, power: 'on' as const, needSnapshot: false, ...own } });

it('the desk and the phone say the same about the machine', () => {
  const both = (now: Now) => {
    const machine = machineOf(now);
    return [machine, statusOf(now, ID, words, sccv).title === whatNow({ now, form: customer, machine } as never, words.t)];
  };
  for (const sees of [true, false]) {
    expect(both(at({ sees }, { power: 'stop_asked' }))).toEqual(['off', true]);
    expect(both(at({ sees }, { power: 'stopped' }))).toEqual(['off', true]);
    expect(both(at({ sees }, { power: 'starting' }))).toEqual(['starting', true]);
    // A gap in the numbers, and the time until the new picture is here.
    expect(both(at({ sees }, { needSnapshot: true }))).toEqual(['checking', true]);
    expect(both(at({ sees, link: 'opening' }, { needSnapshot: true }))).toEqual(['checking', true]);
  }
  expect(machineOf(at({ sees: false }))).toBe('on');
  // The first picture ever is still on its way.
  expect(machineOf(at({ sees: true, askedAt: 1 }))).toBe('starting');
});

it('the glass says that the old computer is on to somebody who may not see its screen, and "starting" only while it starts', () => {
  const glass = (more: Partial<Now>, own: Partial<NonNullable<Now['page']>> = {}) => {
    const now = at(more, own);
    const { container, unmount } = render(<WordsContext value={words}><OldComputer state={{ now, form: customer, program: sccv, old: '1994', machine: machineOf(now), act: {} }} /></WordsContext>);
    const text = container.textContent;
    unmount();
    return text;
  };
  expect(glass({ sees: false })).toContain('The old computer is on');
  expect(glass({ sees: false })).not.toContain('Starting the old computer');
  expect(glass({ sees: false })).not.toContain('The old program is open');
  expect(glass({ sees: false }, { power: 'starting' })).toContain('Starting the old computer');
});

it('an older word takes no proof away, and a newer one does', () => {
  const entry = mine(undefined, { shopId: SHOP, tried: true, taken: true, heard: { version: 4, state: 'saved', on: { at: 7 } } });
  const start = seeded({ ...initial(SHOP), live: true, needSnapshot: false }, [entry]);
  const at = (job: Partial<JobInSnapshot>) => { const on = answered(start, { id: ID, kind: 'add', stateVersion: 1, ...job } as JobInSnapshot, { late: true }).proofs.get(ID); return typeof on === 'object' ? on.at : undefined; };
  expect([at({ state: 'waiting' }), at({ state: 'checking', stateVersion: 3 })]).toEqual([7, 7]);
  expect([at({ state: 'undone', stateVersion: 5 }), at({ state: 'refused', stateVersion: 5 })]).toEqual([undefined, undefined]);
});
