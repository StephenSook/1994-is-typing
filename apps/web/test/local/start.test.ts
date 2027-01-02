// Ways in which the start of an old computer can end badly. Each time its worker is gone before anybody else can have the book or the engine.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { computers } from '../../src/local/computer';
import { openKeep } from '../../src/local/keep';
import type { Answer, Ask } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { book, oldComputers, program, realChecker } from './book';

/** What a worker says when it is asked to start. */
let says: (ask: Ask, tell: (answer: Answer) => void) => void;
const made: FakeWorker[] = [];
class FakeWorker {
  onmessage?: (e: { data: Answer }) => void;
  onerror?: (e: { message: string }) => void;
  ended = false;
  asked: string[] = [];
  constructor() { made.push(this); }
  postMessage(ask: Ask) {
    this.asked.push(ask.op);
    queueMicrotask(() => { if (!this.ended) says(ask, (data) => this.onmessage?.({ data })); });
  }
  terminate() { this.ended = true; }
}
const fine = (ask: Ask, tell: (answer: Answer) => void) => { if (ask.op === 'cut') tell({ t: 'disk', files: [...program, ...book] }); else if (ask.op !== 'off') tell({ t: 'done', result: undefined }); };
const engine = { engine: 'x.js', wasm: new Uint8Array() };
let n = 0;
beforeEach(() => { vi.stubGlobal('Worker', FakeWorker); vi.spyOn(console, 'warn').mockReturnValue(undefined); made.length = 0; says = fine; });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });
const openOne = async () => runPractice({ keep: await openKeep(`start ${n++}`), checker: await realChecker(), computers: computers(engine), program, book }, { dark: 0, retry: 100000, onEvent: () => undefined });

it('the page closes the copy while a computer starts', async () => {
  const practice = await openOne();
  says = (ask, tell) => { if (ask.op !== 'start') fine(ask, tell); }; // it never answers
  void practice.cut();
  await vi.waitFor(() => expect(made).toHaveLength(2));
  await vi.waitFor(() => expect(made[1]!.asked).toEqual(['start']));
  practice.close();
  // load() gives the lock back right after this line.
  expect(made.map((w) => w.ended)).toEqual([true, true]);
});

it.each([['js-dos stops', 'broken', 'js-dos stopped: no memory'], ['js-dos does not answer in time', 'stopped', 'js-dos does not answer']] as const)('%s while a computer starts, and the next one gets a worker of its own', async (_, how, reason) => {
  const practice = await openOne();
  says = (ask, tell) => { if (ask.op === 'start') tell({ t: 'stop', how, reason }); else fine(ask, tell); };
  void practice.cut();
  await vi.waitFor(() => expect(made[1]?.ended).toBe(true));
  practice.close();
});

it('the first computer of all fails: the copy does not open, and nothing is left', async () => {
  says = (ask, tell) => { if (ask.op === 'start') tell({ t: 'stop', how: 'broken', reason: 'no memory' }); else fine(ask, tell); };
  await expect(openOne()).rejects.toThrow('no memory');
  expect(made.map((w) => w.ended)).toEqual([true]);
});

it('the worker itself breaks, or says nothing for three minutes', async () => {
  const seen = { frame: () => undefined, tell: () => undefined };
  says = () => undefined;
  const all = computers(engine);
  const broken = all.make(seen).start([], new Date());
  made[0]!.onerror!({ message: 'no such file' });
  await expect(broken).rejects.toThrow('no such file');
  vi.useFakeTimers();
  const silent = expect(all.make(seen).start([], new Date())).rejects.toThrow('does not answer');
  await vi.advanceTimersByTimeAsync(180000);
  await silent;
  expect(made.map((w) => w.ended)).toEqual([true, true]);
});

it('nobody waits in vain for a computer that is held, and a new one is held too', async () => {
  const seen = { frame: () => undefined, tell: () => undefined };
  says = () => undefined;
  vi.useFakeTimers();
  const all = computers(engine);
  let ended = false;
  const start = all.make(seen).start([], new Date()).finally(() => { ended = true; });
  const silent = expect(start).rejects.toThrow('does not answer');
  all.hold(true);
  all.hold(true);
  await vi.advanceTimersByTimeAsync(600000);
  expect(ended).toBe(false);
  all.hold(false);
  expect(made[0]!.asked).toEqual(['start', 'hold', 'go']);
  await vi.advanceTimersByTimeAsync(180000);
  await silent;
  all.hold(true);
  const next = all.make(seen).start([], new Date());
  expect(made[1]!.asked).toEqual(['hold', 'start']);
  all.end();
  await expect(next).rejects.toThrow('closed');
});

it('the time in which a person holds the old computer is not time in which the program typed', async () => {
  const checker = await realChecker();
  const held: boolean[] = [];
  const real = performance.now.bind(performance);
  let more = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => real() + more);
  const reads = async () => { practice.hold(true); await Promise.resolve(); more = 60000; practice.hold(false); };
  const own = { ...oldComputers(checker, reads), hold: (on: boolean) => { held.push(on); } };
  let ms: number | undefined;
  const told: boolean[] = [];
  const practice = await runPractice({ keep: await openKeep(`start ${n++}`), checker, computers: own, program, book }, { dark: 0, onEvent: (e) => { if (e.t === 'job' && e.receipt) ({ ms } = e.receipt); if (e.t === 'line') told.push(e.paused); } });
  await practice.save({ name: 'Sample, Ann', postcode: '50010000', state: 'PE', group: 'N' });
  await vi.waitFor(() => expect(ms).toBeDefined());
  expect(held).toEqual([true, false]);
  expect(told).toEqual([true, false]);
  expect(ms).toBeLessThan(60000);
  practice.close();
});

it('a person who was asked and went away holds the old computer for a minute, and a copy that is closed holds nothing', async () => {
  const held: boolean[] = [];
  const checker = await realChecker();
  const practice = await runPractice({ keep: await openKeep(`start ${n++}`), checker, computers: { ...oldComputers(checker), hold: (on) => { held.push(on); } }, program, book }, { dark: 0, onEvent: () => undefined });
  vi.useFakeTimers();
  practice.hold(true);
  vi.advanceTimersByTime(59999);
  expect(held).toEqual([true]);
  vi.advanceTimersByTime(1);
  expect(held).toEqual([true, false]);
  practice.hold(false);
  practice.hold(true);
  practice.close();
  vi.advanceTimersByTime(60000);
  expect(held).toEqual([true, false, true]);
});
