// The page's side of the worker that compares files.
import type { Code } from './emulator';
import type { JudgeAnswer, JudgeAsk } from './judge.worker';
import type { Files, Questions } from './rules';

/** So many seconds may one answer take. Counted in ticks, so a page that the browser froze does not wake up to a false alarm. */
export const ANSWER = 60;

export interface Judge {
  ask<K extends keyof Questions>(op: K, question: Questions[K][0]): Promise<Questions[K][1]>;
  keep(folder: string, files: Files): void;
  forget(folder: string): void;
  end(): void;
}

export function judge(rules: Code, letters: string, book: Files): Judge {
  let quiet = 0;
  const clock = setInterval(() => { if (waits.size && ++quiet > ANSWER) { worker.terminate(); fail(new Error('the rules do not answer')); } }, 1000);
  const worker = new Worker(new URL('./judge.worker.ts', import.meta.url), { type: 'module', name: 'rules' });
  const waits = new Map<number, { done: (got: never) => void; fail: (e: Error) => void }>();
  let last = 0;
  let dead: Error | undefined;
  const post = (ask: JudgeAsk) => { worker.postMessage(ask); };
  worker.onmessage = ({ data }: MessageEvent<JudgeAnswer>) => {
    quiet = 0;
    const w = waits.get(data.id);
    waits.delete(data.id);
    if (data.broke === undefined) w?.done(data.got as never);
    else w?.fail(new Error(data.broke));
  };
  const fail = (why: Error) => { clearInterval(clock); dead = why; for (const w of waits.values()) w.fail(why); waits.clear(); };
  worker.onerror = (e) => { fail(new Error(e.message || 'the rules broke')); };
  post({ t: 'plug', rules });
  post({ t: 'keep', folder: 'book', letters, files: book });
  return {
    ask: (op, question) => new Promise((done, fail) => {
      if (dead) { fail(dead); return; }
      if (!waits.size) quiet = 0;
      waits.set(++last, { done: done as (got: never) => void, fail });
      post({ t: 'ask', id: last, op, question });
    }),
    keep: (folder, files) => { post({ t: 'keep', folder, letters, files }); },
    forget: (folder) => { post({ t: 'forget', folder }); },
    end() { worker.terminate(); fail(new Error('switched off')); },
  };
}
