// What a request of the desk does on the real line when its answer is lost, and what a picture says after the line was away.
import { LiveEvent } from '@1994/contract';
import { expect, it } from 'vitest';
import { open } from '../../src/desk/history/asked';
import { initial, receive } from '../../src/phone/store';
import { phone, table, waitingJob } from '../app/real-line';
import { SHOP } from './facts';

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
    expect(now.get().asks![0]!.said).toBe('refused');
  } finally { line.close(); }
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
