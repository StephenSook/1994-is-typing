import { expect, it, vi } from 'vitest';
import { CloudJob, DoorRequest, CutAnswer, GuestShop, RecordRow, UndoPreview } from '@1994/contract';
import { backend } from '../../src/phone/backend';
import { deliverOne } from '../../src/phone/delivery';
import { add, snapshot, recorded } from './recorded';

const session = DoorRequest.parse(recorded('requests/door'));
const guest = GuestShop.parse(recorded('requests/guest-shop'));
const job = { ...snapshot.jobs.find(j => j.id === add.id)!, shopId: add.shopId, rightsVersion: 1 };
const row = RecordRow.parse(recorded('shapes/record-row'));
const cut = CutAnswer.parse(recorded('requests/cut-answer'));
function setup() {
  const rpc = vi.fn(async (_name: string, _args: object): Promise<{ data: unknown; error: null | { code: string; details?: string }; status?: number }> =>
    ({ data: job, error: null }));
  const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json(recorded('requests/wake-answer')));
  const api = backend({ gate: '/gate', session, rpc, request });
  return { api, request, rpc };
}

it('uses the installed SDK for a real RPC request with a test transport', async () => {
  const transport = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(guest));
  const api = backend({ gate: '/gate', url: 'https://db.example.org', publishableKey: 'hpk_v1.local' });
  expect(await api.openGuestShop()).toEqual(guest);
  expect(transport.mock.calls.some(([url]) => String(url).includes('/rest/rpc/open_guest_shop'))).toBe(true);
});
it('a 429 or a 503 with Retry-After: the library itself waits so long before it asks again, four times in all, and then the page waits its own time', async () => {
  vi.useFakeTimers();
  try {
    const at: number[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => { at.push(Date.now()); return Response.json({ code: 'PT429' }, { status: at.length % 2 ? 429 : 503, headers: { 'Retry-After': '7' } }); });
    const api = backend({ gate: '/gate', session, url: 'https://db.example.org', publishableKey: 'hpk_v1.local' });
    const no = api.readJob(add.id).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(60000);
    expect(at.map((t) => t - at[0]!)).toEqual([0, 7000, 14000, 21000]);
    // The last one is not handed on, so nobody here knows of it.
    expect(await no).toMatchObject({ status: 503, code: 'PT429' });
  } finally { vi.useRealTimers(); }
});
it.each([['a number with a point', (text: string) => text.replace('"stateVersion":4', '"stateVersion":4.0')], ['a forbidden name', (text: string) => text.replace('{', '{"__proto__":{},')]])('an answer of the database with %s is no answer', async (_, spoil) => {
  const text = JSON.stringify({ ...job, stateVersion: 4 });
  const transport = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(text, { headers: { 'Content-Type': 'application/json' } }));
  const api = backend({ gate: '/gate', session, url: 'https://db.example.org', publishableKey: 'hpk_v1.local' });
  expect(await api.readJob(add.id)).toMatchObject({ id: add.id, stateVersion: 4 });
  expect(spoil(text)).not.toBe(text);
  transport.mockImplementation(async () => new Response(spoil(text), { headers: { 'Content-Type': 'application/json' } }));
  await expect(api.readJob(add.id)).rejects.toThrow();
});
it('opens a guest shop once and uses the returned credential for later calls', async () => {
  const { api, rpc } = setup();
  rpc.mockResolvedValueOnce({ data: guest, error: null });
  expect(await api.openGuestShop()).toEqual(guest);
  expect(rpc).toHaveBeenCalledWith('open_guest_shop', {});
  expect(await api.addJob(add)).toEqual(job);
  expect(rpc).toHaveBeenCalledWith('add_job', { shop_id: guest.shopId, job: add, guest_credential: guest.guestCredential });
});
it('uses an invitation without a word about the shop that the phone is in', async () => {
  const { api, rpc } = setup();
  rpc.mockResolvedValueOnce({ data: guest, error: null });
  expect(await api.joinGuestShop('one-use')).toEqual(guest);
  expect(rpc.mock.calls).toEqual([['join_guest_shop', { invitation: 'one-use' }]]);
});
it('rejects a practice or cross-shop request before contact', async () => {
  const { api, rpc } = setup();
  await expect(api.addJob(recorded('requests/practice-add') as CloudJob)).rejects.toThrow();
  await expect(api.addJob({ ...add, shopId: crypto.randomUUID() })).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
});
it('reads only checked jobs and rows and reports a sleeping database', async () => {
  const { api, rpc } = setup();
  expect(await api.readJob(job.id)).toEqual(job);
  rpc.mockResolvedValueOnce({ data: [row], error: null });
  expect(await api.findRecords(row.formId, 'Maria')).toEqual([row]);
  rpc.mockResolvedValueOnce({ data: [{ ...row, hash: '?' }], error: null });
  await expect(api.findRecords(row.formId, '')).rejects.toThrow();
  rpc.mockResolvedValueOnce({ data: { ...job, state: 'saved' }, error: null });
  await expect(api.readJob(job.id)).rejects.toThrow();
  rpc.mockResolvedValueOnce({ data: job, error: { code: 'DB_UNAVAILABLE' } });
  await expect(api.addJob(add)).rejects.toMatchObject({ code: 'DB_UNAVAILABLE' });
  await expect(api.readJob(crypto.randomUUID())).rejects.toThrow();
});
it('maps each new request to its named function with the same id', async () => {
  const { api, rpc } = setup();
  const preview = UndoPreview.parse(recorded('shapes/undo-preview'));
  rpc.mockResolvedValueOnce({ data: preview, error: null });
  expect(await api.previewUndo(preview.targetJobId, preview.expectedHead)).toEqual(preview);
  rpc.mockResolvedValueOnce({ data: preview, error: null });
  await expect(api.previewUndo(crypto.randomUUID(), preview.expectedHead)).rejects.toThrow();
  // The machine is not ready with it. That is an answer, and one question stays one question.
  rpc.mockClear().mockResolvedValueOnce({ data: null, error: null });
  expect(await api.previewUndo(preview.targetJobId, preview.expectedHead)).toBeNull();
  expect(rpc).toHaveBeenCalledTimes(1);
  rpc.mockResolvedValueOnce({ data: null, error: { code: 'PT409', details: 'book_moved' }, status: 409 });
  await expect(api.previewUndo(preview.targetJobId, preview.expectedHead)).rejects.toMatchObject({ code: 'PT409', status: 409, details: 'book_moved' });
  const ask = { shop_id: session.shopId, request_id: job.id, guest_credential: session.guestCredential };
  for (const kind of ['undo', 'restore', 'desk'] as const) {
    rpc.mockResolvedValueOnce({ data: { ...job, kind }, error: null });
    switch (kind) {
      case 'undo':
        await api.requestUndo(job.id, preview.previewId);
        expect(rpc).toHaveBeenCalledWith('request_undo', { ...ask, preview_id: preview.previewId });
        break;
      case 'restore':
        await api.restoreCopy(job.id, 0, snapshot.headRev);
        expect(rpc).toHaveBeenCalledWith('restore_copy', { ...ask, rev: 0, expected_head: snapshot.headRev });
        break;
      case 'desk':
        await api.takeKeyboard(job.id);
        expect(rpc).toHaveBeenCalledWith('take_keyboard', ask);
        break;
    }
  }
});
it.each([['aws', 200], ['old-pc', 200], ['starting', 202], ['database', 202], ['wait', 202], ['old-app', 426], ['practice', 503]] as const)('checks %s Door responses', async (source, status) => {
  const { api, request } = setup();
  const value = recorded('requests/door-answer-' + source);
  request.mockResolvedValueOnce(Response.json(value, { status }));
  expect(await api.door()).toEqual(value);
  expect(request).toHaveBeenCalledWith('/gate/door', expect.objectContaining({ method: 'POST', body: JSON.stringify(session) }));
  request.mockResolvedValueOnce(Response.json(value, { status: 403 }));
  await expect(api.door()).rejects.toThrow();
});
it('asks the Gatekeeper for power status and checks the cut number', async () => {
  const { api, request } = setup();
  request.mockResolvedValueOnce(Response.json(cut));
  expect(await api.cut('typing', job.id)).toEqual(cut);
  const status = recorded('requests/cut-status');
  request.mockResolvedValueOnce(Response.json(status));
  expect(await api.cutStatus(cut.cutId)).toEqual(status);
  expect(request).toHaveBeenCalledWith('/gate/cut/' + cut.cutId, expect.objectContaining({ method: 'GET' }));
  request.mockResolvedValueOnce(Response.json(status));
  await expect(api.cutStatus(crypto.randomUUID())).rejects.toThrow();
});
it('wakes only once per accepted job and allows a separate page wake', async () => {
  const { api, request } = setup();
  await Promise.all([api.addJob(add), api.addJob(add)]);
  await api.wake(add.id);
  expect(request).toHaveBeenCalledOnce();
  expect(JSON.parse(String(request.mock.calls[0]![1].body))).toEqual({ shopId: session.shopId, guestCredential: session.guestCredential, jobId: add.id });
  await api.wake();
  expect(request).toHaveBeenCalledTimes(2);
});
it('a waiting job found by reading it back wakes the machine once', async () => {
  const { api, request, rpc } = setup();
  rpc.mockResolvedValue({ data: { ...job, state: 'waiting' }, error: null });
  await api.readJob(job.id);
  await api.readJob(job.id);
  expect(request).toHaveBeenCalledOnce();
  expect(JSON.parse(String(request.mock.calls[0]![1].body)).jobId).toBe(job.id);
});
it('a missed wake retries without adding the job twice', async () => {
  vi.useFakeTimers();
  try {
    const { api, request, rpc } = setup();
    request.mockRejectedValueOnce(Error('offline'));
    expect(await api.addJob(add)).toEqual(job);
    await vi.runOnlyPendingTimersAsync();
    expect(request).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledOnce();
    await api.wake(job.id);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
it('an answer about another shop, or without a shop, says nothing about the entry', async () => {
  const { api, rpc } = setup();
  for (const shopId of [crypto.randomUUID(), undefined]) {
    rpc.mockResolvedValue({ data: { ...job, shopId }, error: null });
    await expect(api.addJob(add)).rejects.toThrow(/answer/i);
    await expect(api.readJob(job.id)).rejects.toThrow(/answer/i);
  }
});
it('every question names its shop, also the first one of somebody who has no credential', async () => {
  const { rpc, request } = setup();
  const api = backend({ gate: '/gate', rpc, request, session: { contract: session.contract, shopId: session.shopId } });
  await api.readJob(job.id);
  expect(rpc).toHaveBeenCalledWith('read_job', { shop_id: session.shopId, job_id: job.id });
});
it('rejects a row returned for a different form', async () => {
  const { api, rpc } = setup();
  rpc.mockResolvedValueOnce({ data: [row], error: null });
  await expect(api.findRecords('another', '')).rejects.toThrow();
});
it.each(['practice', 'old_pc'] as const)('rejects %s receipts on both cloud paths', async place => {
  const { api, rpc } = setup();
  const saved = snapshot.jobs.find(j => j.state === 'saved')!;
  const receipt = { ...saved.receipt!, jobId: add.id, place };
  rpc.mockResolvedValue({ data: { ...saved, shopId: add.shopId, rightsVersion: 1, id: add.id, receipt }, error: null });
  await expect(api.addJob(add)).rejects.toThrow(/receipt/i);
  await expect(api.readJob(add.id)).rejects.toThrow(/receipt/i);
});
it.each([400, 429, 503])('a second wake with status %i replaces any pending retry', async status => {
  vi.useFakeTimers();
  try {
    const { api, request } = setup();
    request.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(new Response(null, { status }));
    await expect(api.wake(add.id)).rejects.toThrow('offline');
    expect(vi.getTimerCount()).toBe(1);
    await expect(api.wake(add.id)).rejects.toMatchObject({ status });
    expect(vi.getTimerCount()).toBe(status === 400 ? 0 : 1);
    api.stopWakes();
    await vi.advanceTimersByTimeAsync(60000);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
it('an accepted job never wakes a shop opened while the call was pending', async () => {
  const { api, rpc, request } = setup();
  let finish!: () => void;
  rpc.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ data: job, error: null });
  }));
  const pending = api.addJob(add);
  rpc.mockResolvedValueOnce({ data: { ...guest, shopId: crypto.randomUUID() }, error: null });
  await api.openGuestShop();
  finish();
  expect(await pending).toEqual(job);
  expect(request).not.toHaveBeenCalled();
  await expect(api.readJob(add.id, add.shopId)).rejects.toThrow(/shop/i);
  expect(rpc).toHaveBeenCalledTimes(2);
});
it('opening a guest shop cannot allow practice for a previous non-guest door', async () => {
  const { rpc, request } = setup();
  const api = backend({ gate: '/gate', rpc, request, session: { contract: session.contract, shopId: crypto.randomUUID() } });
  let finish!: () => void;
  request.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve(Response.json(recorded('requests/door-answer-practice'), { status: 503 }));
  }));
  const pending = api.door();
  rpc.mockResolvedValueOnce({ data: guest, error: null });
  await api.openGuestShop();
  finish();
  await expect(pending).rejects.toThrow('Unexpected door answer');
});
it('keeps the database status for the outbox', async () => {
  const api = backend({ gate: '/gate', session, rpc: async () => ({ data: null, status: 429, error: { code: 'busy' } }) });
  await expect(api.addJob(add)).rejects.toMatchObject({ status: 429, code: 'busy' });
});
it('a late guest reply cannot replace the shop opened last', async () => {
  const { api, rpc } = setup();
  let finish!: () => void;
  rpc.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ data: { ...guest, shopId: crypto.randomUUID() }, error: null });
  }));
  const pending = api.openGuestShop();
  rpc.mockResolvedValueOnce({ data: guest, error: null });
  await api.openGuestShop();
  finish();
  await expect(pending).rejects.toThrow(/shop/i);
  expect(await api.addJob(add)).toEqual(job);
});
it('stopping wakes silences a failure still in flight', async () => {
  const { rpc, request } = setup();
  const onWakeError = vi.fn();
  const api = backend({ gate: '/gate', session, rpc, request, onWakeError });
  request.mockRejectedValueOnce(Error('offline'));
  const pending = api.wake(add.id);
  api.stopWakes();
  await expect(pending).rejects.toThrow('offline');
  expect(onWakeError).not.toHaveBeenCalled();
});

/** 3 MB in pieces, after a good beginning. It counts how much of it somebody took. */
function huge(status = 200) {
  const taken = { pieces: 0, stopped: false };
  const body = new ReadableStream<Uint8Array>({
    pull(to) { to.enqueue(new Uint8Array(64 * 1024).fill(32)); if (++taken.pieces === 48) to.close(); },
    cancel() { taken.stopped = true; },
  });
  return { taken, response: new Response(body, { status, headers: { 'Content-Type': 'application/json' } }) };
}

it('an answer of the database above 1 MB is not read to its end, and the entry counts as unknown and not as refused', async () => {
  const [first, second] = [huge(), huge()];
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(first.response).mockResolvedValueOnce(second.response);
  const api = backend({ gate: '/gate', session: { contract: 1, shopId: add.shopId }, url: 'https://db.example.org', publishableKey: 'hpk_v1.local' });
  const options = { shopId: add.shopId, send: api.addJob, readJob: api.readJob };
  expect(await deliverOne(add, options)).toEqual({ pendingRead: add });
  expect(await deliverOne({ pendingRead: add }, options)).toEqual({ failed: { job: add, reason: 'unknown' } });
  for (const { taken } of [first, second]) {
    expect(taken.stopped).toBe(true);
    expect(taken.pieces).toBeLessThan(20);
  }
});
it('an answer of the gate above 1 MB is refused, also when its length says so before', async () => {
  const { api, request } = setup();
  const { taken, response } = huge();
  request.mockResolvedValueOnce(response);
  await expect(api.door()).rejects.toThrow();
  expect(taken.stopped).toBe(true);
  const text = vi.fn();
  request.mockResolvedValueOnce(Object.assign(new Response('{}', { headers: { 'Content-Length': '2000000' } }), { text }));
  await expect(api.door()).rejects.toThrow();
  expect(text).not.toHaveBeenCalled();
});
