// What a request of the desk does on the real line when its answer is lost, and what a picture says after the line was away.
import { LiveEvent } from '@1994/contract';
import { describe, expect, it, vi } from 'vitest';
import { open, type Question } from '../../src/desk/history/asked';
import { cutSaid, wishSaid } from '../../src/desk/history/said';
import { initial, receive } from '../../src/phone/store';
import { ID, mine } from '../app/open-page';
import { goneRow, KEY, LATER, phone, savedJob, settle, table, waitingJob } from '../app/real-line';
import { form, SHOP } from './facts';

const words = { t: (key: string) => `<${key}>`, say: (key: string) => `<${key}>` } as unknown as Parameters<typeof wishSaid>[3];
/** What the page says of the newest thing that was asked. */
const says = (now: Parameters<typeof wishSaid>[1]) => wishSaid(now.asks!.at(-1)!, now, form, words);

it('a copy whose answer was lost never goes again by itself, also when the shop does not have the request', async () => {
  const { open: tab, others, database, calls } = phone({ computer: true });
  const { line, hear, now } = tab();
  try {
    await hear(table([], 7));
    others.restore_copy = async () => { throw { status: 503 }; };
    await expect(line.restore({ ...open(now.get(), 'cut', '4')!, kind: 'restore' })).rejects.toBeTruthy();
    const [ask] = now.get().asks!;
    expect(ask).toMatchObject({ said: 'unknown', q: { kind: 'restore', target: '4', head: 7 } });
    others.restore_copy = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'restore' });
    database.read_job = async () => null;
    await line.lookAgain(ask!.id);
    expect(calls.filter(([name]) => name === 'restore_copy')).toHaveLength(1);
    // That first request can still be on its way, so nobody says that nothing was changed.
    expect(says(now.get())).toMatchObject({ state: '<unsure>', again: true });
  } finally { line.close(); }
});

it('a request for a copy that is slow: until it is there the page cannot tell, and the same yes again is the same request', async () => {
  const { open: tab, others, database, calls } = phone({ computer: true });
  const { line, hear, now } = tab();
  try {
    await hear(table([], 7));
    const q: Question = { ...open(now.get(), 'cut', '4')!, kind: 'restore' };
    others.restore_copy = async () => { throw { status: 503 }; };
    database.read_job = async () => null;
    await line.restore(q).catch(() => undefined);
    for (let i = 0; i < 2; i++) { await line.lookAgain(now.get().asks![0]!.id); expect(says(now.get()).state).toBe('<unsure>'); }
    others.restore_copy = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'restore' });
    await line.restore(q);
    const ids = calls.filter(([name]) => name === 'restore_copy').map(([, args]) => args.request_id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
    expect(now.get().asks).toHaveLength(1);
    expect(says(now.get()).state).toBe('<moment>');
  } finally { line.close(); }
});

it('the same yes again, and the book goes on while the shop is asked about the first one: no second request goes out', async () => {
  const { open: tab, others, database, calls } = phone({ computer: true });
  const { line, hear, now } = tab();
  try {
    await hear(table([], 7));
    const q: Question = { ...open(now.get(), 'cut', '4')!, kind: 'restore' };
    others.restore_copy = async () => { throw { status: 503 }; };
    await line.restore(q).catch(() => undefined);
    const answers: (() => void)[] = [];
    database.read_job = () => new Promise((done) => { answers.push(() => { done(null); }); });
    const again = line.restore(q).catch(() => undefined);
    await vi.waitFor(() => expect(answers).not.toEqual([]));
    await hear(table([], 8));
    database.read_job = async () => null;
    for (const answer of answers) answer();
    await again;
    expect(calls.filter(([name]) => name === 'restore_copy')).toHaveLength(1);
    expect(says(now.get()).state).toBe('<unsure>');
  } finally { line.close(); }
});

describe('an undo whose answer was lost, and the shop does not have it', () => {
  async function lost() {
    const all = phone({ computer: true });
    const tab = all.open();
    const job = savedJob(mine());
    await tab.hear(table([], 7));
    await tab.save(mine());
    await vi.waitFor(() => expect(all.sentTo()).toHaveLength(1));
    await tab.hear(table([job], 8));
    await settle();
    all.others.request_undo = async () => { throw { status: 503 }; };
    const q: Question = { ...open(tab.now.get(), 'undo', '', ID)!, target: KEY, file: form.file };
    await tab.line.undo({ previewId: crypto.randomUUID(), targetJobId: ID, expectedHead: 8, gone: [goneRow], laterJobs: 0, endsAt: LATER }, q).catch(() => undefined);
    expect(says(tab.now.get()).state).toBe('<unsure>');
    all.database.read_job = async (id) => (id === ID ? job : null);
    const look = () => tab.line.lookAgain(tab.now.get().asks!.at(-1)!.id).catch(() => undefined);
    return { ...all, ...tab, look, sent: () => all.calls.filter(([name]) => name === 'request_undo').map(([, args]) => args.request_id) };
  }
  it('goes once more under its own number', async () => {
    const { now, look, others, sent, line } = await lost();
    others.request_undo = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'undo' });
    await look();
    expect(sent()).toHaveLength(2);
    expect(new Set(sent()).size).toBe(1);
    expect(says(now.get()).state).toBe('<moment>');
    line.close();
  });
  it('and no answer comes again: the page still cannot tell', async () => {
    const { now, look, line } = await lost();
    await look();
    expect(says(now.get())).toMatchObject({ state: '<unsure>', again: true });
    line.close();
  });
  it.each(['book_moved', 'no_preview', 'changed_later'])('and the shop says a clear no, %s: it did not take it', async (details) => {
    const { now, look, others, line } = await lost();
    others.request_undo = async () => { throw { status: 400, code: 'P0001', details }; };
    await look();
    expect(says(now.get())).toMatchObject({ state: '<refused>', again: false });
    line.close();
  });
  it('and this browser does not hold it any more: nothing goes, and the page still cannot tell', async () => {
    const { now, look, session, sent, line } = await lost();
    session.drop(now.get().asks!.at(-1)!.id);
    await look();
    expect(sent()).toHaveLength(1);
    expect(says(now.get()).state).toBe('<unsure>');
    line.close();
  });
});

it('a yes to a question that is over sends nothing and writes nothing down', async () => {
  const { open: tab, calls } = phone({ computer: true });
  const { line, hear, now } = tab();
  try {
    await hear(table([], 7));
    const old = open(now.get(), 'cut', '4')!;
    await hear(table([], 8));
    await line.restore({ ...old, kind: 'restore' });
    await line.cut(old);
    expect(calls.filter(([name]) => name === 'restore_copy')).toEqual([]);
    expect(now.get()).toMatchObject({ asks: [], cut: undefined });
  } finally { line.close(); }
});

it('a cut without an answer is not called done and not called refused', async () => {
  const { open: tab } = phone({ computer: true, cut: async () => { throw new TypeError('no line'); } });
  const { line, hear, now } = tab();
  try {
    await hear(table([], 7));
    await line.cut(open(now.get(), 'cut', 'now')!);
    expect(now.get().asks).toMatchObject([{ said: 'unknown' }]);
    expect(now.get().cut).toBeUndefined();
    // Nobody can be asked about a cut that has no number. The power strip itself can be pressed again.
    expect(cutSaid(now.get(), form, words)).toMatchObject({ state: '<unsure>', again: false });
  } finally { line.close(); }
});

it('a cut that the gate knows, and then the line to the gate breaks: it can be asked about again', async () => {
  const cutId = crypto.randomUUID();
  let broken = true;
  const { open: tab } = phone({ computer: true, cut: async (url) => {
    if (url.endsWith('/cut')) return Response.json({ cutId }, { status: 202 });
    if (broken) throw new TypeError('no line');
    return Response.json({ cutId, state: 'failed' });
  } });
  const { line, hear, now } = tab();
  try {
    await hear(table([], 7));
    await line.cut(open(now.get(), 'cut', 'now')!);
    expect(cutSaid(now.get(), form, words)).toMatchObject({ state: '<unsure>', again: true });
    broken = false;
    await line.lookAgain(now.get().asks![0]!.id);
    expect(now.get().asks).toMatchObject([{ said: 'refused' }]);
  } finally { line.close(); }
});

it('the records that the line named are known until something can have been missed', () => {
  let seq = 0;
  const say = (page: ReturnType<typeof initial>, event: object, skip = 0) => receive(page, LiveEvent.parse({ ...event, shopId: SHOP, fence: 1, seq: (seq += 1 + skip) }), 0);
  const record = (rev: number, key: string) => ({ t: 'record', op: 'upsert', rev, formId: 'customer', key, rowVersion: 1, hash: 'a'.repeat(64), values: {} });
  let page = say(initial(SHOP), table([], 3));
  page = say(page, record(4, '901'));
  page = say(page, record(5, '902'));
  expect([...page.records ?? []]).toEqual([['customer 901', 4], ['customer 902', 5]]);
  page = say(page, { t: 'record', op: 'delete', rev: 6, formId: 'customer', key: '902', rowVersion: 2 });
  expect([...page.records ?? []]).toEqual([['customer 901', 4]]);
  // One message is lost, and the next picture does not say what it was.
  page = say(page, record(8, '903'), 1);
  page = say(page, table([], 8));
  expect(page.records?.has('customer 901') ?? false).toBe(false);
});
