import { expect, test } from 'vitest';
import { NoRoom, type Machines } from '@1994/lambda/machines';
import type { Helpers } from '@1994/lambda/shop';
import { sweep } from '../src/work.ts';

/** `shops`: what happens in each. */
function bench(shops: Record<string, 'none' | 'ready' | 'deaf' | 'full' | 'broken' | 'over'>) {
  const looks: string[] = [];
  const runs: string[] = [];
  const machines: Machines = {
    alive: async () => true, stop: async () => undefined, key: async () => 'k',
    run: async (number) => { if (shops[number] === 'full') throw new NoRoom(); runs.push(number); return { id: number, url: 'u' }; },
    look: async ({ id }) => { if (shops[id] === 'deaf') throw Error('no answer'); looks.push(id); },
  };
  const tools: Helpers = {
    machines, key: async () => 'ours', house: { backend: 'b', publishableKey: 'p', gate: 'g', checker: 'c' },
    call: async (name, args) => {
      if (name === 'open_work') return Object.keys(shops).map((shopId) => ({ shopId }));
      if (name !== 'reserve_machine') return { keep: true };
      const id = args.shop_id as string;
      if (shops[id] === 'broken') throw Error('the database');
      if (shops[id] === 'over') return { over: true };
      return ['ready', 'deaf'].includes(shops[id]!) ? { state: 'ready', mustStart: false, reservationId: id, machineId: id, url: 'u', look: true } : { state: 'reserved', mustStart: true, reservationId: id, fence: 1 };
    },
  };
  return { tools, looks, runs };
}

test('each shop is helped once, and one that fails holds up nobody', async () => {
  const b = bench({ a: 'none', b: 'ready', c: 'broken', d: 'full', e: 'deaf', f: 'ready', g: 'none', h: 'over' });
  expect(await sweep(b.tools)).toEqual({ found: 8, looked: 2, started: 2, noRoom: 1, failed: 3 });
  expect([b.looks.sort(), b.runs.sort()]).toEqual([['b', 'f'], ['a', 'g']]);
});

test('an empty line starts no machine', async () => {
  const b = bench({});
  expect(await sweep(b.tools)).toEqual({ found: 0, looked: 0, started: 0, noRoom: 0, failed: 0 });
});

test('a database that does not answer is a failed run', async () => {
  const b = bench({});
  b.tools.call = async () => { throw Error('gone'); };
  await expect(sweep(b.tools)).rejects.toThrow('gone');
});
