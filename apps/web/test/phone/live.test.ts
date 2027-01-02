import { expect, it, vi } from 'vitest';
import { ClientMessage, DoorAnswer } from '@1994/contract';
import { live } from '../../src/phone/live';
import { add, event, recorded, snapshot } from './recorded';

const aws = DoorAnswer.parse(recorded('requests/door-answer-aws'));
if (aws.source !== 'aws') throw Error('fixture');
const end = Date.parse(aws.endsAt);

const HOUR = 3_600_000;
/** The time that the shop says from the beginning on. */
let during: number | undefined;
function setup(...answers: unknown[]) {
  let shown = true;
  let changed = () => {};
  const look = (value: boolean) => { shown = value; changed(); };
  const unwatch = vi.fn();
  const sight = { seen: () => shown, watch: (run: () => void) => { changed = run; return unwatch; } };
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
  const onDoor = vi.fn();
  const now = vi.fn(() => end - 90000);
  const steady = vi.fn(() => now());
  /** Most tests are about a shop that does not say what time it is. */
  const server = vi.fn((): number | undefined => during);
  const client = live({ shopId: add.shopId, door, Socket, clock: { now, steady, later, server }, onDoor, sight });
  return { steady, client, sockets, timers, door, onDoor, now, look, unwatch, server };
}

it('validates every message and requests a full screen for a missing frame', async () => {
  const { client, sockets } = setup();
  await client.ready;
  const socket = sockets[0]!;
  expect(socket.url).toBe(aws.url);
  expect(socket.protocol).toEqual(['lambda-microvms', 'lambda-microvms.authentication.' + aws.token, 'lambda-microvms.port.8080']);
  expect(socket.url).not.toContain(aws.token);
  socket.message(snapshot);
  // Nobody can read what it says about this entry. So nothing good is said of it any more, and at once, and the shop is asked about it.
  socket.message({ ...event('job-saved', 'job'), seq: 2, state: 'eaten' });
  expect([client.page.jobs.get(add.id)?.state, client.page.asks.has(add.id)]).toEqual(['checking', true]);
  expect(client.page.needSnapshot).toBe(false);
  socket.message(null);
  socket.onmessage?.call(socket as unknown as WebSocket, new MessageEvent('message', { data: '{' }));
  expect(client.badMessages).toBe(3);
  // And nobody can tell what the last two said, so the machine is asked for everything, once.
  expect(client.page.needSnapshot).toBe(true);
  expect(socket.send.mock.calls).toEqual([[JSON.stringify({ t: 'need_snapshot' })]]);
  // An older word about it than the one that nobody could read changes nothing. A newer one does.
  socket.message({ ...snapshot, seq: 5, headRev: 8 });
  expect(client.page.jobs.get(add.id)?.state).toBe('checking');
  socket.message({ ...snapshot, seq: 6, headRev: 8, jobs: snapshot.jobs.map((job) => (job.id === add.id ? { ...job, stateVersion: 5 } : job)) });
  expect(client.page.jobs.get(add.id)?.state).toBe('waiting');
  socket.message({ ...event('screen-part', 'screen'), seq: 7 });
  expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ t: 'need_full_screen' }));
  socket.message({ ...event('box-started', 'box'), seq: 8 });
  expect(socket.send).toHaveBeenCalledTimes(2);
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
  const { client, sockets, timers, onDoor } = setup(...['starting', 'wait', 'practice'].map(s => recorded('requests/door-answer-' + s)));
  await client.ready;
  expect(timers[0]?.ms).toBe(2000);
  await timers[0]!.run();
  expect(timers[1]?.ms).toBe(15000);
  await timers[1]!.run();
  expect(onDoor.mock.calls.map(c => c[0].source)).toEqual(['starting', 'wait', 'practice']);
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
it('reconnects with increasing pauses and gets a fresh snapshot after a cut', async () => {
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
  sockets[2]!.message({ ...event('power-stopped', 'power'), seq: snapshot.seq + 1 });
  expect(client.page.needSnapshot).toBe(true);
  expect(sockets[2]!.close).toHaveBeenCalledOnce();
  await timers.at(-1)!.run();
  sockets[3]!.message(snapshot);
  expect(client.page.needSnapshot).toBe(false);
  client.close();
});

it('asks once for a snapshot after a gap and keeps the line', async () => {
  const { client, sockets, timers } = setup();
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  socket.message({ ...event('job-saved', 'job'), seq: snapshot.seq + 5 });
  socket.message({ ...event('job-saved', 'job'), seq: snapshot.seq + 6 });
  expect(client.page.needSnapshot).toBe(true);
  expect(socket.send.mock.calls).toEqual([[JSON.stringify({ t: 'need_snapshot' })]]);
  expect(socket.close).not.toHaveBeenCalled();
  const wait = timers.at(-1)!;
  socket.message({ ...snapshot, seq: snapshot.seq + 7, headRev: 8 });
  expect(client.page.needSnapshot).toBe(false);
  expect(wait.cancel).toHaveBeenCalled();
  client.close();
});
it('starts again when the snapshot it asked for never comes', async () => {
  const { client, sockets, timers } = setup();
  await client.ready;
  sockets[0]!.message(snapshot);
  sockets[0]!.message({ ...event('job-saved', 'job'), seq: snapshot.seq + 5 });
  await timers.at(-1)!.run();
  expect(sockets[0]!.close).toHaveBeenCalledOnce();
  client.close();
});
it('gives each socket eight seconds for its first snapshot and backs off until one arrives', async () => {
  const { client, sockets, timers } = setup();
  await client.ready;
  let pause = 0;
  for (const index of [0, 1]) {
    const deadline = timers.at(-1)!;
    expect(deadline.ms).toBe(8000);
    sockets[index]!.message({ ...snapshot, shopId: crypto.randomUUID() });
    await deadline.run();
    expect(sockets[index]!.close).toHaveBeenCalledOnce();
    const retry = timers.at(-1)!;
    expect(retry.ms).toBeGreaterThan(pause);
    pause = retry.ms;
    await retry.run();
  }
  const deadline = timers.at(-1)!;
  sockets[2]!.message(snapshot);
  expect(deadline.cancel).toHaveBeenCalledOnce();
  await deadline.run();
  expect(sockets[2]!.close).not.toHaveBeenCalled();
  client.close();
});
it('requests a full screen when the snapshot itself follows a gap', async () => {
  const { client, sockets } = setup();
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  socket.message(event('screen-full', 'screen'));
  socket.message({ ...snapshot, seq: 4 });
  expect(client.page.needSnapshot).toBe(false);
  expect(socket.send.mock.calls).toEqual([[JSON.stringify({ t: 'need_full_screen' })]]);
  client.close();
});
it.each(['gap', 'reconnect', 'early screen'])('asks once per missing full screen after %s', async reason => {
  const { client, sockets, timers } = setup();
  await client.ready;
  const first = sockets[0]!;
  if (reason !== 'early screen') {
    first.message(snapshot);
    first.message(event('screen-full', 'screen'));
  }
  if (reason === 'reconnect') {
    first.drop();
    await timers.at(-1)!.run();
  }
  const socket = sockets.at(-1)!;
  const part = event('screen-part', 'screen');
  const seq = reason === 'gap' ? 4 : 1;
  socket.message({ ...part, seq });
  expect(socket.send.mock.calls).toEqual([[JSON.stringify({ t: 'need_snapshot' })]]);
  socket.message({ ...snapshot, seq: seq + 1 });
  const ask = JSON.stringify({ t: 'need_full_screen' });
  expect(socket.send.mock.calls[1]).toEqual([ask]);
  socket.message({ ...part, seq: seq + 2 });
  socket.message({ ...part, seq: seq + 3 });
  expect(socket.send).toHaveBeenCalledTimes(2);
  socket.message({ ...event('screen-full', 'screen'), seq: seq + 4 });
  socket.message({ ...part, baseFrame: 80, frame: 81, seq: seq + 5 });
  expect(socket.send.mock.calls.slice(1)).toEqual([[ask], [ask]]);
  client.close();
});
it.each(['old-pc', 'old-app'])('opens no socket when the door says %s', async source => {
  const { client, sockets, timers } = setup(recorded('requests/door-answer-' + source));
  await client.ready;
  expect([sockets.length, timers.length]).toEqual([0, 0]);
  client.close();
});
it('sends a key only with my own lease and numbers every press', async () => {
  const { client, sockets } = setup();
  await client.ready;
  const socket = sockets[0]!;
  const key = ClientMessage.parse(recorded('requests/client-press'));
  if (key.t !== 'press') throw Error('fixture');
  socket.message(snapshot);
  expect(client.press(key.press)).toBe(false);
  socket.message({ ...event('keyboard-other', 'keyboard'), seq: snapshot.seq + 1 });
  expect(client.press(key.press)).toBe(false);
  const mine = event('keyboard-mine', 'keyboard');
  socket.message({ ...mine, seq: snapshot.seq + 2 });
  expect([client.press(key.press), client.press(key.press)]).toEqual([true, true]);
  expect(socket.send.mock.calls.map(c => JSON.parse(c[0]).n)).toEqual([1, 2]);
  if (!('lease' in mine)) throw Error('fixture');
  socket.message({ ...mine, seq: snapshot.seq + 3, lease: mine.lease + 1 });
  client.press(key.press);
  expect(JSON.parse(socket.send.mock.lastCall![0])).toMatchObject({ n: 1, lease: mine.lease + 1 });
  client.close();
});

const here = JSON.stringify({ t: 'here' });

it('says every 10 seconds that somebody is looking, so AWS keeps the socket and the machine', async () => {
  const { client, sockets, timers, now } = setup();
  await client.ready;
  const socket = sockets[0]!;
  expect(timers.some((t) => t.ms === 10000)).toBe(false);
  socket.message(snapshot);
  socket.send.mockClear();
  for (let n = 1; n <= 3; n++) {
    now.mockReturnValue(end - 90000 + n * 10000);
    await timers.filter((t) => t.ms === 10000).at(-1)!.run();
    expect(socket.send.mock.calls.filter(([m]) => m === here)).toHaveLength(n);
    socket.message({ ...event('here', 'here'), seq: 1 + n });
  }
  expect(sockets).toHaveLength(1);
  client.close();
});
it('treats 25 silent seconds as a lost machine', async () => {
  const { client, sockets, timers, now } = setup();
  await client.ready;
  sockets[0]!.message(snapshot);
  now.mockReturnValue(end - 90000 + 26000);
  await timers.filter((t) => t.ms === 250).at(-1)!.run();
  expect(sockets[0]!.close).toHaveBeenCalled();
  expect(client.page.needSnapshot).toBe(true);
  await timers.at(-1)!.run();
  expect(sockets).toHaveLength(2);
  client.close();
});
it('a hidden page says nothing, does not wake the machine, and comes back when somebody looks', async () => {
  const { client, sockets, timers, door, look, unwatch } = setup();
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  look(false);
  socket.send.mockClear();
  await timers.filter((t) => t.ms === 10000).at(-1)!.run();
  expect(socket.send).not.toHaveBeenCalled();
  socket.drop(); // AWS cuts it after a minute
  await timers.at(-1)!.run();
  expect(door).toHaveBeenCalledOnce();
  expect(client.page.jobs.size).toBeGreaterThan(0); // the line stays on the page
  look(true);
  await vi.waitFor(() => expect(sockets).toHaveLength(2));
  expect(door).toHaveBeenCalledTimes(2);
  client.close();
  expect(unwatch).toHaveBeenCalledOnce();
});
it.each([[1, 0], [9, 0], [19, 0], [24, 0], [1, 3600000]])('a machine that says nothing more is lost after 25 seconds and not later: the last word came after %i, and somebody set the clock back by %i after it', async (last, back) => {
  const { client, sockets, timers, now, steady } = setup();
  const start = end - 900000;
  now.mockReturnValue(start);
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  let at = 0;
  let spoke = false;
  const to = (ms: number) => { steady.mockReturnValue(start + ms); now.mockReturnValue(start + ms - (spoke ? back : 0)); };
  // The clock of the test: every timer runs at its own time, as in a browser.
  const known = new Map<object, number>(timers.map((t) => [t, t.ms]));
  while (sockets.length === 1 && at < 200000 && !socket.close.mock.calls.length) {
    for (const t of timers) if (!known.has(t)) known.set(t, at + t.ms);
    const [next, due] = [...known].filter(([t]) => !(t as { cancel: { mock: { calls: unknown[] } } }).cancel.mock.calls.length).sort((a, b) => a[1] - b[1])[0]!;
    if (!spoke && due > last * 1000) { at = last * 1000; to(at); spoke = true; socket.message({ ...snapshot, t: 'here', seq: 2, rightsVersion: undefined, headRev: undefined, eventNo: undefined, power: undefined, paused: undefined, jobs: undefined }); continue; }
    at = due;
    to(at);
    known.set(next, Infinity);
    await (next as (typeof timers)[number]).run();
  }
  expect(client.badMessages).toBe(0);
  expect(at).toBe(last * 1000 + 25000);
  client.close();
});
it('a page that slept longer than a short look away believes nothing it knew before a new picture comes', async () => {
  const { client, sockets, look, now } = setup();
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  expect(client.page.needSnapshot).toBe(false);
  look(false);
  socket.send.mockClear();
  now.mockReturnValue(end - 90000 + 20000);
  look(true);
  // The browser may have dropped what came meanwhile, and the socket still looks open.
  expect(client.page.needSnapshot).toBe(true);
  expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ t: 'need_snapshot' }));
  socket.message({ ...snapshot, seq: 2 });
  expect(client.page.needSnapshot).toBe(false);
  expect(sockets).toHaveLength(1);
  client.close();
});
it('a page that slept longer than a line may be silent does not ask the old line any more: it opens a new one at once', async () => {
  const { client, sockets, timers, look, now } = setup();
  await client.ready;
  sockets[0]!.message(snapshot);
  look(false);
  sockets[0]!.send.mockClear();
  now.mockReturnValue(end - 90000 + 25000);
  look(true);
  expect(sockets[0]!.send).not.toHaveBeenCalled();
  expect(sockets[0]!.close).toHaveBeenCalled();
  await timers.at(-1)!.run();
  expect(sockets).toHaveLength(2);
  client.close();
});
it('a page opened in a hidden tab waits, and a short look away keeps its socket', async () => {
  const { client, sockets, look } = setup();
  await client.ready;
  const socket = sockets[0]!;
  socket.message(snapshot);
  socket.send.mockClear();
  look(false);
  look(true);
  expect(socket.send.mock.calls).toEqual([[here]]);
  expect(sockets).toHaveLength(1);
  client.close();
});

it.each([
  ['the door says to come back in 30 days', { source: 'wait', retryAfterSeconds: 30 * 86400 }, 0],
  ['the key is good for 30 days', { ...aws, endsAt: new Date(end + 30 * 86400000).toISOString() }, 1],
] as const)('no wait is longer than an hour, because a browser takes a very long one for none: %s', async (_name, answer, sockets) => {
  const { client, timers, door, now, sockets: open } = setup(answer);
  await client.ready;
  expect(open).toHaveLength(sockets);
  const HOUR = 3600000;
  for (let hour = 0; hour < 30; hour++) {
    expect(Math.max(...timers.map((t) => t.ms))).toBeLessThanOrEqual(HOUR);
    now.mockReturnValue(now() + HOUR);
    await timers.filter((t) => t.ms === HOUR).at(-1)!.run();
    expect(door).toHaveBeenCalledOnce();
  }
  // When the time has come it does ask.
  now.mockReturnValue(now() + 31 * 86400000);
  await timers.filter((t) => t.ms === HOUR).at(-1)!.run();
  expect(door).toHaveBeenCalledTimes(2);
  client.close();
});
it('a message above 1 MB is not read', async () => {
  const { client, sockets } = setup();
  await client.ready;
  const parse = vi.spyOn(JSON, 'parse');
  sockets[0]!.message({ ...snapshot, more: 'x'.repeat(1024 * 1024) });
  expect(parse).not.toHaveBeenCalled();
  expect([client.badMessages, client.page.needSnapshot]).toEqual([1, true]);
  sockets[0]!.message(snapshot);
  expect(client.page.needSnapshot).toBe(false);
  client.close();
});

const WRONG = [['an hour and a half ahead', 1.5 * HOUR], ['three hours ahead', 3 * HOUR], ['ten years ahead', 87600 * HOUR], ['three hours behind', -3 * HOUR], ['in 1994', Date.parse('1994-01-04T09:00:00Z') - end]] as const;
it.each(WRONG)('the date of this device is wrong (%s): what the door gives is used all the same, and it is renewed before the shop says that it is over', async (_, off) => {
  during = end - 90000;
  try {
    const { client, sockets, timers, now, steady, door, server } = setup();
    now.mockReturnValue(end - 90000 + off);
    steady.mockReturnValue(5000);
    await client.ready;
    // The date is set only now, and that is later than the door was asked. So this line is the second one.
    sockets[0]!.drop();
    await timers.at(-1)!.run();
    const socket = sockets.at(-1)!;
    expect(sockets).toHaveLength(2);
    socket.message(snapshot);
    expect(client.page.needSnapshot).toBe(false);
    expect(timers.some((t) => t.ms === 60000), 'half a minute before the end').toBe(true);
    // The end is counted from the answer on, whatever the date says meanwhile.
    steady.mockReturnValue(5000 + 90000);
    server.mockReturnValue(end);
    socket.message({ ...snapshot, seq: 2, headRev: 9 });
    expect(client.page.headRev).not.toBe(9);
    expect(door).toHaveBeenCalledTimes(2);
    client.close();
  } finally { during = undefined; }
});
it('nobody says what time it is, and the date of this device says that the door has ended: the line is tried, and it ends when the machine ends it', async () => {
  const { client, sockets, timers, now, door } = setup();
  sockets[0]?.drop();
  now.mockReturnValue(end + 3 * HOUR);
  await client.ready;
  timers.length = 0;
  sockets.at(-1)?.drop();
  await timers.at(-1)!.run();
  sockets.at(-1)!.message(snapshot);
  expect(client.page.needSnapshot).toBe(false);
  const asked = door.mock.calls.length;
  sockets.at(-1)!.drop();
  expect(client.page.needSnapshot).toBe(true);
  await timers.at(-1)!.run();
  expect(door).toHaveBeenCalledTimes(asked + 1);
  client.close();
});
it('the shop itself says that the time of the door is over: no line is opened, whatever the date of this device says', async () => {
  during = end + 1;
  try {
    const { client, sockets, now } = setup();
    now.mockReturnValue(end - 90000);
    await client.ready;
    expect(sockets).toHaveLength(0);
    client.close();
  } finally { during = undefined; }
});
