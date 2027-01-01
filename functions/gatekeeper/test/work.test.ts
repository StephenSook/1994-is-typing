import { createHmac } from 'node:crypto';
import { expect, test } from 'vitest';
import { CONTRACT_VERSION, DoorAnswer, WakeAnswer } from '@1994/contract';
import { Refused } from '@1994/lambda/database';
import { NoRoom, type Machines } from '@1994/lambda/machines';
import { ticketKey } from '@1994/lambda/ticket';
import { guarded } from '@1994/lambda/web';
import { work, type Tools } from '../src/work.ts';

const shop = '00000000-0000-4000-8000-000000000001';
const now = Date.parse('2027-01-03T12:00:00Z');
const sha = 'a'.repeat(64);
const credential = 'g'.repeat(43);

function bench(reserved: object = { state: 'ready', machineId: 'vm', url: 'machine.example', reservationId: 'r1', fence: 1, mustStart: false, look: true }, may: object = {}) {
  const asked: { name: string; args: Record<string, unknown>; as: string }[] = [];
  const looks: string[] = [];
  let minutes = 0;
  const machines: Machines = {
    run: async () => ({ id: 'vm', url: 'machine.example' }), alive: async () => true, stop: async () => undefined,
    key: async (_id, m) => { minutes = m; return 'the key of AWS'; }, look: async (m) => { looks.push(m.id); },
  };
  const tools: Tools = {
    machines, key: async () => 'ours', now: () => now, house: { backend: 'b', publishableKey: 'p', gate: 'g', checker: 'c' },
    visitor: (shown) => async (name, args) => {
      asked.push({ name, args, as: shown?.bearer ? `${shown.bearer}, page ${shown.signIn}` : 'guest' });
      return { shopId: shop, role: 'guest', rightsVersion: 4, session: 'one', kind: 'guest', place: 'cloud', sees: 'everything', endsAt: '2027-01-03T12:20:00Z', work: true, ...may };
    },
    call: async (name, args) => {
      asked.push({ name, args, as: 'service' });
      if (name === 'machine_copy') return { object: args.object ?? `shops/${shop}/${args.new_sha}`, objectVersion: 'v1' };
      return name === 'machine_started' ? { keep: true } : reserved;
    },
    links: { read: async (o, v) => `read ${o} ${v}`, write: async (o) => ({ url: `write ${o}`, headers: { 'if-none-match': '*' } }) },
  };
  const post = async (rawPath: string, body: unknown, method = 'POST', headers = {}) => {
    const r = await guarded(() => work({ rawPath, headers, body: JSON.stringify(body), requestContext: { http: { method } } }, tools));
    return { status: r.statusCode, body: JSON.parse(r.body) };
  };
  return { tools, asked, looks, post, minutes: () => minutes };
}
const request = { contract: CONTRACT_VERSION, shopId: shop, guestCredential: credential };

test('an open door says where, how long, and who it is', async () => {
  const b = bench();
  const { status, body } = await b.post('/gate/door', request);
  const door = DoorAnswer.parse(body);
  if (door.source !== 'aws') throw Error('no door');
  expect([status, door.port, door.sees, door.endsAt, door.token, b.minutes()]).toEqual([200, 8080, 'everything', '2027-01-03T12:20:00.000Z', 'the key of AWS', 20]);
  const [ticket, mark] = new URL(door.url).searchParams.get('ticket')!.split('.');
  expect(JSON.parse(Buffer.from(ticket!, 'base64url').toString())).toEqual({ session: 'one', rightsVersion: 4, sees: 'everything', until: Date.parse('2027-01-03T12:20:00Z') });
  expect(mark).toBe(createHmac('sha256', Buffer.from(ticketKey('ours', 'r1'), 'hex')).update(ticket!).digest('hex'));
  expect(JSON.stringify(body)).not.toContain(credential);
});

test('caller before ready gets starting', async () => {
  for (const reserved of [{ state: 'reserved', mustStart: true, reservationId: 'r1', fence: 1 }, { state: 'reserved', mustStart: false }, { state: 'starting', mustStart: false, machineId: 'vm', url: 'u' }, { state: 'stopping', mustStart: false, machineId: 'vm', url: 'u' }]) {
    const { status, body } = await bench(reserved).post('/door', request);
    expect([status, DoorAnswer.parse(body)]).toEqual([202, { source: 'starting', waitingFor: 'machine', retryAfterSeconds: 2 }]);
  }
});

test('no room: a guest gets the practice copy, and a real shop stays in line', async () => {
  for (const [kind, status, body] of [['guest', 503, { source: 'practice', reason: 'full' }], ['shop', 202, { source: 'wait', retryAfterSeconds: 20 }]] as const) {
    const b = bench({ state: 'reserved', mustStart: true, reservationId: 'r1', fence: 1 }, { kind });
    b.tools.machines.run = async () => { throw new NoRoom(); };
    const r = await b.post('/door', request);
    expect([r.status, DoorAnswer.parse(r.body)]).toEqual([status, body]);
    expect(WakeAnswer.parse((await b.post('/wake', { shopId: shop, guestCredential: credential })).body)).toEqual({ state: 'wait' });
  }
});

test('a shop on its own computer needs no machine, and an old page is told so', async () => {
  const b = bench({}, { place: 'old_pc', kind: 'shop' });
  expect((await b.post('/door', request)).body).toEqual({ source: 'old_pc' });
  expect((await b.post('/wake', { shopId: shop })).body).toEqual({ state: 'off' });
  expect(b.asked.every((a) => a.name === 'may_open')).toBe(true);
  expect(await b.post('/door', { contract: CONTRACT_VERSION - 1, something: 'else' })).toEqual({ status: 426, body: { source: 'old_app' } });
});

test('somebody who may not come in starts no machine', async () => {
  const b = bench();
  b.tools.visitor = () => async () => { throw new Refused(410, 'gone'); };
  for (const path of ['/door', '/wake']) expect((await b.post(path, path === '/door' ? request : { shopId: shop })).status).toBe(410);
  expect(b.asked).toEqual([]);
});

test('the visitor asks as the visitor', async () => {
  const b = bench();
  await b.post('/door', request);
  await b.post('/door', { contract: CONTRACT_VERSION, shopId: shop }, 'POST', { authorization: 'Bearer x', 'x-sign-in': '7' });
  expect(b.asked.filter((a) => a.name === 'may_open')).toEqual([
    { name: 'may_open', as: 'guest', args: { shop_id: shop, guest_credential: credential } }, { name: 'may_open', as: 'Bearer x, page 7', args: { shop_id: shop } }]);
});

test('a wake rings only when there is work', async () => {
  const b = bench();
  expect((await b.post('/wake', { shopId: shop, jobId: shop, guestCredential: credential })).body).toEqual({ state: 'on' });
  expect(b.looks).toEqual(['vm']);
  const idle = bench(undefined, { work: false });
  expect((await idle.post('/wake', { shopId: shop })).body).toEqual({ state: 'on' });
  expect(idle.asked.map((a) => a.name)).toEqual(['may_open']);
});

test('a machine that does not hear the bell is not called on', async () => {
  const b = bench();
  b.tools.machines.look = async () => { throw Error('no answer'); };
  expect((await b.post('/wake', { shopId: shop })).status).toBe(500);
});

test('a machine gets one address for one copy', async () => {
  const b = bench();
  const me = { shopId: shop, fence: 3, secret: '5'.repeat(64), runner: 2 };
  expect((await b.post('/copy', { ...me, read: 'programs/sccv/start' })).body).toEqual({ url: 'read programs/sccv/start v1' });
  expect((await b.post('/copy', { ...me, write: sha })).body).toEqual({ url: `write shops/${shop}/${sha}`, headers: { 'if-none-match': '*' } });
  expect(b.asked[0]!.args).toEqual({ shop_id: shop, fence: 3, secret: me.secret, runner: 2, caller_key: 'ours', object: 'programs/sccv/start' });
  for (const bad of [me, { ...me, write: '../x' }, { ...me, read: 'x', write: sha }]) expect((await b.post('/copy', bad)).status).toBe(400);
});

test('anything else is refused', async () => {
  const b = bench();
  expect((await b.post('/nothing', {})).status).toBe(404);
  expect((await b.post('/constructor', {})).status).toBe(404);
  expect((await b.post('/door', {}, 'GET')).status).toBe(405);
  expect((await b.post('/door', null)).status).toBe(400);
  expect((await b.post('/door', { ...request, more: 1 })).status).toBe(400);
});
