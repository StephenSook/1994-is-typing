// The page's side of one old computer. Each one is used for one job and then thrown away, so nothing of a failed try is left.
import type { MachineDays } from './checker';
import { Stop, type Frame, type Plan, type Shown } from './driver';
import type { Answer, Ask, Files, Start } from './pc.worker';

export interface Seen {
  frame(f: Extract<Answer, { t: 'frame' }>): void;
  tell(step: Extract<Answer, { t: 'tell' }>['step']): void;
  /** The screen right before a key of `press` went in. Once for each key, in their order. */
  pressed?(at: Frame): void;
}
export interface Computer {
  start(files: Files, today: Date): Promise<void>;
  type(plan: Plan): Promise<void>;
  /** Nothing when the program says that it has no such customer. */
  open(plan: Plan): Promise<Shown | undefined>;
  /** One key of a person, as the old keyboard sends it. Only the page where a person types by hand uses it. */
  press?(letter: number, scan: number): void;
  files(): Promise<Files>;
  /** The disk as it is, and the computer is off in the same moment. */
  last(): Promise<Files>;
  /** The day that its clock was given, and the day that it has now. A computer that rested or slept is behind our own clock. */
  days(): Promise<MachineDays>;
  /** Stops its clock, so a computer that waits costs nothing. */
  rest(): Promise<void>;
  end(): void;
}
export interface Computers {
  make(seen: Seen): Computer;
  /** Pulls the plug, and gives back what was on the disk in that moment. Nothing when it could not be read any more. */
  cut(): Promise<Files | undefined>;
  /** Time stands still for all of them, or goes on. */
  hold(on: boolean): void;
  end(): void;
}

/** Longer than any single wait of the driver. After this the worker itself is gone or stuck. */
const LIMIT = 180000;
/** How long a computer whose plug is pulled has to say what is on its disk. */
const LAST = 3000;

type Waits = { done: (result: unknown) => void; fail: (error: Error) => void; timer?: ReturnType<typeof setTimeout> };

/** All computers share one worker, so the engine is fetched once and the page may lose the network after that. */
export function computers(engine: Pick<Start, 'engine' | 'wasm'>): Computers {
  let worker: Worker | undefined;
  let waits: Waits | undefined;
  let on: Seen | undefined;
  let held = false;
  const settle = () => { const w = waits; waits = undefined; clearTimeout(w?.timer); return w; };
  /** Only for a computer that is stuck or must stop in the middle. The next one gets a new worker. */
  const pull = (why: Error) => { worker?.terminate(); worker = undefined; on = undefined; settle()?.fail(why); };
  function plug() {
    const made = new Worker(new URL('./pc.worker.ts', import.meta.url), { type: 'module', name: 'old computer' });
    made.onmessage = (e: MessageEvent<Answer>) => {
      const answer = e.data;
      if (answer.t === 'frame') on?.frame(answer);
      else if (answer.t === 'tell') on?.tell(answer.step);
      else if (answer.t === 'pressed') on?.pressed?.(answer.at);
      else if (answer.t === 'done') settle()?.done(answer.result);
      else if (answer.t === 'stop') settle()?.fail(answer.how === 'broken' ? new Error(answer.reason) : new Stop(answer.how, answer.reason));
    };
    made.onerror = (e) => { pull(new Error(e.message || 'the old computer broke')); };
    if (held) made.postMessage({ op: 'hold' } satisfies Ask);
    return made;
  }
  /** Nobody waits in vain for a computer that is held. */
  const patience = () => (held ? undefined : setTimeout(() => { pull(new Stop('stopped', 'the old computer does not answer')); }, LIMIT));
  const ask = <T>(message: Ask) => new Promise<T>((done, fail) => {
    waits = { done: done as Waits['done'], fail, timer: patience() };
    (worker ??= plug()).postMessage(message);
  });
  const two = (n: number) => String(n).padStart(2, '0');
  /** A computer that was switched off takes no more work. Without this the question would start a new one in secret. */
  const own = <T>(seen: Seen, message: Ask) => (on === seen ? ask<T>(message) : Promise.reject(new Stop('stopped', 'the old computer was switched off')));
  const make = (seen: Seen, given = new Date(), stands = false): Computer => ({
    async start(files, d) {
      on = seen;
      given = d;
      const seconds = (d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds();
      await ask({ op: 'start', start: { ...engine, files, today: `${two(d.getMonth() + 1)}-${two(d.getDate())}-${d.getFullYear()}`, seconds } });
      stands = true;
    },
    type: (plan) => own(seen, { op: 'type', plan }),
    open: (plan) => own(seen, { op: 'open', plan }),
    press: (letter, scan) => { if (on === seen) worker?.postMessage({ op: 'press', letter, scan } satisfies Ask); },
    files: () => own(seen, { op: 'files' }),
    last: async () => { const files = await own<Files>(seen, { op: 'last' }); if (on === seen) on = undefined; return files; },
    async days() {
      const nights = await own<number>(seen, { op: 'nights' });
      const day = (d: Date) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
      return { start: day(given), end: day(new Date(given.getFullYear(), given.getMonth(), given.getDate() + nights)) };
    },
    rest: () => own(seen, { op: 'rest' }),
    end() {
      if (on !== seen) return;
      on = undefined;
      // One whose start was stopped can still run in there. So its worker goes with it.
      if (waits || !stands) pull(new Stop('stopped', 'the old computer was switched off'));
      else worker?.postMessage({ op: 'off' } satisfies Ask);
    },
  });
  function cut() {
    const old = worker;
    const ran = on;
    worker = undefined;
    on = undefined;
    settle()?.fail(new Stop('stopped', 'the power was cut'));
    if (!old || !ran) { old?.terminate(); return Promise.resolve(undefined); }
    return new Promise<Files | undefined>((done) => {
      const end = (files?: Files) => { clearTimeout(timer); old.terminate(); done(files); };
      const timer = setTimeout(end, LAST);
      old.onmessage = (e: MessageEvent<Answer>) => { if (e.data.t === 'disk') end(e.data.files); };
      old.onerror = () => { end(); };
      old.postMessage({ op: 'cut' } satisfies Ask);
    });
  }
  function hold(now: boolean) {
    if (now === held) return;
    held = now;
    if (waits) { clearTimeout(waits.timer); waits.timer = patience(); }
    worker?.postMessage({ op: now ? 'hold' : 'go' } satisfies Ask);
  }
  return { make, cut, hold, end: () => pull(new Stop('stopped', 'the practice copy was closed')) };
}
