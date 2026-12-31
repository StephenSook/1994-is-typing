import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Copies, Lost, SILENT } from '../../src/learn/copies';

/** A worker that starts, and then does only what the test tells it to. */
class Fake {
  static all: Fake[] = [];
  onmessage?: (e: { data: unknown }) => void;
  onerror?: unknown;
  got: { t: string }[] = [];
  off = false;
  constructor() { Fake.all.push(this); }
  postMessage(m: { t: string }) { this.got.push(m); if (m.t === 'plug') queueMicrotask(() => { this.say({ t: 'ready' }); }); }
  say(data: unknown) { this.onmessage?.({ data }); }
  terminate() { this.off = true; }
  get jobs() { return this.got.filter((m) => m.t === 'job').length; }
}
const lost = vi.fn();
const make = (size: number) => new Copies<string>(size, {} as never, 'cp860', { begin() {}, seen() {}, done() {}, lost });

beforeEach(() => { Fake.all = []; lost.mockClear(); vi.useFakeTimers(); vi.stubGlobal('Worker', Fake); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('gives the work of a silent copy to a new one, once', async () => {
  const copies = make(1);
  const job = copies.run({ op: 'visit' }, {} as never, 'x');
  await vi.advanceTimersByTimeAsync(SILENT + 1500);
  expect([Fake.all.length, Fake.all[0]!.off, Fake.all[1]!.jobs]).toEqual([2, true, 1]);
  expect(lost).toHaveBeenCalledWith(0);
  Fake.all[1]!.say({ t: 'done', id: 2, outcome: { files: [] } });
  await expect(job).resolves.toEqual({ files: [] });
  copies.end();
});

it('starts each old computer in a new worker, so the memory of the last one is free', async () => {
  const copies = make(1);
  const jobs = [copies.run({ op: 'visit' }, {} as never, 'x'), copies.run({ op: 'visit' }, {} as never, 'y')];
  await vi.advanceTimersByTimeAsync(10);
  Fake.all[0]!.say({ t: 'done', id: 1, outcome: { files: [] } });
  await vi.advanceTimersByTimeAsync(10);
  expect([Fake.all[0]!.off, Fake.all[0]!.jobs, Fake.all[1]!.jobs]).toEqual([true, 1, 1]);
  Fake.all[1]!.say({ t: 'done', id: 2, outcome: { files: [] } });
  await Promise.all(jobs);
  expect(lost).not.toHaveBeenCalled();
  copies.end();
});

it('ends the run when the second copy is silent too', async () => {
  const copies = make(2);
  const both = Promise.allSettled([copies.run({ op: 'visit' }, {} as never, 'x'), copies.run({ op: 'visit' }, {} as never, 'y')]);
  await vi.advanceTimersByTimeAsync(2 * SILENT + 4000);
  expect((await both).map((r) => r.status === 'rejected' && r.reason instanceof Lost)).toEqual([true, true]);
  expect(Fake.all.every((w) => w.off)).toBe(true);
});

it('a hidden page is not a dead copy', async () => {
  const copies = make(1);
  void copies.run({ op: 'visit' }, {} as never, 'x').catch(() => {});
  await vi.advanceTimersByTimeAsync(10);
  copies.hide(true);
  await vi.advanceTimersByTimeAsync(5 * SILENT);
  expect([Fake.all.length, lost.mock.calls.length, Fake.all[0]!.got.at(-1)]).toEqual([1, 0, { t: 'pause', on: true }]);
  copies.end();
});
