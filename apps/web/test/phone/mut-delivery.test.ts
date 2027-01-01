import { expect, it, vi } from 'vitest';
import { deliverOne } from '../../src/phone/delivery';
import { jobNumbers } from '../../src/phone/jobs';
import { openOutbox } from '../../src/phone/outbox';
import { add, snapshot } from './recorded';

const [answer] = snapshot.jobs as [(typeof snapshot.jobs)[number]];

it('retry before the first save cannot make an entry', () => {
  expect(jobNumbers().retry).toThrow();
});

it.each([{ status: 0, code: 'NETWORK' }, { status: 200 }, { status: 408 }, { status: 500 }, { code: '08006' }])(
  'a temporary failure keeps the same entry for retry (%o)', async error => {
    const send = async () => { throw error; };
    expect(await deliverOne(add, { shopId: add.shopId, send, readJob: vi.fn() })).toEqual({ retry: error });
  },
);

it('an entry already waiting for a check is read once even after another tap', async () => {
  const job = { ...add, shopId: crypto.randomUUID() };
  const send = vi.fn();
  const readJob = vi.fn(async () => ({ ...answer, shopId: job.shopId }));
  const onChange = vi.fn();
  const box = await openOutbox({ shopId: job.shopId, send, readJob, onChange, online: false });
  try {
    await box.askAgain(job);
    expect(onChange.mock.calls).toEqual([[1]]);
    await box.askAgain(job);
    expect(onChange.mock.calls).toEqual([[1]]);
    await box.setOnline(true);
    expect(readJob).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
    expect(await box.count()).toBe(0);
  } finally { box.close(); }
});

it('a third tab cannot check an entry while the second tab is sending it', async () => {
  const job = { ...add, shopId: crypto.randomUUID() };
  let sent!: () => void;
  let finish!: () => void;
  const started = new Promise<void>(resolve => { sent = resolve; });
  const reply = new Promise<void>(resolve => { finish = resolve; });
  const send = vi.fn(async () => { sent(); await reply; return { ...answer, shopId: job.shopId }; });
  const readJob = vi.fn(async () => ({ ...answer, shopId: job.shopId }));
  const options = { shopId: job.shopId, send, readJob, online: false };
  const first = await openOutbox({ ...options, mayGo: () => false });
  const second = await openOutbox(options);
  const third = await openOutbox(options);
  try {
    await first.enqueue(job);
    const one = first.setOnline(true);
    const two = second.setOnline(true);
    await one;
    await started;
    const three = third.setOnline(true);
    // Let a competing reader finish its first transaction before the send returns.
    await third.count();
    await third.count();
    finish();
    await Promise.all([two, three]);
    expect(send).toHaveBeenCalledOnce();
    expect(readJob).not.toHaveBeenCalled();
  } finally { finish(); first.close(); second.close(); third.close(); }
});
