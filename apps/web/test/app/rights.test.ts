// What an outside review of the contract found in a page of this kind, each with its exact message. The line, its store and its words are the real
// ones, and every message goes through the contract. Only the database, the door and the socket are stand-ins.
import { ReceiptView, type Form, type JobInSnapshot } from '@1994/contract';
import undone from '@1994/contract/recorded/shapes/receipt-view-undo.json';
import { afterEach, expect, it, vi } from 'vitest';
import cases from '../../../../packages/contract/stories/receipts.json';
import { LetGo, type Now } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { screen } from '../../src/draft-assets/recorded';
import { hear } from '../../src/phone/hear';
import { agrees, isFor } from '../../src/phone/match';
import { initial } from '../../src/phone/page';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { goneRow, LATER, phone, table, waitingJob } from './real-line';

const words = await loadWords('en');
afterEach(() => vi.restoreAllMocks());
const first = cases[0]! as unknown as { sent: { values: Record<string, string> }; job: JobInSnapshot & { receipt: ReceiptView } };
const J = first.job;
const S = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const U5: JobInSnapshot = { id: J.id, kind: 'add', state: 'undone', stateVersion: 5 };
/** The shop does not answer now. */
const broken = async () => { throw { status: 0 }; };
/** The same number with the receipt of another entry: a damaged copy. */
const X = { ...J, receipt: { ...J.receipt, jobId: S } } as JobInSnapshot;
const sent: Mine = { id: J.id, kind: 'add', formId: 'customer', formVersion: 1, values: first.sent.values, send: first.sent.values, taken: true, tried: true };
/** J with one box more or less, or with another receipt. */
const withReceipt = (change: Partial<ReceiptView>, more: object = {}) => ({ ...J, ...more, receipt: { ...J.receipt, ...change } }) as JobInSnapshot;
const less = (key: string, hidden: string[] = []) => withReceipt({ hidden, fields: J.receipt.fields.filter((f) => f.key !== key) });
const formWith = (key: string, change: object | null): Form => ({ ...customer, fields: customer.fields.flatMap((f) => (f.key !== key ? [f] : change ? [{ ...f, ...change }] : [])) });
/** Somebody took an entry back, and somebody put an old copy of the book back. */
const undoOf = (targetJobId: string) => ({ id: S, kind: 'undo', state: 'saved', stateVersion: 4, receipt: { ...ReceiptView.parse(undone.value), jobId: S, rev: 9, targetJobId } }) as JobInSnapshot;
const { targetJobId: _, goneRowKey: __, laterJobsSame: ___, ...rest } = ReceiptView.parse(undone.value);
const RESTORE = { id: S, kind: 'restore', state: 'saved', stateVersion: 4, receipt: { ...rest, kind: 'restore', jobId: S, rev: 9, sameAsRev: 7 } } as JobInSnapshot;
const rowOf = (rowVersion: number, more: object = {}) => ({ rev: 8, formId: 'customer', key: '23', rowVersion, hash: String(rowVersion).repeat(64), copy: 'c'.repeat(64), values: { name: 'ANN SAMPLE' }, ...more });
const quiet = () => undefined;

async function open(entry: Partial<Mine> = {}) {
  const all = phone({ computer: true });
  const tab = all.open();
  let eventNo = 1;
  const machines = all.database.read_job;
  let said1: typeof machines | undefined;
  await tab.hear(table([], 1));
  tab.session.remember({ ...sent, shopId: all.opened[0], ...entry });
  tab.now.set({ mine: tab.session.mine() });
  /** A picture of the whole shop, under the rights that it names. */
  const picture = (jobs: unknown[], { rights = 1, head = 8 } = {}) => { if (all.database.read_job === said1) all.database.read_job = machines; return tab.hear({ ...table(jobs as JobInSnapshot[], head, ++eventNo), rightsVersion: rights } as never); };
  /** The database answers, and the page asked for it. It says so until the next picture. */
  const database = async (job: object | null) => { all.database.read_job = said1 = async () => job; await tab.line.read(J.id).catch(quiet); };
  const said = (now: Now = tab.now.get()) => statusOf(now, J.id, words, sccv);
  return { ...all, ...tab, picture, answer: database, said, key: () => said().key };
}

// ---------- H1: more or less to see ----------
it('H1. a higher number of rights in an answer about another entry makes everything old that was read before', async () => {
  const page = await open();
  await page.picture([J]);
  expect(page.said()).toMatchObject({ key: 'saved' });
  let give: (rows: unknown) => void = quiet;
  page.others.find_records = () => new Promise((done) => { give = done; });
  const search = expect(page.line.find('customer', 'ann')).rejects.toThrow(LetGo);
  page.database.read_job = async () => ({ ...U5, id: S, rightsVersion: 2 });
  await page.line.read(S).catch(quiet);
  give([rowOf(1)]);
  await search;
  const told = () => JSON.stringify([...page.now.get().page!.jobs.values()]);
  expect(told()).not.toContain('ANN SAMPLE');
  // The picture from before is late. It was made for what this person could see then.
  await page.picture([J]);
  expect(told()).not.toContain('ANN SAMPLE');
  expect(page.now.get().page!.needSnapshot).toBe(true);
  page.line.close();
});

it('H1. what was on its way keeps its number, and is asked for again under the new rights', async () => {
  const page = await open();
  await page.picture([]);
  const entry = { ...sent, id: crypto.randomUUID(), shopId: page.opened[0], taken: false, tried: false };
  page.database.add_job = () => new Promise(() => undefined);
  void page.save(entry).catch(quiet);
  await vi.waitFor(() => expect(page.sentTo()).toHaveLength(1));
  const asked: string[] = [];
  page.database.read_job = async (id) => { asked.push(id); return { ...waitingJob({ id, kind: 'add' }), rightsVersion: 2 }; };
  await page.picture([waitingJob({ id: entry.id, kind: 'add' })], { rights: 2 });
  await vi.waitFor(() => expect(statusOf(page.now.get(), entry.id, words, sccv).key).toBe('waiting'));
  expect(page.sentTo().map(({ id }) => id)).toEqual([entry.id]);
  expect(page.now.get().mine.find((e) => e.id === entry.id)).toMatchObject({ taken: true });
  page.line.close();
});

// ---------- H2: no right to the screen ----------
it('H2. a page that may not see the screen takes none, also when a machine sends one', async () => {
  const page = await open();
  await page.hear(screen('main-menu'));
  expect(page.now.get().page!.screen).toBeTruthy();
  page.gate.door = async () => Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: 'no_screen' });
  await page.newSocket();
  await page.picture([J]);
  await page.hear(screen('main-menu'));
  expect([page.now.get().page!.screen, page.now.get().page!.bytes, page.now.get().typed]).toEqual([undefined, undefined, undefined]);
  page.line.close();
});

// ---------- H3 and H4: one version has one content ----------
it.each([['a damaged copy beside it', [U5, X], 1], ['the damaged copy first', [X, U5], 1], ['more rights after it', [U5], 2]] as const)('H3. an entry that was taken back is not Saved again by an older word: %s', async (_, jobs, rights) => {
  const page = await open();
  await page.picture([...jobs]);
  await page.picture([J], { rights });
  expect(page.key()).not.toBe('saved');
  page.line.close();
});

it('H4. two things under one version: nobody can tell, whatever the book does, and a higher version ends it', async () => {
  const page = await open();
  await page.picture([J]);
  await page.answer({ ...U5, stateVersion: 4 });
  expect(page.key()).toBe('unsure');
  await page.picture([J], { head: 9 });
  expect(page.key()).toBe('unsure');
  await page.picture([{ ...J, stateVersion: 5 }], { head: 10 });
  expect(page.key()).toBe('saved');
  page.line.close();
});

it('a picture that is older than the page is no picture, and what it says of an entry is compared all the same', async () => {
  const page = await open();
  await page.picture([J], { head: 9 });
  await page.answer(J);
  expect(page.key()).toBe('saved');
  // The database goes on saying Saved.
  await page.hear(table([{ ...U5, stateVersion: 4 } as JobInSnapshot], 8, 1));
  expect(page.key()).toBe('unsure');
  await page.answer(J);
  expect(page.key()).toBe('unsure');
  page.line.close();
});

it('H4. the same entry twice in one picture with two names: no receipt in a picture is read, and the answer decides', async () => {
  const page = await open();
  await page.picture([J, withReceipt({ fields: J.receipt.fields.map((f) => (f.key === 'name' ? { ...f, found: 'BOB' } : f)) })]);
  expect(page.key()).toBe('unsure');
  await page.answer(J);
  expect(page.key()).toBe('saved');
  page.line.close();
});

it('the order of the boxes in a receipt is no content', async () => {
  const page = await open();
  await page.picture([J]);
  await page.picture([withReceipt({ fields: J.receipt.fields.toReversed() })]);
  expect(page.said()).toMatchObject({ key: 'saved' });
  page.line.close();
});

// ---------- torn, and the rights go up ----------
it('torn, more rights, the same Saved again: nobody can tell, also after the page is loaded again', async () => {
  const page = await open();
  await page.picture([J]);
  await page.answer({ ...U5, stateVersion: 4 });
  await page.picture([J], { rights: 2 });
  expect(page.key()).toBe('unsure');
  page.line.close();
  const next = page.open();
  await next.hear({ ...table([J], 8, 20), rightsVersion: 2 } as never);
  expect(statusOf(next.now.get(), J.id, words, sccv).key).toBe('unsure');
  await next.hear({ ...table([{ ...J, stateVersion: 5 }], 8, 21), rightsVersion: 2 } as never);
  expect(statusOf(next.now.get(), J.id, words, sccv).key).toBe('saved');
  next.line.close();
});

it('torn, more rights, a higher version: that one counts', async () => {
  const page = await open();
  await page.picture([J]);
  await page.answer({ ...U5, stateVersion: 4 });
  await page.picture([{ ...J, stateVersion: 5 }], { rights: 2 });
  expect(page.key()).toBe('saved');
  page.line.close();
});

it('Saved, more rights, the same version with one box that is hidden now: Saved, and not torn', async () => {
  const page = await open();
  await page.picture([J]);
  page.now.set({ form: formWith('phone', { hiddenFor: ['guest'] }) });
  await page.picture([less('phone', ['phone'])], { rights: 2 });
  expect(page.key()).toBe('saved');
  expect(page.now.get().page!.book.get(J.id)?.torn).toBeUndefined();
  page.line.close();
});

it('Saved under the first rights and Undone under the next, at one version: nobody can tell', async () => {
  const page = await open();
  await page.picture([J]);
  await page.picture([{ ...U5, stateVersion: 4 }], { rights: 2 });
  expect(page.key()).toBe('unsure');
  page.line.close();
});

// ---------- H5: a shop and a number together ----------
it('H5. an entry of another shop is not proven by a job with its number in this shop', async () => {
  const page = await open({ shopId: '1c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02' });
  await page.picture([J]);
  expect(page.key()).not.toBe('saved');
  expect(page.session.mine().find((e) => e.id === J.id)?.heard).toBeUndefined();
  page.line.close();
});

// ---------- H6, H7, M4, M5: what a receipt proves ----------
const both = (receipt: ReceiptView, mine: Parameters<typeof isFor>[1] = { kind: 'add', send: sent.send }, form: Form = customer) => agrees(receipt, form) && isFor(receipt, mine, form);
const change = (key: string, to: object) => ({ ...J.receipt, fields: J.receipt.fields.map((f) => (f.key === key ? { key, ...to } : f)) }) as ReceiptView;
it('H6. a box that is kept from this person, and stands there all the same, proves nothing. An undo shows no box', () => {
  expect(both(J.receipt)).toBe(true);
  expect(both(J.receipt, undefined, formWith('phone', { hiddenFor: ['guest'] }))).toBe(false);
  const undo = ReceiptView.parse(undone.value);
  const wish = { kind: 'undo', send: {}, of: undo.targetJobId, goneRow: undo.goneRowKey } as const;
  expect(both(undo, wish)).toBe(true);
  expect(both({ ...undo, fields: [{ key: 'name', found: 'ALICE' }] }, wish)).toBe(false);
  expect(both({ ...undo, hidden: ['name'] }, wish)).toBe(false);
});

it('H7. "the screen cannot show it" excuses a missing picture and never another one', () => {
  expect(both(change('group', { asked: 'N', shown: 'S', found: 'N', notSeenOnScreen: true }))).toBe(false);
  const { phone: _, ...without } = sent.send;
  expect(both(change('phone', { asked: '', shown: 'OTHER', found: '', notSeenOnScreen: true }), { kind: 'add', send: without })).toBe(false);
  expect(both(change('name', { asked: 'ANN SAMPLE', found: 'ANN SAMPLE', notSeenOnScreen: true }))).toBe(true);
});

it('M4. a box that was sent and has left the form since is no fault, and a hidden one that the form does not hide is', () => {
  const gone = { ...J.receipt, fields: J.receipt.fields.filter((f) => f.key !== 'phone') };
  expect(both(gone, undefined, formWith('phone', null))).toBe(true);
  expect(both({ ...gone, hidden: ['phone'] })).toBe(false);
});

it('M5. a change proves the boxes that were asked for and no other, and says when it changed a hidden one', () => {
  const name = { key: 'name', asked: 'ANNA', shown: 'ANNA', found: 'ANNA' };
  const edit = { ...J.receipt, kind: 'edit', rowsBefore: 23, rowsAfter: 23, fields: [name] } as ReceiptView;
  const wish = { kind: 'edit', send: { name: 'ANNA' }, row: { key: '23' } } as const;
  expect(both(edit, wish)).toBe(true);
  expect(both({ ...edit, fields: [name, { key: 'phone', asked: '999', shown: '999', found: '999' }] }, wish)).toBe(false);
  const two = { ...wish, send: { name: 'ANNA', phone: '999' } };
  const hides = formWith('phone', { hiddenFor: ['guest'] });
  expect(both({ ...edit, hidden: ['phone'] }, two, hides)).toBe(false);
  expect(both({ ...edit, hidden: ['phone'], restricted: true }, two, hides)).toBe(true);
});

// ---------- H8 and H9: what was seen is what is sent ----------
it('H8. a change goes out on the version that the person saw, and not on a newer one', async () => {
  const page = await open();
  await page.picture([J]);
  page.others.find_records = async () => [rowOf(3)];
  await page.line.find('customer', '23');
  const row = { key: '23', rowVersion: 2, seenHash: 'b'.repeat(64) };
  await page.save({ ...sent, id: crypto.randomUUID(), kind: 'edit', shopId: page.opened[0], send: { name: 'ANNA' }, row, taken: false, tried: false }).catch(quiet);
  const edits = page.calls.filter(([name]) => name === 'add_job').map(([, { job }]) => (job as { editsRow: object }).editsRow);
  expect(edits).toEqual([row]);
  page.line.close();
});

it.each([['another record', { key: '24', before: { code: '24' } }], ['no number in its boxes', { before: {} }], ['another file', { file: 'OTHER.DBF' }]])('H9. a list of what an undo takes away that names %s is not shown and not sent', async (_, wrong) => {
  const page = await open();
  await page.picture([J]);
  const preview = { previewId: crypto.randomUUID(), targetJobId: J.id, expectedHead: 8, gone: [{ ...goneRow, key: '23', before: { code: '23' } }], laterJobs: 0, endsAt: LATER };
  const bad = { ...preview, gone: [{ ...goneRow, key: '23', before: { code: '23' }, ...wrong }] };
  page.others.preview_undo = async () => preview;
  await expect(page.line.previewUndo(J.id)).resolves.toMatchObject({ gone: [{ key: '23' }] });
  page.others.preview_undo = async () => bad;
  await expect(page.line.previewUndo(J.id)).rejects.toThrow();
  await expect(page.line.undo(bad)).rejects.toThrow();
  expect(page.calls.filter(([name]) => name === 'request_undo')).toEqual([]);
  page.line.close();
});

// ---------- the medium ones ----------
it('M1. an answer under older rights proves nothing, and its version counts', async () => {
  const page = await open();
  await page.picture([J], { rights: 2 });
  page.database.read_job = async () => ({ ...U5, rightsVersion: 1 });
  void page.line.read(J.id).catch(quiet);
  await vi.waitFor(() => expect(page.now.get().page!.book.get(J.id)?.version).toBe(5));
  expect(page.now.get().page!.book.get(J.id)?.version).toBe(5);
  expect(page.key()).toBe('refreshing');
  page.line.close();
});

it('M2. a receipt that is too large is "could not tell" at once, and the whole one of the same version ends that', async () => {
  const page = await open();
  await page.picture([J]);
  const { receipt: _, ...bare } = J;
  await page.answer({ ...bare, receiptTooLarge: true });
  expect(page.key()).toBe('unsure');
  await page.answer(J);
  expect(page.key()).toBe('saved');
  page.line.close();
});

it('M3. a damaged copy says how far the entry is and nothing more, so the good one of the same version counts', async () => {
  const page = await open();
  await page.picture([{ ...X, stateVersion: 5 }]);
  expect(page.key()).toBe('unsure');
  // A picture that does not name it is a reason to ask once more.
  page.database.read_job = async () => ({ ...J, stateVersion: 5 });
  await page.picture([]);
  expect(page.key()).toBe('saved');
  page.line.close();
});

it('M6. the machine is called for the number that the shop gave', async () => {
  const page = await open();
  await page.picture([]);
  const entry = { ...sent, id: crypto.randomUUID(), shopId: page.opened[0], taken: false, tried: false };
  page.rings.length = 0;
  await page.save(entry);
  expect(page.rings).toEqual([entry.id]);
  page.line.close();
});

it('M8. a shop that ended says nothing about an entry that was on its way: it keeps its number and its shop', async () => {
  const page = await open();
  await page.picture([]);
  const entry = { ...sent, id: crypto.randomUUID(), shopId: page.opened[0], taken: false, tried: false };
  page.database.add_job = async () => { throw { status: 410, code: 'PT410', details: 'shop_ended' }; };
  await page.save(entry).catch(quiet);
  await page.is('ended');
  const kept = page.session.mine().find((e) => e.id === entry.id);
  expect(kept).toMatchObject({ id: entry.id, shopId: entry.shopId, send: entry.send });
  expect([kept?.refused, kept?.gone]).toEqual([undefined, undefined]);
  page.line.close();
});

it('M9. more records than the contract allows are no answer, and the two other refusals have words of their own', async () => {
  const page = await open();
  await page.picture([J]);
  page.others.find_records = async () => Array.from({ length: 51 }, (_, n) => rowOf(1, { key: String(n + 1) }));
  await expect(page.line.find('customer', 'ann')).rejects.toThrow();
  for (const [details, says] of [['search_too_wide', 'findWide'], ['answer_too_large', 'findLarge']] as const) {
    page.others.find_records = async () => { throw { status: 422, code: 'PT422', details }; };
    await expect(page.line.find('customer', 'ann')).rejects.toMatchObject({ says });
  }
  page.line.close();
});

it('M13. Saved says when a hidden part was changed, and when the old program finds the record only by its number', async () => {
  const page = await open();
  await page.picture([withReceipt({ notInIndex: [{ file: 'CVBCLIEN.DBF', index: 'CLINOME', key: '23', sameAs: '7' }] })]);
  expect(JSON.stringify(page.said())).toContain(words.t('byNumber'));
  page.line.close();
  const edit = await open({ kind: 'edit', send: { name: 'ANNA', phone: '999' }, values: { name: 'ANNA', phone: '999' }, row: { key: '23', rowVersion: 2, seenHash: 'b'.repeat(64) } });
  edit.now.set({ form: formWith('phone', { hiddenFor: ['guest'] }) });
  const name = { key: 'name', asked: 'ANNA', shown: 'ANNA', found: 'ANNA' };
  await edit.picture([withReceipt({ kind: 'edit', rowsBefore: 23, rowsAfter: 23, fields: [name], hidden: ['phone'], restricted: true }, { kind: 'edit' })]);
  expect(edit.key()).toBe('saved');
  expect(JSON.stringify(edit.said())).toContain(words.t('partHidden'));
  edit.line.close();
});

it('a number that is written with a point says nothing: the line is read as the contract says, and by nothing else', () => {
  const text = JSON.stringify({ shopId: S, fence: 1, seq: 2, headRev: 9, t: 'job', ...U5 });
  expect(hear(text, initial(S))).toMatchObject({ event: { state: 'undone', stateVersion: 5 } });
  expect(hear(text.replace('"stateVersion":5', '"stateVersion":5.0'), initial(S))).toEqual({ lost: true });
  expect(hear(text.replace('{', '{"__proto__":{},'), initial(S))).toEqual({ lost: true });
});

it('a line that opens asks the browser if there is a network, because nobody told it what happened before', () => {
  const all = phone();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const without = all.open();
  expect(without.now.get().phone.offline).toBe(true);
  without.line.close();
  online.mockReturnValue(true);
  const again = all.open();
  expect(again.now.get().phone.offline).toBe(false);
  again.line.close();
});

it.each([['an older word', { ...U5, stateVersion: 1, rightsVersion: 1 }], ['that there is no such entry', null]])('an answer to a question from before the newest picture proves nothing and raises nothing: %s', async (_, old) => {
  const page = await open();
  await page.picture([J]);
  const waits: ((job: object | null) => void)[] = [];
  page.database.read_job = () => new Promise((done) => { waits.push(done as never); });
  const read = page.line.read(J.id).catch(quiet);
  await vi.waitFor(() => expect(waits).toHaveLength(1));
  await page.picture([J]);
  expect(page.key()).toBe('refreshing');
  waits[0]!(old);
  // After an answer that is older than the page it waits a little.
  await vi.waitFor(async () => { await page.after(500).catch(quiet); expect(waits).toHaveLength(2); });
  expect(page.key()).toBe('refreshing');
  expect(page.now.get().page!.rights).toBe(1);
  waits[1]!({ ...U5, rightsVersion: 1 });
  await vi.waitFor(() => expect(page.key()).toBe('undone'));
  await read;
  page.line.close();
});

const U4 = { ...U5, stateVersion: 4 };
const { receipt: _none, ...bareJ } = J;
const SPOILED = [['damaged', X], ['missing', bareJ], ['too large', { ...bareJ, receiptTooLarge: true }]] as const;
it.each(SPOILED)('another state after one whose receipt was %s is torn too', async (_, spoiled) => {
  const page = await open();
  await page.picture([spoiled]);
  await page.picture([U4]);
  expect(page.key()).toBe('unsure');
  await page.answer(U5);
  expect(page.key()).toBe('undone');
  page.line.close();
});
it.each(SPOILED)('the state counts also when the receipt beside it is %s', async (_, spoiled) => {
  const page = await open();
  page.database.read_job = broken;
  await page.picture([spoiled]);
  // Nobody reads the receipt of a picture, so it says nothing against the entry, and nothing for it.
  expect(page.key()).toBe('checking');
  await page.answer(J);
  expect(page.key()).toBe('saved');
  page.database.read_job = broken;
  await page.picture([spoiled]);
  expect(page.key()).toBe('refreshing');
  await page.picture([U4]);
  expect(page.key()).toBe('unsure');
  await page.answer(J);
  expect(page.key()).toBe('unsure');
  await page.answer(U5);
  expect(page.key()).toBe('undone');
  page.line.close();
});

it.each([['one version', [J]], ['two contents', [J, { ...J, ...U4, receipt: undefined }]]])('a number that the shop does not have begins again at its first version, after %s', async (_, before) => {
  const page = await open();
  await page.picture(before);
  await page.answer(null);
  expect(page.key()).toBe('unsure');
  const begun = { ...bareJ, state: 'waiting', stateVersion: 1, queuePosition: 0, rightsVersion: 1 };
  page.database.add_job = async () => { page.database.read_job = async () => begun; return begun; };
  // The tap on "Save it again".
  await page.line.ask(J.id, true);
  await vi.waitFor(() => expect(page.now.get().page!.jobs.get(J.id)).toMatchObject({ state: 'waiting', stateVersion: 1 }), { timeout: 3000 });
  page.database.read_job = async () => ({ ...J, stateVersion: 2 });
  await page.picture([{ ...J, stateVersion: 2 }]);
  expect(page.key()).toBe('saved');
  page.line.close();
});

const reads = async (page: Awaited<ReturnType<typeof open>>) => {
  const waits: ((job: object | null) => void)[] = [];
  page.database.read_job = () => new Promise((done) => { waits.push(done as never); });
  return { waits, asked: async (n: number) => { void page.line.read(J.id).catch(quiet); await vi.waitFor(() => expect(waits).toHaveLength(n)); } };
};
const typing = { t: 'job', ...bareJ, state: 'typing', stateVersion: 2 };
it.each([
  ['a higher version', { ...U5, rightsVersion: 1 }, typing, 'checking'],
  ['no such entry', null, typing, 'typing'],
  ['a higher version after a word that nobody can read', { ...U5, rightsVersion: 1 }, { ...typing, state: 'eaten' }, 'checking'],
])('an answer that is older than a message about its entry is no proof: %s', async (_, old, word, key) => {
  const page = await open();
  await page.picture([{ ...bareJ, state: 'waiting', stateVersion: 1, queuePosition: 0 }]);
  const { waits, asked } = await reads(page);
  await asked(1);
  await page.hear({ headRev: 8, ...word } as never);
  waits[0]!(old);
  await vi.waitFor(() => expect(waits.length).toBeGreaterThan(1));
  expect(page.key()).toBe(key);
  expect(page.now.get().page!.rights).toBe(1);
  page.line.close();
});
/** Saved, a question on its way, and then a picture, which can hide something. So the answer to that question is late. */
const late = async (job: object | null, word?: object) => {
  const page = await open();
  await page.picture([J]);
  expect(page.key()).toBe('saved');
  const { waits, asked } = await reads(page);
  await asked(1);
  if (word) await page.hear({ headRev: 8, ...word } as never); else await page.picture([J]);
  expect(page.key()).toBe('refreshing');
  waits[0]!(job);
  // It is asked about again, but not when two things were said under one version.
  await vi.waitFor(async () => { await page.after(500).catch(quiet); expect(waits.length > 1 || page.key() === 'unsure').toBe(true); });
  return { ...page, waits };
};
it.each([
  ['a higher version', { ...U5, rightsVersion: 1 }, 'refreshing'],
  ['a higher version that is Saved as well', { ...J, stateVersion: J.stateVersion + 1, rightsVersion: 1 }, 'refreshing'],
  ['another state under the same version', { ...U5, stateVersion: J.stateVersion, rightsVersion: 1 }, 'unsure'],
] as const)('a late answer takes Saved away and gives nothing, and its version is known from then on: %s', async (_, job, key) => {
  const page = await late(job);
  expect(page.key()).toBe(key);
  expect(page.now.get().page!.book.get(J.id)!.version).toBe(job.stateVersion);
  expect(page.now.get().page!.jobs.get(J.id)).not.toHaveProperty('receipt');
  // The same word as before, from before that answer. It cannot bring Saved back.
  await page.hear({ headRev: 8, t: 'job', ...J } as never);
  expect(page.key()).toBe(key);
  page.line.close();
});
it('after a late answer the next answer in time says what is true', async () => {
  const page = await late({ ...U5, rightsVersion: 1 });
  page.waits[1]!({ ...U5, rightsVersion: 1 });
  await vi.waitFor(() => expect(page.key()).toBe('undone'));
  page.line.close();
});
it('what a late answer made doubtful is asked about again, also when the next question gets no answer', async () => {
  const page = await late({ ...U5, rightsVersion: 1 });
  page.waits[1]!({});
  await vi.waitFor(() => page.after(500));
  await vi.waitFor(() => expect(page.waits).toHaveLength(3));
  page.waits[2]!({ ...U5, rightsVersion: 1 });
  await vi.waitFor(() => expect(page.key()).toBe('undone'));
  page.line.close();
});
it.each([
  ['the same one', { ...J, rightsVersion: 1 }], ['an older one', { ...U5, stateVersion: 1, rightsVersion: 1 }], ['no such entry', null],
])('a late answer that says nothing newer changes nothing, and the next one in time proves it again: %s', async (_, job) => {
  const page = await late(job);
  expect(page.key()).toBe('refreshing');
  page.waits[1]!({ ...J, rightsVersion: 1 });
  await vi.waitFor(() => expect(page.key()).toBe('saved'));
  page.line.close();
});
it('a higher number of rights counts in a late answer too, and nothing of its content does', async () => {
  const page = await late({ ...U5, rightsVersion: 2 });
  expect(page.now.get().page).toMatchObject({ rights: 2, needSnapshot: true });
  expect(page.key()).toBe('refreshing');
  expect(page.now.get().page!.book.get(J.id)!.version).toBe(U5.stateVersion);
  page.line.close();
});
it('a line that is closed asks nothing more, and what was on its way to it counts for nothing', async () => {
  const page = await open();
  const entry = { ...sent, id: crypto.randomUUID(), shopId: page.opened[0] };
  page.session.remember(entry); page.now.set({ mine: page.session.mine() });
  let asked = 0;
  let land = (_: object) => {};
  page.database.read_job = () => { asked++; return new Promise((done) => { land = done; }); };
  const read = page.line.read(entry.id).then(() => 'answered', () => 'let go');
  await vi.waitFor(() => expect(asked).toBe(1));
  const before = JSON.stringify(page.session.mine());
  page.line.close();
  land({ id: entry.id, kind: 'add', state: 'undone', stateVersion: 5, rightsVersion: 1, queuePosition: 0 });
  expect(await read).toBe('let go');
  expect(JSON.stringify(page.session.mine())).toBe(before);
  expect(await page.line.read(entry.id).then(() => 'answered', () => 'let go')).toBe('let go');
  expect(asked).toBe(1);
});
it('a question begins when it goes out, and not while it waits for a send that is on its way', async () => {
  const page = await open();
  let landed = (_: object) => {};
  page.database.add_job = () => new Promise((done) => { landed = done; });
  const entry = { ...sent, id: crypto.randomUUID(), shopId: page.opened[0], taken: undefined, tried: undefined };
  page.session.remember(entry); page.session.wait(entry); page.now.set({ mine: page.session.mine() });
  void page.line.send(entry).catch(quiet);
  await vi.waitFor(() => expect(page.sentTo()).toHaveLength(1));
  const answers = [null];
  let asked = 0;
  page.database.read_job = async (id) => { if (id === J.id) return J; asked++; if (!answers.length) throw Error('no network'); return answers.pop()!; };
  const read = page.line.read(entry.id).catch(quiet);
  const other = { id: entry.id, kind: 'add', state: 'waiting', stateVersion: 1, queuePosition: 0 };
  await page.picture([J, other]);
  landed({ ...other, rightsVersion: 1 });
  await read;
  // It went out after the picture and after the answer to the send, so this no counts, and nobody asks a second time.
  expect(asked).toBe(1);
  expect(page.session.mine().find((e) => e.id === entry.id)).toMatchObject({ gone: true });
  page.line.close();
});
it('a message that nobody can read can be about every entry, so each answer on its way is late', async () => {
  const page = await late({ ...J, rightsVersion: 1 }, { t: 'from_next_year' });
  expect(page.key()).not.toBe('saved');
  page.line.close();
});
it.each([['the same book and nothing lost', [], 'refreshing'], ['a message that nobody can read', [{ t: 'from_next_year' }], 'refreshing']] as const)('an entry that the next picture does not name, after %s', async (_, words, key) => {
  const page = await open();
  await page.picture([J]);
  page.database.read_job = () => new Promise(() => undefined);
  await page.hear(...words as unknown as never[]);
  await page.picture([]);
  expect(page.key()).toBe(key);
  page.line.close();
});
it('on a line without a picture a message brings its version and its state, and its receipt is compared with nothing', async () => {
  const page = await open();
  await page.picture([J]);
  await page.newSocket();
  await page.hear({ t: 'job', headRev: 8, ...less('address', ['address']) } as never);
  await page.picture([J]);
  expect(page.key()).toBe('saved');
  page.line.close();
});
it('a picture under older rights says nothing, and its line is given up', async () => {
  const page = await open();
  await page.picture([J], { rights: 2 });
  await page.picture([U5], { rights: 1 });
  expect(page.sockets.at(-1)!.close).toHaveBeenCalled();
  expect(page.now.get().page!.book.get(J.id)).toMatchObject({ version: 4, state: 'saved' });
  await page.newSocket();
  await page.picture([J], { rights: 2 });
  expect(page.key()).toBe('saved');
  page.line.close();
});
it('higher rights in an answer bring one new line at once, and that one is left alone until its first picture, or until it speaks for older rights', async () => {
  const page = await open();
  await page.picture([J]);
  const before = page.sockets.length;
  await page.answer({ ...J, rightsVersion: 2 });
  await vi.waitFor(() => expect(page.sockets).toHaveLength(before + 1));
  await page.answer({ ...J, rightsVersion: 2 });
  expect(page.sockets).toHaveLength(before + 1);
  await page.picture([J], { rights: 1 });
  expect(page.sockets.at(-1)!.close).toHaveBeenCalled();
  expect(page.now.get().page!.needSnapshot).toBe(true);
  await page.newSocket();
  await page.picture([J], { rights: 2 });
  expect(page.key()).toBe('saved');
  page.line.close();
});
it('only one question about an entry is on its way, and what comes up meanwhile starts one more after it', async () => {
  const page = await open();
  await page.picture([J]);
  const { waits, asked } = await reads(page);
  await asked(1);
  const three = () => [1, 2, 3].map(() => page.line.read(J.id).then(() => 'answered'));
  // After two pictures each of them needs a newer answer than the one on its way.
  await page.picture([J]);
  const more = three();
  await page.picture([J]);
  more.push(...three());
  await new Promise((done) => setTimeout(done, 20));
  expect(waits).toHaveLength(1);
  waits[0]!({ ...J, rightsVersion: 1 });
  await vi.waitFor(() => expect(waits).toHaveLength(2));
  // Nobody said anything since the second one went out, so its answer is enough for these too.
  more.push(...three());
  waits[1]!({ ...U5, rightsVersion: 1 });
  expect(await Promise.all(more)).toEqual(Array(9).fill('answered'));
  expect(page.key()).toBe('undone');
  await new Promise((done) => setTimeout(done, 20));
  expect(waits).toHaveLength(2);
  page.line.close();
});
it('a question without an answer ends after a while, and then the next one goes out', async () => {
  const page = await open();
  await page.picture([J]);
  const { waits, asked } = await reads(page);
  await asked(1);
  await page.picture([J]);
  const next = page.line.read(J.id).catch(quiet);
  await page.after(25000);
  await next;
  await page.after(500);
  await vi.waitFor(() => expect(waits).toHaveLength(2));
  // The first answer comes after all. It is late: no proof, and its version is known from then on.
  waits[0]!({ ...U5, rightsVersion: 1 });
  await vi.waitFor(() => expect(page.now.get().page!.book.get(J.id)!.version).toBe(5));
  expect(page.key()).toBe('refreshing');
  waits[1]!({ ...J, rightsVersion: 1 });
  await vi.waitFor(() => expect(waits).toHaveLength(3));
  expect(page.key()).toBe('refreshing');
  waits[2]!({ ...U5, rightsVersion: 1 });
  // The machine said nothing in all this time either, so the line is over and the word stands with its time.
  await vi.waitFor(() => expect(page.key()).toBe('undone_at'));
  page.line.close();
});
it.each([
  ['a saved restore', async (page: Awaited<ReturnType<typeof open>>) => page.hear({ t: 'job', headRev: 9, ...RESTORE } as never)],
  ['a saved undo of this entry', async (page: Awaited<ReturnType<typeof open>>) => page.hear({ t: 'job', headRev: 9, ...undoOf(J.id) } as never)],
  ['a saved undo that nobody can read', async (page: Awaited<ReturnType<typeof open>>) => page.hear({ t: 'job', headRev: 9, ...undoOf(J.id), receipt: { ms: 'x' } } as never)],
  ['a new line', async (page: Awaited<ReturnType<typeof open>>) => page.newSocket()],
] as const)('%s can be about this entry, so an answer on its way is late, and nobody says Saved', async (_, happens) => {
  const page = await open();
  await page.picture([J]);
  const { waits, asked } = await reads(page);
  await asked(1);
  await happens(page);
  if (_ !== 'a new line') expect(page.key()).toBe('refreshing');
  waits[0]!({ ...J, rightsVersion: 1 });
  await vi.waitFor(() => expect(waits).toHaveLength(2));
  page.line.close();
});
it.each([['a message', 'hear'], ['an answer of the database', 'read'], ['a picture of the same book', 'picture']])('%s tells of a saved undo: its own entry is asked about, and only a picture touches a neighbour too', async (_, way) => {
  for (const [target, key] of [[crypto.randomUUID(), way === 'picture' ? 'refreshing' : 'saved'], [J.id, 'refreshing']] as const) {
    const page = await open();
    await page.picture([J], { head: 9 });
    expect(page.key()).toBe('saved');
    page.database.read_job = async (id) => (id === S ? { ...undoOf(target), rightsVersion: 1 } : new Promise(() => undefined)) as never;
    if (way === 'hear') await page.hear({ t: 'job', headRev: 9, ...undoOf(target) } as never);
    else if (way === 'read') await page.line.read(S);
    else await page.picture([undoOf(target)], { head: 9 });
    expect(page.key()).toBe(key);
    page.line.close();
  }
});
it.each([['undo', undoOf(J.id)], ['restore', RESTORE]])('the %s is heard from the database, and the older message "saved" of the entry comes after it: nobody says Saved', async (_, word) => {
  const page = await open();
  await page.picture([], { head: 7 });
  page.database.read_job = async (id) => (id === S ? { ...word, rightsVersion: 1 } : new Promise(() => undefined)) as never;
  await page.line.read(S);
  await page.hear({ t: 'job', headRev: 8, ...bareJ, ...J } as never);
  expect(page.key()).toBe('checking');
  await page.picture([J], { head: 8 });
  expect(page.key()).toBe('checking');
  page.line.close();
});
it('a saved restore can bring back what was taken back, so nobody says Undone before there is a new word', async () => {
  const page = await open();
  await page.picture([U5], { head: 8 });
  expect(page.key()).toBe('undone');
  page.database.read_job = broken;
  await page.hear({ t: 'job', headRev: 9, ...RESTORE } as never);
  expect(page.key()).toBe('refreshing');
  page.database.read_job = async () => ({ ...U5, rightsVersion: 1 });
  await page.line.read(J.id);
  expect(page.key()).toBe('undone');
  page.line.close();
});
it.each(['undo', 'restore'] as const)('the saved %s comes in an answer and nobody can read its receipt: every Saved goes, no word of the line brings it back, and one answer does', async (kind) => {
  const page = await open();
  await page.picture([J], { head: 8 });
  let works = false;
  let asked = 0;
  page.database.read_job = async (id) => {
    if (id === S) return { id: S, kind, state: 'saved', stateVersion: 4, receipt: { ms: 'x' }, rightsVersion: 1 };
    asked++;
    return works ? J : broken();
  };
  await page.line.read(S).catch(quiet);
  expect(page.key()).toBe('refreshing');
  await page.hear({ t: 'job', headRev: 8, ...bareJ, ...J } as never);
  await page.picture([J], { head: 9 });
  // It waits now, because the shop did not answer. Nobody asks for each word.
  expect([page.key(), asked]).toEqual(['refreshing', 1]);
  works = true;
  await page.line.read(J.id);
  expect([page.key(), asked]).toEqual(['saved', 2]);
  page.line.close();
});
it('something was lost and the new picture never comes: one answer about the entry gives Saved with its time, and nobody asks again', async () => {
  const page = await open();
  await page.picture([J], { head: 8 });
  page.database.read_job = broken;
  await page.hear({ t: 'nothing' } as never);
  expect(page.key()).toBe('refreshing');
  let asked = 0;
  page.database.read_job = async () => { asked++; return { ...J, rightsVersion: 1 }; };
  await page.line.read(J.id);
  expect(page.now.get().page!.needSnapshot).toBe(true);
  expect(page.key()).toBe('saved_at');
  expect(asked).toBe(1);
  page.line.close();
});
it('a saved restore, and one answer about the entry is enough for Saved', async () => {
  const page = await open();
  await page.picture([J], { head: 8 });
  page.database.read_job = broken;
  await page.hear({ t: 'job', headRev: 9, ...RESTORE } as never);
  expect(page.key()).toBe('refreshing');
  page.database.read_job = async () => ({ ...J, rightsVersion: 1 });
  await page.line.read(J.id);
  expect(page.key()).toBe('saved');
  page.line.close();
});
it('a saved restore in an answer of the database takes every Saved away until the next answer, and only the first time', async () => {
  const page = await open();
  await page.picture([J], { head: 9 });
  let works = false;
  page.database.read_job = async (id) => (id === S ? { ...RESTORE, rightsVersion: 1 } : works ? J : broken());
  await page.line.read(S);
  expect(page.key()).toBe('refreshing');
  works = true;
  await vi.waitFor(() => page.after(500));
  await vi.waitFor(() => expect(page.key()).toBe('saved'));
  await page.line.read(S);
  expect(page.key()).toBe('saved');
  page.line.close();
});
it('the receipt of a late answer is compared before it goes: another one under the same version is a contradiction', async () => {
  const page = await late({ ...withReceipt({ ms: J.receipt.ms + 1 }), rightsVersion: 1 });
  expect(page.key()).toBe('unsure');
  page.line.close();
});

it('a picture with more entries than a shop can have is one that nobody can read', () => {
  const many = (n: number) => JSON.stringify({ shopId: S, fence: 1, seq: 1, ...table(Array.from({ length: n }, (_, at) => ({ id: crypto.randomUUID(), kind: 'add', state: 'waiting', stateVersion: 1, queuePosition: at })) as JobInSnapshot[], 8) });
  const page = initial(S);
  expect(hear(many(61), page)).toHaveProperty('event');
  expect(hear(many(62), page)).toEqual({ lost: true });
});

it('an entry that the shop did not find is asked about again when a new picture has it', async () => {
  const page = await open();
  await page.picture([J]);
  await page.answer(null);
  expect(page.key()).toBe('unsure');
  page.database.read_job = async () => ({ ...J, rightsVersion: 1 });
  await page.newSocket();
  await page.picture([J]);
  await vi.waitFor(() => expect(page.key()).toBe('saved'));
  page.line.close();
});

it('a page that cannot tell what became of an undo asks the shop about it, and sends no second one for the next yes', async () => {
  const page = await open();
  await page.picture([J]);
  const row = { ...goneRow, key: J.receipt.changedRowKey!, before: { code: J.receipt.changedRowKey! } };
  const yes = (previewId: string) => page.line.undo({ previewId, targetJobId: J.id, expectedHead: 8, gone: [row], laterJobs: 0, endsAt: LATER });
  const asked: string[] = [];
  const waiting = (id: string) => waitingJob({ id, kind: 'undo' });
  page.others.request_undo = async ({ request_id: id }) => { asked.push(id as string); return waiting(id as string); };
  page.database.read_job = async (id) => (id === J.id ? J : waiting(id));
  await yes(S);
  // Two things under one version: here it is a word that nobody can use.
  await page.picture([J, { ...waiting(asked[0]!), state: 'typing' }]);
  await page.picture([J, { ...waiting(asked[0]!), state: 'checking' }]);
  expect(page.now.get().page!.jobs.get(asked[0]!)?.state).toBe('unsure');
  await yes(crypto.randomUUID()).catch(quiet);
  expect(asked).toHaveLength(1);
  page.line.close();
});
