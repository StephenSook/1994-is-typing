import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { NoRoom, type Machines } from '../src/machines.ts';
import { oneMachine, type Helpers } from '../src/shop.ts';
import { sign, ticketKey } from '../src/ticket.ts';
import { Stop } from '../src/web.ts';

const shop = '00000000-0000-4000-8000-000000000001';
const now = Date.parse('2027-01-03T12:00:00Z');

/** The rules of `reserve_machine` in short. The real ones are tested in tests/sql, also with real calls at the same moment. */
function bench(over: Partial<Machines> = {}) {
  const shops = { fence: 0, state: 'none', reservationId: '', hash: '', machineId: undefined as string | undefined, url: undefined as string | undefined };
  const said: string[] = [];
  const payloads: Record<string, unknown>[] = [];
  const dead = new Set<string>();
  const stopped: string[] = [];
  const deaf = { to: '', times: 0 };
  let seconds = 0;
  let endsAt: string | undefined;
  let keep = true;
  const machines: Machines = {
    async run(number, payload, s) { payloads.push(payload as Record<string, unknown>); seconds = s; return { id: `vm-${number}`, url: 'machine.example' }; },
    alive: async (id) => !dead.has(id), stop: async (id) => { stopped.push(id); }, key: async () => 'a key', look: async () => undefined, ...over,
  };
  const tools: Helpers = {
    machines, key: async () => 'ours', now: () => now, house: { backend: 'b', publishableKey: 'p', gate: 'g', checker: 'c' }, pause: async () => undefined,
    async call(name, args) {
      said.push(name);
      if (name === deaf.to && deaf.times-- > 0) throw Error('no answer');
      if (name === 'reserve_machine') {
        const mustStart = ['none', 'stopped'].includes(shops.state);
        if (mustStart) Object.assign(shops, { fence: shops.fence + 1, state: 'reserved', reservationId: `r${shops.fence + 1}`, hash: args.secret_hash, machineId: undefined, url: undefined });
        return { ...shops, mustStart, look: true, endsAt };
      }
      if (name === 'machine_started') { Object.assign(shops, { state: 'starting', machineId: args.machine_id, url: args.url }); return { keep }; }
      if (name === 'machine_lost') { shops.state = 'stopped'; return {}; }
      throw Error(name);
    },
  };
  return { deaf, shops, said, payloads, dead, stopped, tools, until: (at?: string) => { endsAt = at; }, late: () => { keep = false; }, seconds: () => seconds };
}

test('two callers, one machine', async () => {
  const b = bench();
  const got = await Promise.all([oneMachine(shop, b.tools), oneMachine(shop, b.tools), oneMachine(shop, b.tools)]);
  expect(got.map((x) => x.state)).toEqual(['starting', 'starting', 'starting']);
  expect(b.payloads.length).toBe(1);
});

test('the machine gets its secret, and the database only the hash', async () => {
  const b = bench();
  await oneMachine(shop, b.tools);
  const { secret, ...rest } = b.payloads[0]!;
  expect(createHash('sha256').update(secret as string).digest('hex')).toBe(b.shops.hash);
  expect(secret).toMatch(/^[0-9a-f]{64}$/); // the only shape that the database takes
  expect(rest).toEqual({ shopId: shop, fence: 1, reservationId: 'r1', ticketKey: ticketKey('ours', 'r1'), backend: 'b', publishableKey: 'p', gate: 'g', checker: 'c' });
});

test('a ready machine is given out, and one that AWS has ended is replaced at once', async () => {
  const b = bench();
  await oneMachine(shop, b.tools);
  b.shops.state = 'ready';
  expect(await oneMachine(shop, b.tools)).toMatchObject({ state: 'ready', id: 'vm-r1', url: 'machine.example', look: true });
  b.dead.add('vm-r1');
  expect(await oneMachine(shop, b.tools)).toEqual({ state: 'starting' });
  expect(b.payloads.length).toBe(2);
  expect(b.shops).toMatchObject({ fence: 2, machineId: 'vm-r2' });
});

test('failed reservation can be retaken', async () => {
  let fail: Error | null = new NoRoom();
  const b = bench({ run: async (number) => { if (fail) throw fail; return { id: `vm-${number}`, url: 'machine.example' }; } });
  expect(await oneMachine(shop, b.tools)).toEqual({ state: 'full' });
  fail = Error('AWS');
  await expect(oneMachine(shop, b.tools)).rejects.toThrow('AWS');
  fail = null;
  expect(await oneMachine(shop, b.tools)).toEqual({ state: 'starting' });
  expect(b.shops).toMatchObject({ fence: 3, state: 'starting' });
});

test('a lost answer of AWS is asked for again with the same number and the same payload', async () => {
  const asked: string[] = [];
  const b = bench({ run: async (...all) => { asked.push(JSON.stringify(all)); if (asked.length < 3) throw Error('no answer'); return { id: 'vm', url: 'machine.example' }; } });
  expect(await oneMachine(shop, b.tools)).toEqual({ state: 'starting' });
  expect(asked.length).toBe(3);
  expect(new Set(asked).size).toBe(1);
  expect(b.said).not.toContain('machine_lost');
});

test('a machine that the database never hears of is stopped', async () => {
  const b = bench();
  Object.assign(b.deaf, { to: 'machine_started', times: 2 });
  expect(await oneMachine(shop, b.tools)).toEqual({ state: 'starting' });
  expect(b.stopped).toEqual([]);
  const c = bench();
  Object.assign(c.deaf, { to: 'machine_started', times: 3 });
  await expect(oneMachine(shop, c.tools)).rejects.toThrow('no answer');
  expect(c.stopped).toEqual(['vm-r1']);
  expect(c.shops.state).toBe('stopped');
});

test('a machine that came too late is stopped', async () => {
  const b = bench();
  b.late();
  await oneMachine(shop, b.tools);
  expect(b.stopped).toEqual(['vm-r1']);
});

test('no machine lives longer than its shop, or than 8 hours', async () => {
  for (const [ends, seconds] of [[undefined, 28800], ['2027-01-03T12:30:00Z', 1860], ['2027-01-05T12:00:00Z', 28800], ['2027-01-03T11:59:30Z', 60]] as const) {
    const b = bench();
    b.until(ends);
    await oneMachine(shop, b.tools);
    expect(b.seconds()).toBe(seconds);
  }
});

test('a shop that is over gets nothing', async () => {
  const b = bench();
  b.tools.call = async () => ({ over: true });
  await expect(oneMachine(shop, b.tools)).rejects.toEqual(new Stop(410, 'gone'));
});

test('a ticket has one form, and each machine its own key', () => {
  const ticket = { session: 's', rightsVersion: 1, sees: 'everything', until: 1 } as const;
  const key = ticketKey('ours', 'r1');
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  expect(ticketKey('ours', 'r2')).not.toBe(key);
  const [body, mark] = sign(key, ticket).split('.');
  expect(JSON.parse(Buffer.from(body!, 'base64url').toString())).toEqual(ticket);
  expect(mark).toMatch(/^[0-9a-f]{64}$/);
  // crates/runner reads this very text in its own test.
  expect(sign('00'.repeat(32), ticket)).toBe('eyJzZXNzaW9uIjoicyIsInJpZ2h0c1ZlcnNpb24iOjEsInNlZXMiOiJldmVyeXRoaW5nIiwidW50aWwiOjF9.55191889d06717da50254c2c0d6a61a8794d4ea91f45eb05d339761431de5816');
});
