// @vitest-environment node
// What one worker says about its old computer. The computer and the hands are played.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const pc = { rests: 0, goes: true };
vi.mock('../../src/learn/emulator', () => ({
  say: (m: { t: string }) => { said.push(m.t); },
  Emulator: class {
    found = false;
    onRest = () => {};
    get rests() { return pc.rests; }
    start() { return Promise.resolve(); }
    files() { return []; }
    end() {}
    /** A timer of ours looks who has slept enough, also when the old computer stands still. */
    sleep() { return new Promise<void>((wake) => { setTimeout(() => { if (pc.goes) pc.rests++; this.onRest(); wake(); }, 5); }); }
  },
}));
vi.mock('../../src/learn/rules', () => ({ loadRules: () => Promise.resolve({ keep() {} }) }));
vi.mock('../../src/learn/copy', () => ({
  Stuck: class extends Error {},
  Copy: class {
    entered = {};
    constructor(private e: { sleep(): Promise<void> }) {}
    /** A wait that counts the rests of the old computer. */
    async reopen() { while (pc.rests < 1e9) await this.e.sleep(); }
  },
}));
let said: string[] = [];
let tell: (e: { data: unknown }) => void;
beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('self', { addEventListener: (_: string, f: typeof tell) => { tell = f; } }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Red before: a copy whose old computer stood still said twice a second that it is alive, so nobody took it for dead and the run never ended. */
it('says that it is alive only while the old computer goes on', async () => {
  await import('../../src/learn/copy.worker');
  tell({ data: { t: 'plug', power: {}, rules: {}, book: [], letters: '' } });
  await vi.advanceTimersByTimeAsync(10);
  tell({ data: { t: 'job', id: 1, job: { op: 'reopen', plan: {}, values: {} }, setup: { given: {} } } });
  await vi.advanceTimersByTimeAsync(5000);
  expect(said.filter((t) => t === 'alive').length).toBeGreaterThan(5);
  pc.goes = false;
  await vi.advanceTimersByTimeAsync(600);
  said = [];
  await vi.advanceTimersByTimeAsync(20000);
  expect(said).toEqual([]);
});
