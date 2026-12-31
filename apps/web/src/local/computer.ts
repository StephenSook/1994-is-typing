// The page's side of one old computer. Each one is used for one job and then thrown away, so nothing of a failed try is left.
import { Stop, type Plan } from './driver';
import type { Answer, Ask, Files, Start } from './pc.worker';

export interface Seen { frame(f: Extract<Answer, { t: 'frame' }>): void; tell(step: Extract<Answer, { t: 'tell' }>['step']): void }
export interface Computer {
  start(files: Files, today: Date): Promise<void>;
  type(plan: Plan): Promise<void>;
  open(plan: Plan): Promise<{ code: Uint8Array; boxes: Uint8Array[] }>;
  files(): Promise<Files>;
  /** Stops its clock, so a computer that waits costs nothing. */
  rest(): Promise<void>;
  end(): void;
}
export interface Computers { make(seen: Seen): Computer; end(): void }

/** Longer than any single wait of the driver. After this the worker itself is gone or stuck. */
const LIMIT = 180000;

type Waits = { done: (result: unknown) => void; fail: (error: Error) => void; timer: ReturnType<typeof setTimeout> };

/** All computers share one worker, so the engine is fetched once and the page may lose the network after that. */
export function computers(engine: Pick<Start, 'engine' | 'wasm'>): Computers {
  let worker: Worker | undefined;
  let waits: Waits | undefined;
  let on: Seen | undefined;
  const settle = () => { const w = waits; waits = undefined; clearTimeout(w?.timer); return w; };
  /** Only for a computer that is stuck or must stop in the middle. The next one gets a new worker. */
  const pull = (why: Error) => { worker?.terminate(); worker = undefined; settle()?.fail(why); };
  function plug() {
    const made = new Worker(new URL('./pc.worker.ts', import.meta.url), { type: 'module', name: 'old computer' });
    made.onmessage = (e: MessageEvent<Answer>) => {
      const answer = e.data;
      if (answer.t === 'frame') on?.frame(answer);
      else if (answer.t === 'tell') on?.tell(answer.step);
      else if (answer.t === 'done') settle()?.done(answer.result);
      else if (answer.t === 'stop') settle()?.fail(answer.how === 'broken' ? new Error(answer.reason) : new Stop(answer.how, answer.reason));
    };
    made.onerror = (e) => { pull(new Error(e.message || 'the old computer broke')); };
    return made;
  }
  const ask = <T>(message: Ask) => new Promise<T>((done, fail) => {
    const timer = setTimeout(() => { pull(new Stop('stopped', 'the old computer does not answer')); }, LIMIT);
    waits = { done: done as Waits['done'], fail, timer };
    (worker ??= plug()).postMessage(message);
  });
  const two = (n: number) => String(n).padStart(2, '0');
  const make = (seen: Seen): Computer => ({
    start: (files, d) => { on = seen; return ask({ op: 'start', start: { ...engine, files, today: `${two(d.getMonth() + 1)}-${two(d.getDate())}-${d.getFullYear()}` } }); },
    type: (plan) => ask({ op: 'type', plan }),
    open: (plan) => ask({ op: 'open', plan }),
    files: () => ask({ op: 'files' }),
    rest: () => ask({ op: 'rest' }),
    end() {
      if (on !== seen) return;
      on = undefined;
      if (waits) pull(new Stop('stopped', 'the old computer was switched off'));
      else worker?.postMessage({ op: 'off' } satisfies Ask);
    },
  });
  return { make, end: () => pull(new Stop('stopped', 'the practice copy was closed')) };
}
