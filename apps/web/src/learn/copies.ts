// The copies of the old program that run side by side, each in a worker of its own. A copy that says nothing for a while is taken for dead:
// a new worker takes its place and does the same job once more, and the page is told.
import type { Answer, Ask, Job, Outcome } from './copy.worker';
import type { Setup } from './copy';
import type { Power } from './emulator';
import type { Files } from './rules';

export type Seen = Extract<Answer, { t: 'screen' | 'note' }>;
export interface Kit { power: Power; rules: WebAssembly.Module; book: Files }
export interface Watcher<W> {
  /** This copy starts this work. */
  begin(lane: number, work: W): void;
  seen(lane: number, seen: Seen): void;
  done(lane: number, why?: string): void;
  /** It stopped answering, and a new one does its work. */
  lost(lane: number): void;
}
export class Lost extends Error {}

/** A copy sends something at least twice a second. Also a slow computer gets that far in this time. */
export const SILENT = 12000;

interface Wait { job: Job; setup: Setup; files?: Files; work: unknown; tries: number; done: (o: never) => void; fail: (e: Error) => void }
interface Lane { worker: Worker; ready: boolean; wait?: Wait; heard: number }

export class Copies<W> {
  private lanes: Lane[] = [];
  private line: Wait[] = [];
  private id = 0;
  private hidden = false;
  private ended = false;
  private guard: ReturnType<typeof setInterval>;
  /** How many old computers were started. */
  started = 0;

  constructor(readonly size: number, private kit: Kit, private letters: string, private watcher: Watcher<W>) {
    this.lanes = Array.from({ length: size }, (_, n) => this.plug(n));
    this.guard = setInterval(() => { this.look(); }, 1000);
  }

  private plug(n: number): Lane {
    const worker = new Worker(new URL('./copy.worker.ts', import.meta.url), { type: 'module', name: `copy ${n + 1}` });
    const lane: Lane = { worker, ready: false, heard: performance.now() };
    const mine = () => this.lanes[n] === lane;
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (!mine()) return;
      lane.heard = performance.now();
      if (data.t === 'ready') { lane.ready = true; this.next(); }
      else if (data.t === 'screen' || data.t === 'note') this.watcher.seen(n, data);
      else if (data.t === 'done') {
        const { wait } = lane;
        // A worker keeps the memory of every old computer that ran in it, 16 of them in one run. So each one gets a worker of its own.
        worker.terminate();
        this.lanes[n] = this.plug(n);
        this.watcher.done(n, data.outcome.stop?.why);
        wait?.done(data.outcome as never);
        this.next();
      } else if (data.t === 'broke') this.lose(n, data.why);
    };
    worker.onerror = (e) => { if (mine()) this.lose(n, e.message || 'the copy broke'); };
    const post = (ask: Ask) => { worker.postMessage(ask); };
    post({ t: 'plug', power: this.kit.power, rules: this.kit.rules, book: this.kit.book, letters: this.letters });
    if (this.hidden) post({ t: 'pause', on: true });
    return lane;
  }

  /** Its work goes to a new copy, once. The second time the whole run ends, because then it is no accident. */
  private lose(n: number, why: string) {
    const { worker, wait } = this.lanes[n]!;
    worker.terminate();
    if (this.ended) return;
    if (!wait || wait.tries > 1) {
      const lost = new Lost(why);
      wait?.fail(lost);
      this.end(lost);
      return;
    }
    this.watcher.lost(n);
    this.line.unshift(wait);
    this.lanes[n] = this.plug(n);
  }
  private look() {
    if (this.hidden) return;
    for (const [n, lane] of this.lanes.entries()) if ((lane.wait || !lane.ready) && performance.now() - lane.heard > SILENT) this.lose(n, 'it does not answer');
  }

  private next() {
    for (const [n, lane] of this.lanes.entries()) {
      if (!lane.ready || lane.wait) continue;
      const wait = this.line.shift();
      if (!wait) return;
      wait.tries++;
      this.started++;
      lane.wait = wait;
      lane.heard = performance.now();
      const now = new Date();
      const two = (x: number) => String(x).padStart(2, '0');
      this.watcher.begin(n, wait.work as W);
      lane.worker.postMessage({ t: 'job', id: ++this.id, job: wait.job, setup: wait.setup, files: wait.files, today: `${two(now.getMonth() + 1)}-${two(now.getDate())}-${now.getFullYear()}` } satisfies Ask);
    }
  }

  run<J extends Job>(job: J, setup: Setup, work: W, files?: Files): Promise<Outcome<J['op']>> {
    return new Promise((done, fail) => {
      if (this.ended) { fail(new Lost('switched off')); return; }
      this.line.push({ job, setup, files, work, tries: 0, done: done as (o: never) => void, fail });
      this.next();
    });
  }

  /** Behind a hidden page nothing runs, and no time runs out. */
  hide(on: boolean) {
    if (this.hidden === on || this.ended) return;
    this.hidden = on;
    for (const lane of this.lanes) { lane.heard = performance.now(); lane.worker.postMessage({ t: 'pause', on } satisfies Ask); }
  }

  /** All copies off. Their workers go away, with all their memory. */
  end(why = new Lost('switched off')) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.guard);
    for (const lane of this.lanes) { lane.worker.terminate(); lane.wait?.fail(why); }
    for (const wait of this.line) wait.fail(why);
    this.line = [];
  }
}
