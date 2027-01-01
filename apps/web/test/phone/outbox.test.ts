import { expect, it, vi } from 'vitest';
import { CloudJob, JobAnswer } from '@1994/contract';
import { backend } from '../../src/phone/backend';
import { NoSuchJob } from '../../src/phone/answer';
import { deliverOne } from '../../src/phone/delivery';
import { openOutbox } from '../../src/phone/outbox';
import { add, snapshot, recorded } from './recorded';

function setup() {
  const shopId = crypto.randomUUID();
  const job = { ...add, shopId };
  const answer: JobAnswer = { ...snapshot.jobs.find(j => j.id === job.id)!, shopId, rightsVersion: 1 };
  const send = vi.fn(async (body: CloudJob) => ({ ...answer, id: body.id }));
  const readJob = vi.fn(async (_id: string, _shopId: string): Promise<JobAnswer> => answer);
  const later = vi.fn((_ms: number, _run: () => void) => vi.fn());
  const options = { shopId, send, readJob, later, online: false };
  return { options, job, answer, send, later };
}

it('reload_keeps_the_line, and asks about an entry that went out before it sends anything again', async () => {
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
  expect(options.readJob.mock.calls).toEqual([[job.id, job.shopId]]);
  expect(send).toHaveBeenCalledOnce();
  expect(await second.count()).toBe(0);
  second.close();
});
it('an entry that went out and never arrived goes again with the same number, after the shop said so', async () => {
  const { job, options, send } = setup();
  const did: string[] = [];
  send.mockImplementationOnce(async () => { did.push('send'); throw Error('reply lost'); }).mockImplementationOnce(async () => { did.push('send'); return { ...snapshot.jobs[0]!, id: job.id, shopId: job.shopId, rightsVersion: 1 }; });
  options.readJob.mockImplementation(async () => { did.push('read'); throw new NoSuchJob('No such job'); });
  const first = await openOutbox(options);
  await first.enqueue(job);
  await first.setOnline(true);
  first.close();
  const second = await openOutbox(options);
  await second.setOnline(true);
  expect(did).toEqual(['send', 'read', 'send']);
  expect(send.mock.calls).toEqual([[job], [job]]);
  expect(await second.count()).toBe(0);
  second.close();
});
it('a page that dies right after the entry left asks first when it comes back', async () => {
  const { job, options, send } = setup();
  let left!: () => void;
  const out = new Promise<void>((done) => { left = done; });
  send.mockImplementationOnce(() => { left(); return new Promise(() => undefined); });
  const first = await openOutbox({ ...options, online: true });
  void first.enqueue(job);
  await out;
  first.close();
  // The tab is gone, and its lock with it.
  const second = await openOutbox({ ...options, shopId: job.shopId });
  const line = await new Promise<unknown[]>((done) => {
    const ask = indexedDB.open('1994:outbox:' + job.shopId);
    ask.onsuccess = () => { const all = ask.result.transaction('line').objectStore('line').getAll(); all.onsuccess = () => { done(all.result); ask.result.close(); }; };
  });
  expect(line).toEqual([{ tried: job }]);
  expect(await deliverOne(line[0], options)).toMatchObject({ answer: { id: job.id } });
  expect(options.readJob).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledOnce();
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
  send.mockRejectedValueOnce(Error());
  options.readJob.mockRejectedValueOnce(Error()).mockRejectedValueOnce(new NoSuchJob('No such job'));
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
  options.readJob.mockRejectedValueOnce(Error('offline'));
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.setOnline(true);
  expect(await line.count()).toBe(1);
  expect(options.readJob).toHaveBeenCalledWith(job.id, job.shopId);
  line.close();
  const reopened = await openOutbox(options);
  await reopened.setOnline(true);
  expect(options.readJob).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenCalledOnce();
  expect(await reopened.count()).toBe(0);
  reopened.close();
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

it.each([{ code: 'WRITE_CONFLICT' }, { code: '23505' }, { status: 400 }])('keeps a refused job and sends the rest in order (%o)', async error => {
  const { job, options, send, later } = setup();
  const next = { ...job, id: crypto.randomUUID() };
  const last = { ...job, id: crypto.randomUUID() };
  const onError = vi.fn();
  const line = await openOutbox({ ...options, onError });
  send.mockRejectedValueOnce(Object.assign(Error('refused'), error));
  await Promise.all([line.enqueue(job), line.enqueue(next), line.enqueue(last)]);
  await line.setOnline(true);
  expect(send.mock.calls).toEqual([[job], [next], [last]]);
  expect(onError).toHaveBeenCalledOnce();
  expect(options.readJob).not.toHaveBeenCalled();
  expect(later).not.toHaveBeenCalled();
  expect(await line.count()).toBe(0);
  line.close();
  const reopened = await openOutbox(options);
  await reopened.enqueue(job);
  await reopened.setOnline(true);
  expect(send).toHaveBeenCalledTimes(3);
  expect(await reopened.failed()).toEqual([{ job, reason: String(error.code ?? error.status) }]);
  reopened.close();
});
it.each([{ status: 429 }, { status: 503 }, { code: 'DB_UNAVAILABLE' }, { code: '40001' }, { code: 'ECONNRESET' }])(
  'retries temporary failure %o before later jobs', async error => {
    const { job, options, send, later } = setup();
    const next = { ...job, id: crypto.randomUUID() };
    const line = await openOutbox(options);
    send.mockRejectedValueOnce(error);
    options.readJob.mockRejectedValueOnce(new NoSuchJob('No such job'));
    await line.enqueue(job);
    await line.enqueue(next);
    await line.setOnline(true);
    expect(send.mock.calls).toEqual([[job]]);
    expect(await line.count()).toBe(2);
    await later.mock.calls[0]![1]();
    expect(options.readJob).toHaveBeenCalledOnce();
    expect(send.mock.calls).toEqual([[job], [job], [next]]);
    expect(await line.failed()).toEqual([]);
    line.close();
  },
);
it.each(['wrong job', 'invalid', 'wrong place'])('checks a %s answer against the database before moving on', async problem => {
  const { job, options, answer, send, later } = setup();
  const next = { ...job, id: crypto.randomUUID() };
  const saved = snapshot.jobs.find(j => j.state === 'saved')!;
  const wrongPlace = { ...saved, shopId: job.shopId, rightsVersion: 1, id: job.id, receipt: { ...saved.receipt!, jobId: job.id, place: 'practice' as const } };
  const wrong = problem === 'wrong place' ? wrongPlace : problem === 'invalid' ? { ...answer, stateVersion: 0 } : { ...answer, id: next.id };
  send.mockResolvedValueOnce(wrong);
  const onChange = vi.fn();
  const line = await openOutbox({ ...options, onChange });
  await line.enqueue(job);
  await line.enqueue(next);
  await line.setOnline(true);
  expect(options.readJob).toHaveBeenCalledWith(job.id, job.shopId);
  expect(onChange).toHaveBeenCalledWith(1, answer);
  expect(send.mock.calls).toEqual([[job], [next]]);
  expect(later).not.toHaveBeenCalled();
  expect(await line.failed()).toEqual([]);
  line.close();
});
it('keeps the original if even the read returns another job', async () => {
  const { job, options, answer, send } = setup();
  const next = { ...job, id: crypto.randomUUID() };
  send.mockResolvedValueOnce({ ...answer, kind: 'undo' });
  options.readJob.mockResolvedValueOnce({ ...answer, id: next.id });
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.enqueue(next);
  await line.setOnline(true);
  expect(options.readJob).toHaveBeenCalledOnce();
  expect(send.mock.calls).toEqual([[job], [next]]);
  // The shop may have it, so nobody says that it was refused.
  expect(await line.failed()).toEqual([{ job, reason: 'unknown' }]);
  line.close();
});
it('checks a parse failure raised inside send', async () => {
  const { job, options, send } = setup();
  send.mockImplementationOnce(async () => JobAnswer.parse(null));
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.setOnline(true);
  expect(options.readJob).toHaveBeenCalledWith(job.id, job.shopId);
  expect(await line.count()).toBe(0);
  line.close();
});
it('checks a truncated success response from the installed SDK before sending again', async () => {
  const { job, options, answer } = setup();
  const transport = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('{', { status: 200 }))
    .mockResolvedValue(Response.json(answer));
  const api = backend({
    gate: '/gate', session: { contract: 1, shopId: job.shopId },
    url: 'https://db.example.org', publishableKey: 'hpk_v1.local',
  });
  const line = await openOutbox({ ...options, send: api.addJob, readJob: api.readJob });
  await line.enqueue(job);
  await line.setOnline(true);
  expect(transport.mock.calls.map(([url]) => String(url).split('/').at(-1))).toEqual(['add_job', 'read_job', 'wake']);
  expect(await line.count()).toBe(0);
  line.close();
});
it('checks an unclear backend reply and keeps the job if the database refuses the read', async () => {
  const { job, options } = setup();
  const rpc = vi.fn(async (name: string) => name === 'add_job'
    ? { data: null, error: null } : { data: null, error: { code: '42501' }, status: 403 });
  const api = backend({ gate: '/gate', rpc, session: { contract: 1, shopId: job.shopId } });
  const line = await openOutbox({ ...options, send: api.addJob, readJob: api.readJob });
  await line.enqueue(job);
  await line.setOnline(true);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(['add_job', 'read_job']);
  expect(await line.failed()).toEqual([{ job, reason: 'unknown' }]);
  line.close();
  // The next visit asks about the same number, and sends nothing.
  rpc.mockImplementation(async () => ({ data: null, error: { code: '42501' }, status: 403 }));
  const reopened = await openOutbox({ ...options, online: true, send: api.addJob, readJob: api.readJob });
  await vi.waitFor(async () => expect(await reopened.failed()).toHaveLength(1));
  await vi.waitFor(() => expect(rpc.mock.calls.map(([name]) => name)).toEqual(['add_job', 'read_job', 'read_job']));
  reopened.close();
});
it('upgrades the old line and keeps corrupt and wrong-shop entries out of the send path', async () => {
  const { job, options, send } = setup();
  const other = { ...job, shopId: crypto.randomUUID() };
  await new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('1994:outbox:' + job.shopId, 1);
    open.onupgradeneeded = () => {
      const line = open.result.createObjectStore('line', { autoIncrement: true });
      open.result.createObjectStore('ids');
      line.add(null);
      line.add(other);
      line.add(job);
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { open.result.close(); resolve(); };
  });
  const line = await openOutbox(options);
  await line.setOnline(true);
  expect(send.mock.calls).toEqual([[job]]);
  expect(await line.failed()).toEqual([{ job: null, reason: 'Invalid job' }, { job: other, reason: 'Wrong shop' }]);
  expect(await line.count()).toBe(0);
  line.close();
});

it('sends again when the database never got the job', async () => {
  const { job, options, send, answer, later } = setup();
  send.mockResolvedValueOnce({ ...answer, id: crypto.randomUUID() });
  options.readJob.mockRejectedValueOnce(new NoSuchJob('No such job'));
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.setOnline(true);
  expect(await line.count()).toBe(1);
  expect(await line.failed()).toEqual([]);
  await later.mock.calls[0]![1]();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith(job);
  expect(await line.count()).toBe(0);
  line.close();
});
it('keeps the line when the sign-in ran out, whatever code comes with it', async () => {
  const { job, options, send } = setup();
  send.mockRejectedValueOnce(Object.assign(Error(), { status: 401, code: 'invalid_credential' }));
  const line = await openOutbox(options);
  await line.enqueue(job);
  await line.setOnline(true);
  expect(await line.count()).toBe(1);
  expect(await line.failed()).toEqual([]);
  line.close();
});

/** Empties the line behind the back of the outbox, as another part of the page does when a person deletes a shop. */
async function removeRows(shopId: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('1994:outbox:' + shopId);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('line', 'readwrite');
    tx.objectStore('line').clear();
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

it.each(['failed', 'send again', 'pending read', 'answer'])('a row removed during the send does not come back: %s', async (kind) => {
  const { job, options, send, answer, later } = setup();
  const onChange = vi.fn();
  const onError = vi.fn();
  send.mockImplementationOnce(async () => {
    if (kind === 'failed') { await removeRows(job.shopId); throw Object.assign(Error(), { status: 400, code: '42501' }); }
    if (kind === 'pending read') { await removeRows(job.shopId); throw new SyntaxError('cut off'); }
    if (kind === 'answer') { await removeRows(job.shopId); return answer; }
    throw new SyntaxError('cut off');
  });
  options.readJob.mockImplementation(async () => {
    await removeRows(job.shopId);
    throw new NoSuchJob('No such job');
  });
  const line = await openOutbox({ ...options, onChange, onError });
  await line.enqueue(job);
  onChange.mockClear();
  await line.setOnline(true);
  expect(await line.count()).toBe(0);
  expect(await line.failed()).toEqual([]);
  expect(send).toHaveBeenCalledOnce();
  expect(options.readJob).toHaveBeenCalledTimes(kind === 'send again' ? 1 : 0);
  // The page is told that the line is empty. It gets no error and no answer for something that is gone.
  expect(later).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
  expect(onChange.mock.calls).toEqual([[0, undefined]]);
  line.close();
});

it('the next entry still goes out when the one before it was removed', async () => {
  const { job, options, send } = setup();
  const line = await openOutbox(options);
  const next = { ...job, id: crypto.randomUUID() };
  await line.enqueue(job);
  send.mockImplementationOnce(async () => {
    await removeRows(job.shopId);
    void line.enqueue(next);
    await vi.waitFor(async () => expect(await line.count()).toBe(1));
    throw Object.assign(Error(), { status: 400, code: '42501' });
  });
  await line.setOnline(true);
  expect(send.mock.calls).toEqual([[job], [next]]);
  expect(await line.count()).toBe(0);
  expect(await line.failed()).toEqual([]);
  line.close();
});

it('a line that is open does not hold up the end of its database, and writes nothing after it', async () => {
  const { job, options, answer, send } = setup();
  let finish!: () => void;
  const line = await openOutbox({ ...options, online: true });
  send.mockImplementationOnce(() => new Promise((done) => { finish = () => done(answer); }));
  void line.enqueue(job).catch(() => undefined);
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  const name = `1994:outbox:${options.shopId}`;
  await new Promise<void>((done, fail) => { const ask = indexedDB.deleteDatabase(name); ask.onsuccess = () => done(); ask.onblocked = () => fail(Error('blocked')); });
  finish();
  await new Promise((done) => { setTimeout(done, 20); });
  expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(name);
  await expect(line.enqueue({ ...job, id: crypto.randomUUID() })).rejects.toThrow(/closed/);
});
it('a clear no stays until a person asks, and an answer that comes later takes it away', async () => {
  const { job, answer, options, send } = setup();
  send.mockRejectedValueOnce({ code: 'P0001', status: 400 });
  const box = await openOutbox({ ...options, online: true });
  await box.enqueue(job);
  expect((await box.failed()).map((f) => f.reason)).toEqual(['P0001']);
  // The page looks after its open entries by itself. That is nobody's tap.
  await box.askAgain(job);
  expect([options.readJob.mock.calls.length, send.mock.calls.length, (await box.failed()).length]).toEqual([0, 1, 1]);
  options.readJob.mockResolvedValue({ ...answer, id: job.id });
  await box.askAgain(job, true);
  expect([options.readJob.mock.calls.length, send.mock.calls.length, await box.failed(), await box.count()]).toEqual([1, 1, [], 0]);
  box.close();
});
it('an entry of another shop does not get into this line, also not to be asked about', async () => {
  const { job, options, send } = setup();
  const box = await openOutbox({ ...options, online: true });
  await box.askAgain({ ...job, shopId: crypto.randomUUID() });
  await box.askAgain({ ...job, shopId: crypto.randomUUID() }, true);
  expect([options.readJob.mock.calls, send.mock.calls, await box.failed(), await box.count()]).toEqual([[], [], [], 0]);
  box.close();
});
it('that an entry went out stays on the disk when it may go again, and a later no is not the last word', async () => {
  const { job, options, send } = setup();
  options.readJob.mockRejectedValueOnce(new NoSuchJob('No such job'));
  const again = await deliverOne({ tried: job }, options);
  expect(again).toEqual({ again: job });
  send.mockRejectedValueOnce(Object.assign(Error('no'), { code: 'P0001', status: 400 }));
  const doubted = await deliverOne(again, options);
  expect(doubted).toEqual({ pendingRead: job, refused: 'P0001' });
  // The shop has it after all, or it does not: only now the no counts.
  expect(await deliverOne(doubted, options)).toMatchObject({ answer: { id: job.id } });
  options.readJob.mockRejectedValueOnce(new NoSuchJob('No such job'));
  expect(await deliverOne(doubted, options)).toEqual({ failed: { job, reason: 'P0001' } });
});
