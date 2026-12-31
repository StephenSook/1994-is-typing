import { expect, it, vi } from 'vitest';
import { DoorAnswer } from '@1994/contract';
import { live } from '../../src/phone/live';
import { add, event, recorded, snapshot } from './recorded';

const aws = DoorAnswer.parse(recorded('requests/door-answer-aws'));
if (aws.source !== 'aws') throw Error('fixture');
const end = Date.parse(aws.endsAt);

function setup(...answers: unknown[]) {
  const sockets: Socket[] = [];
  class Socket {
    onmessage: WebSocket['onmessage'] = null;
    onclose: WebSocket['onclose'] = null;
    onerror: WebSocket['onerror'] = null;
    close = vi.fn();
    send = vi.fn();
    constructor(public url: string, public protocol?: string | string[]) { sockets.push(this); }
    message(value: unknown) { this.onmessage?.call(this as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify(value) })); }
    drop() { this.onclose?.call(this as unknown as WebSocket, new CloseEvent('close')); }
  }
  const timers: { ms: number; run: () => Promise<void>; cancel: () => void }[] = [];
  const later = (ms: number, run: () => Promise<void>) => {
    const cancel = vi.fn();
    timers.push({ ms, run, cancel });
    return cancel;
  };
  const door = vi.fn(async () => DoorAnswer.parse(answers.shift() ?? aws));
  const onSource = vi.fn();
  const now = vi.fn(() => end - 90000);
  const client = live({ shopId: add.shopId, door, Socket, clock: { now, later }, onSource });
  return { client, sockets, timers, door, onSource, now };
}

it('validates every message and requests a full screen for a missing frame', async () => {
  const { client, sockets } = setup();
  await client.ready;
  const socket = sockets[0]!;
  expect(socket.url).toBe(aws.url);
  expect(socket.protocol).toBe(aws.token);
  socket.message(snapshot);
  socket.message({ ...event('job-saved', 'job'), seq: 2, receipt: undefined });
  socket.message(null);
  socket.onmessage?.call(socket as unknown as WebSocket, new MessageEvent('message', { data: '{' }));
  expect(client.badMessages).toBe(3);
  expect(client.page.jobs.get(add.id)?.state).toBe('waiting');
  socket.message({ ...event('screen-part', 'screen'), seq: 2 });
  expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ t: 'need_full_screen' }));
  socket.message({ ...event('box-started', 'box'), seq: 3 });
  expect(socket.send).toHaveBeenCalledOnce();
  client.close();
});
it('rejects a queued success if the phone slept past renewal', async () => {
  const { client, sockets, now } = setup();
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  now.mockReturnValue(end + 1);
  socket.message({ ...event('job-saved', 'job'), seq: 2 });
  expect(client.page.needSnapshot).toBe(true);
  expect(client.page.jobs.get(add.id)?.state).toBe('waiting');
  expect(socket.close).toHaveBeenCalledOnce();
  client.close();
});
it('waits for starting and wait, then offers practice without a cloud socket', async () => {
  const { client, sockets, timers, onSource } = setup(...['starting', 'wait', 'practice'].map(s => recorded('requests/door-answer-' + s)));
  await client.ready;
  expect(timers[0]?.ms).toBe(2000);
  await timers[0]!.run();
  expect(timers[1]?.ms).toBe(15000);
  await timers[1]!.run();
  expect(onSource.mock.calls.map(c => c[0])).toEqual(['starting', 'wait', 'practice']);
  expect(sockets).toHaveLength(0);
  expect(timers).toHaveLength(2);
  client.close();
});
it('renews before expiry and ignores old socket callbacks', async () => {
  const { client, sockets, timers, door } = setup();
  await client.ready;
  const first = sockets[0]!;
  first.message(snapshot);
  expect(timers[0]!.ms).toBeGreaterThan(0);
  expect(timers[0]!.ms).toBeLessThan(90000);
  await timers[0]!.run();
  expect(first.close).toHaveBeenCalledOnce();
  first.drop();
  first.message({ ...event('job-saved', 'job'), seq: 2 });
  expect(client.page.needSnapshot).toBe(true);
  sockets[1]!.message(snapshot);
  expect(client.page.needSnapshot).toBe(false);
  expect(client.page.jobs.get(add.id)?.state).toBe('waiting');
  client.close();
  await timers[1]!.run();
  expect(door).toHaveBeenCalledTimes(2);
});
it('reconnects with increasing pauses and gets a fresh snapshot after a gap', async () => {
  const { client, sockets, timers } = setup();
  await client.ready;
  sockets[0]!.drop();
  expect(timers[0]!.cancel).toHaveBeenCalled();
  const retry = timers.at(-1)!;
  await retry.run();
  sockets[1]!.drop();
  expect(timers.at(-1)!.ms).toBeGreaterThan(retry.ms);
  await timers.at(-1)!.run();
  sockets[2]!.message(snapshot);
  sockets[2]!.message(event('job-saved', 'job'));
  expect(client.page.needSnapshot).toBe(true);
  expect(sockets[2]!.close).toHaveBeenCalledOnce();
  await timers.at(-1)!.run();
  sockets[3]!.message(snapshot);
  expect(client.page.needSnapshot).toBe(false);
  client.close();
});
