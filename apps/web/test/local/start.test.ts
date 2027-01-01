// Four ways in which the start of an old computer can end badly. Each time its worker is gone before anybody else can have the book or the engine.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { computers } from '../../src/local/computer';
import { openKeep } from '../../src/local/keep';
import type { Answer, Ask } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { book, program, realChecker } from './book';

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
const engine = { engine: 'x.js', wasm: {} as WebAssembly.Module };
let n = 0;
beforeEach(() => { vi.stubGlobal('Worker', FakeWorker); vi.spyOn(console, 'warn').mockReturnValue(undefined); made.length = 0; says = fine; });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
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
