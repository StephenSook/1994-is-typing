import { DoorAnswer } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { live } from '../../src/phone/live';
import { initial, receive } from '../../src/phone/store';
import { add, event, recorded, snapshot } from './recorded';

const aws = DoorAnswer.parse(recorded('requests/door-answer-aws'));
if (aws.source !== 'aws') throw Error('fixture');
const end = Date.parse(aws.endsAt);

async function connect(time: number, known = initial(add.shopId), door = async () => aws) {
  const sockets: Socket[] = [];
  class Socket {
    onmessage: WebSocket['onmessage'] = null;
    onclose: WebSocket['onclose'] = null;
    onerror: WebSocket['onerror'] = null;
    send = vi.fn();
    close = vi.fn();
    constructor() { sockets.push(this); }
    hear(value: unknown) {
      this.onmessage?.call(this as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify(value) }));
    }
  }
  const now = vi.fn(() => time);
  const timers: { ms: number; run: () => Promise<void> }[] = [];
  const clock = { now, server: now, later(ms: number, run: () => Promise<void>) { timers.push({ ms, run }); return () => {}; } };
  const client = live({ shopId: add.shopId, known, Socket, clock, door });
  await client.ready;
  return { client, now, sockets, timers };
}

it('an expired door answer cannot open a socket', async () => {
  const { client, sockets } = await connect(end);
  try { expect(sockets).toHaveLength(0); } finally { client.close(); }
});

it('a success at the exact expiry time needs another check', async () => {
  const { client, sockets, now } = await connect(end - 90000);
  try {
    sockets[0]!.hear(snapshot);
    now.mockReturnValue(end);
    sockets[0]!.hear({ ...event('job-saved', 'job'), seq: 2 });
    expect(client.page.needSnapshot).toBe(true);
    expect(client.page.jobs.get(add.id)?.state).toBe('waiting');
  } finally { client.close(); }
});

it('a retired socket cannot change a fresh picture or renew the new socket', async () => {
  const { client, sockets, timers } = await connect(end - 90000);
  try {
    sockets[0]!.hear(snapshot);
    const heartbeat = timers.find(t => t.ms === 10000)!;
    const renew = timers.find(t => t.ms === 60000)!;
    await renew.run();
    sockets[1]!.hear(snapshot);
    await heartbeat.run();
    expect(sockets[1]!.send).not.toHaveBeenCalled();
    sockets[0]!.hear({ ...event('job-saved', 'job'), seq: 2 });
    expect(client.page.jobs.get(add.id)?.state).toBe('waiting');
    await renew.run();
    expect(sockets).toHaveLength(2);
  } finally { client.close(); }
});

it('a picture of another shop cannot supply this shop with jobs', async () => {
  const shopId = crypto.randomUUID();
  const other = receive(initial(shopId), { ...snapshot, shopId }, 0);
  const { client } = await connect(end - 90000, other);
  try { expect(client.page.jobs.size).toBe(0); } finally { client.close(); }
});

it('a failed door call is retried so the phone can get a fresh picture', async () => {
  const door = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue(aws);
  const { client, timers, sockets } = await connect(end - 90000, undefined, door);
  try {
    await timers[0]!.run();
    sockets[0]!.hear(snapshot);
    expect(client.page.needSnapshot).toBe(false);
  } finally { client.close(); }
});

it('a picture of an older book is thrown away, a new one is asked for at once, and when that one is old too a new line opens', async () => {
  const { client, sockets, timers } = await connect(end - 90000, { ...initial(add.shopId), headRev: snapshot.headRev + 1 });
  const asked = () => sockets[0]!.send.mock.calls.filter(([said]) => said === JSON.stringify({ t: 'need_snapshot' })).length;
  try {
    sockets[0]!.hear(snapshot);
    expect([client.page.needSnapshot, asked()]).toEqual([true, 1]);
    sockets[0]!.hear({ ...snapshot, seq: 2 });
    expect([client.page.needSnapshot, asked()]).toEqual([true, 1]);
    await timers.filter(t => t.ms === 8000).at(-1)!.run();
    await timers.at(-1)!.run();
    expect(sockets).toHaveLength(2);
    sockets[1]!.hear({ ...snapshot, headRev: snapshot.headRev + 1 });
    expect(client.page.needSnapshot).toBe(false);
  } finally { client.close(); }
});
