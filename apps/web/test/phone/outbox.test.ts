import { expect, it, vi } from 'vitest';
import { CloudJob } from '@1994/contract';
import { openOutbox } from '../../src/phone/outbox';
import { add, snapshot, recorded } from './recorded';

function setup() {
  const shopId = crypto.randomUUID();
  const job = { ...add, shopId };
  const answer = snapshot.jobs.find(j => j.id === job.id)!;
  const send = vi.fn(async (body: CloudJob) => ({ ...answer, id: body.id }));
  const later = vi.fn((_ms: number, _run: () => void) => vi.fn());
  const options = { shopId, send, later, online: false };
  return { options, job, answer, send, later };
}

it('reload_keeps_the_line', async () => {
  const { job, options, send, later } = setup();
  const first = await openOutbox(options);
  send.mockRejectedValueOnce(Error('reply lost'));
  await first.enqueue(job);
  await first.setOnline(true);
  expect(send).toHaveBeenCalledWith(job);
  expect(await first.count()).toBe(1);
  expect(later).toHaveBeenCalledOnce();
  first.close();
  const second = await openOutbox(options);
  expect(await second.count()).toBe(1);
  await second.setOnline(true);
  expect(send.mock.calls).toEqual([[job], [job]]);
  expect(await second.count()).toBe(0);
  second.close();
});
it('one attempt at a time, in order, including concurrent taps', async () => {
  const { job, options, answer, send } = setup();
  const line = await openOutbox(options);
  const next = { ...job, id: crypto.randomUUID() };
  await Promise.all([line.enqueue(job), line.enqueue(job), line.enqueue(next)]);
  expect(await line.count()).toBe(2);
  let finish!: () => void;
  let signal!: () => void;
  const sending = new Promise<void>(resolve => { signal = resolve; });
  send.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve(answer);
    signal();
  }));
  const first = line.setOnline(true);
  await sending;
  const retry = line.setOnline(true);
  expect(await line.count()).toBe(2);
  expect(send).toHaveBeenCalledOnce();
  finish();
  await Promise.all([first, retry]);
  expect(send.mock.calls).toEqual([[job], [next]]);
  expect(await line.count()).toBe(0);
  line.close();
});
it('same number with another body stops before and after acknowledgement', async () => {
  const { job, options, send } = setup();
  const line = await openOutbox(options);
  const other = { ...job, placeVersion: job.placeVersion + 1 };
  await line.enqueue(job);
  await expect(line.enqueue(other)).rejects.toThrow(/body/);
  expect(send).not.toHaveBeenCalled();
  await line.setOnline(true);
  line.close();
  const reopened = await openOutbox({ ...options, online: true });
  await reopened.enqueue(job);
  await expect(reopened.enqueue(other)).rejects.toThrow(/body/);
  expect(send).toHaveBeenCalledOnce();
  reopened.close();
});
it('retries the first job with growing delays and wakes on return', async () => {
  const { job, options, send, later } = setup();
  send.mockRejectedValueOnce(Error()).mockRejectedValueOnce(Error());
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.setOnline(true);
  await later.mock.calls[0]![1]();
  expect(later.mock.calls[1]![0]).toBeGreaterThan(later.mock.calls[0]![0]);
  await line.setOnline(false);
  expect(later.mock.results[1]!.value).toHaveBeenCalled();
  await line.setOnline(true);
  expect(await line.count()).toBe(0);
  line.close();
});
it('only a matching database answer releases the job', async () => {
  const { job, options, send, answer } = setup();
  send.mockResolvedValueOnce({ ...answer, id: crypto.randomUUID() });
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.setOnline(true);
  expect(await line.count()).toBe(1);
  line.close();
});
it('rejects practice jobs and jobs for another shop', async () => {
  const { job, options, send } = setup();
  const line = await openOutbox({ ...options, online: true });
  await expect(line.enqueue(recorded('requests/practice-add') as CloudJob)).rejects.toThrow();
  await expect(line.enqueue({ ...job, shopId: crypto.randomUUID() })).rejects.toThrow();
  expect(await line.count()).toBe(0);
  expect(send).not.toHaveBeenCalled();
  line.close();
});
it('two handles in one browser do not race to deliver the same tap', async () => {
  const { job, options, send } = setup();
  const one = await openOutbox(options);
  const two = await openOutbox(options);
  await one.enqueue(job);
  await Promise.all([one.setOnline(true), two.setOnline(true)]);
  expect(send).toHaveBeenCalledOnce();
  expect(await two.count()).toBe(0);
  one.close();
  two.close();
});
