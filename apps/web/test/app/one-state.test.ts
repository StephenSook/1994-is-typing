// What is known of one job: sent, seen saved, gone, tried again, taken back. Each word about it stands on an answer that came after the question.
import { expect, it, vi } from 'vitest';
import type { JobAnswer, UndoPreview } from '@1994/contract';
import { told } from '../../src/app/now';
import { fits } from '../../src/phone/match';
import { initial } from '../../src/phone/page';
import { answer } from '../../src/phone/store';
import { sccv } from '../../src/app/programs/sccv';
import { mayBeIn } from '../../src/app/twice';
import { originOf } from '../../src/app/again';
import { open as question } from '../../src/desk/history/asked';
import { statusOf } from '../../src/app/usePhone';
import { receiptFor } from '../../src/draft-assets/recorded';
import { loadWords } from '../../src/words';
import { ID, mine } from './open-page';
import { goneRow, LATER, phone, table, waitingJob } from './real-line';

const words = await loadWords('en');
type Page = ReturnType<ReturnType<typeof phone>['open']>;
const key = ({ now }: Page, id = ID) => statusOf(now.get(), id, words, sccv).key;
const preview = (expectedHead: number): UndoPreview => ({ previewId: crypto.randomUUID(), targetJobId: ID, expectedHead, gone: [goneRow], laterJobs: 0, endsAt: LATER });

async function saved() {
  const all = phone({ computer: true });
  const page = all.open();
  const receipt = { ...receiptFor(ID, mine().send), rev: 8 };
  const job = { ...waitingJob({ id: ID, kind: 'add' }), state: 'saved', stateVersion: 4, queuePosition: undefined, receipt } as never;
  await page.hear(table([], 7));
  await page.save(mine());
  await vi.waitFor(() => expect(all.sentTo()).toHaveLength(1));
  await page.hear(table([job], 8));
  expect(key(page)).toBe('saved');
  return { ...all, page, job };
}

it('an entry that was Saved and is missing later is "could not tell", also when the newest list no longer names it, and its words are not new ones', async () => {
  const { page, database } = await saved();
  database.read_job = async () => null;
  await page.hear(table([], 9));
  expect(await page.line.read(ID)).toBe(false);
  expect(key(page)).toBe('unsure');
  const entry = page.session.mine().find((e) => e.id === ID)!;
  expect(mayBeIn(page.now.get(), page.session, originOf(entry))).toEqual([ID]);
  page.line.close();
});

it('a new try does not bring the old receipt back', async () => {
  const { page, database, job } = await saved();
  database.read_job = async () => null;
  await page.line.read(ID);
  expect(key(page)).toBe('unsure');
  let answer: (job: unknown) => void = () => undefined;
  let asked = 0;
  database.read_job = () => new Promise((done) => { asked++; answer = done; });
  // The tap on "Save it again".
  void page.line.ask(ID, true);
  await vi.waitFor(() => expect(key(page)).toBe('refreshing'));
  // The machine only says again what it said before the question.
  await page.hear(table([job], 8, 9));
  expect(key(page)).toBe('checking');
  await vi.waitFor(() => expect(asked).toBe(1));
  answer(job);
  await vi.waitFor(() => expect(key(page)).toBe('saved'));
  page.line.close();
});

it('a browser that cannot write it down still says what it knows', async () => {
  const { page, full, database } = await saved();
  database.read_job = async () => null;
  full.of = (name) => name.startsWith('1994:');
  await page.line.read(ID);
  expect(key(page)).toBe('unsure');
  page.now.set({ mine: page.session.mine() });
  expect(key(page)).toBe('unsure');
  page.line.close();
});

it('an undo whose answer got lost keeps its number over a reload, so the same preview is asked for once', async () => {
  const { page, open, others, database, calls, job } = await saved();
  others.request_undo = () => Promise.reject({ status: 0 });
  const first = preview(8);
  await expect(page.line.undo(first)).rejects.toBeTruthy();
  page.line.close();
  database.read_job = async (id) => (id === ID ? job : null);
  const next = open();
  await next.hear(table([job], 8, 10));
  await next.look();
  await next.line.undo(first).catch(() => undefined);
  const ids = calls.filter(([name]) => name === 'request_undo').map(([, args]) => args.request_id);
  expect(ids.length).toBeGreaterThan(1);
  expect(new Set(ids).size).toBe(1);
  next.line.close();
});

it('a preview of a book that went on is not sent', async () => {
  const { page, calls } = await saved();
  const old = preview(8);
  await page.hear(table([], 9));
  await expect(page.line.undo(old)).rejects.toBeTruthy();
  expect(calls.filter(([name]) => name === 'request_undo')).toEqual([]);
  page.line.close();
});

it('every call that names a job names its shop too', async () => {
  const { page, calls, opened, others, database, job } = await saved();
  database.read_job = async () => job;
  others.preview_undo = async () => preview(8);
  others.request_undo = async ({ request_id }) => waitingJob({ id: request_id as string, kind: 'undo' });
  others.restore_copy = async ({ request_id }) => waitingJob({ id: request_id as string, kind: 'restore' });
  others.take_keyboard = async ({ request_id }) => waitingJob({ id: request_id as string, kind: 'desk' });
  await page.line.read(ID);
  await page.line.undo(await page.line.previewUndo(ID));
  await page.line.restore({ ...question(page.now.get(), 'cut', '3')!, kind: 'restore' });
  await page.line.takeKeyboard();
  const named = calls.filter(([name]) => name !== 'add_job');
  expect(new Set(named.map(([name]) => name))).toEqual(new Set(['read_job', 'preview_undo', 'request_undo', 'restore_copy', 'take_keyboard']));
  for (const [name, args] of named) expect(args.shop_id, name).toBe(opened[0]);
  page.line.close();
});

it('an undo is only Undone when its receipt is about that entry, its record, and one row less', () => {
  const [of, other] = [crypto.randomUUID(), crypto.randomUUID()];
  const undo = mine({}, { kind: 'undo', of, goneRow: '23', shopId: '1994', taken: true });
  const right = { jobId: ID, place: 'cloud', kind: 'undo', rev: 8, device: 'phone', ms: 5, hidden: [], fields: [], file: 'CVBCLIEN.DBF', targetJobId: of, goneRowKey: '23', laterJobsSame: true, rowsBefore: 23, rowsAfter: 22 };
  const all = phone({ computer: true });
  const page = all.open();
  const said = (change: object) => {
    const job = { ...waitingJob({ id: ID, kind: 'undo' }), state: 'saved', stateVersion: 4, queuePosition: undefined, receipt: { ...right, ...change } } as never;
    page.now.set({ mine: [undo], phone: { mode: 'cloud' }, page: { ...initial('1994'), live: true, needSnapshot: false } });
    page.now.set({ page: answer(page.now.get().page!, { ...(job as JobAnswer), shopId: '1994', rightsVersion: 1 }, { at: 1, fits: fits(job, told(page.now.get())) }) });
    return key(page);
  };
  expect(said({})).toBe('undone');
  for (const wrong of [{ rowsAfter: 24 }, { rowsAfter: 23 }, { targetJobId: other }, { goneRowKey: '24' }, { file: 'OTHER.DBF' }]) expect(said(wrong), JSON.stringify(wrong)).toBe('unsure');
  page.line.close();
});

it('an entry that was proven undone stays undone when its shop has ended, and so does the undo', async () => {
  const { page, database, job, opened } = await saved();
  const { changedRowKey } = (job as { receipt: { changedRowKey: string } }).receipt;
  const undo = crypto.randomUUID();
  page.session.remember(mine({}, { id: undo, kind: 'undo', of: ID, goneRow: changedRowKey, shopId: opened[0], tried: true, taken: true }));
  page.now.set({ mine: page.session.mine() });
  const receipt = { jobId: undo, place: 'cloud', kind: 'undo', rev: 9, device: 'phone', ms: 5, hidden: [], fields: [], file: 'CVBCLIEN.DBF', targetJobId: ID, goneRowKey: changedRowKey, laterJobsSame: true, rowsBefore: 23, rowsAfter: 22 };
  await page.hear(table([{ ...(job as object), state: 'undone', stateVersion: 5 } as never, { id: undo, kind: 'undo', state: 'saved', stateVersion: 4, receipt } as never], 9));
  expect([key(page), key(page, undo)]).toEqual(['undone', 'undone']);
  database.read_job = async () => { throw { status: 410, code: 'SHOP_ENDED' }; };
  await expect(page.line.read(ID)).rejects.toThrow();
  expect(page.now.get().link).toBe('ended');
  expect([key(page), key(page, undo)]).toEqual(['undone_at', 'undone_at']);
  page.line.close();
});
