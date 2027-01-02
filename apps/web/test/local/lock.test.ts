// Who has the lock of the practice book. The locks here are a stand-in that keeps the rules of the Web Locks standard for `signal` and `steal`.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { onlyHere } from '../../src/local/keep';

interface Held { no: (error: Error) => void }
beforeEach(() => {
  let held: Held | undefined;
  const waits: (() => void)[] = [];
  const request = (_: string, { steal, signal }: { steal?: boolean; signal?: AbortSignal }, run: () => Promise<void>) => new Promise<void>((done, no) => {
    const grant = () => {
      const mine: Held = held = { no };
      void run().then(() => { if (held === mine) { held = undefined; waits.shift()?.(); } done(); });
    };
    if (steal) { held?.no(new DOMException('stolen', 'AbortError')); return grant(); }
    if (!held) return grant();
    waits.push(grant);
    signal?.addEventListener('abort', () => { waits.splice(waits.indexOf(grant), 1); no(signal.reason as Error); });
  });
  vi.stubGlobal('navigator', { locks: { request, query: async () => ({}) } });
});
afterEach(() => { vi.unstubAllGlobals(); });

test('a second tab is told so, and a tab that lets go makes room', async () => {
  const first = await onlyHere();
  await expect(onlyHere()).rejects.toMatchObject({ why: 'open_elsewhere' });
  await expect(first.still()).resolves.toBeUndefined();
  first.letGo();
  await expect(onlyHere()).resolves.toBeDefined();
});

test('a person takes it over: the first tab hears it once, and cannot open the book with the number of the other one', async () => {
  const taken = vi.fn();
  const first = await onlyHere(false, taken);
  const second = await onlyHere(true);
  await expect(first.still()).rejects.toMatchObject({ why: 'open_elsewhere' });
  expect(taken).toHaveBeenCalledOnce();
  await expect(second.still()).resolves.toBeUndefined();
  // What the first one lets go of is not its own any more.
  first.letGo();
  await expect(onlyHere()).rejects.toMatchObject({ why: 'open_elsewhere' });
});

test('nobody has it: to take it over is to open it', async () => {
  const taken = vi.fn();
  const only = await onlyHere(true, taken);
  await expect(only.still()).resolves.toBeUndefined();
  only.letGo();
  await new Promise((done) => { setTimeout(done); });
  expect(taken).not.toHaveBeenCalled();
});
