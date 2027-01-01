// The door to the worker that reads the files. It is opened with the page. So everything that our reader needs is on its way before a person
// has chosen anything, and what goes over the line can tell nobody what they chose.
import type { DoctorAnswer, DoctorAsk, DoctorSays } from './doctor.worker';

/** `stop` ends the reading of a file. `leave` only lets its answer go, and the worker reads on. */
export interface Asking { answer: Promise<DoctorAnswer>; stop(): void; leave(): void }
export interface Reader { ask(ask: DoctorAsk): Asking }

/** `ms`: a file that makes our reader hang is given up after this time. */
export function openReader(ms = 60_000): Reader {
  let next = 0;
  let worker: Worker | undefined;
  const open = new Map<number, { ask: DoctorAsk; done: (a: DoctorAnswer) => void }>();
  /** After a file that hangs, nothing starts it again, for that would be a request because of a file. The message says to load the page again. */
  const end = (a: DoctorAnswer) => { worker?.terminate(); worker = undefined; for (const { done } of [...open.values()]) done(a); };
  const begin = (): Worker | undefined => {
    try {
      const made = new Worker(new URL('./doctor.worker.ts', import.meta.url), { type: 'module', name: 'doctor' });
      // A new worker gets the open questions under their old numbers. So only the worker of now is heard, not a late word of one before it.
      const ended = () => { if (made === worker) end({ problem: 'noReader' }); };
      made.onmessage = ({ data: { id, ...answer } }: MessageEvent<DoctorSays>) => { if (made === worker) open.get(id)?.done(answer); };
      made.onerror = ended;
      made.onmessageerror = ended;
      return made;
    } catch { return undefined; /* Every question gets the answer below. */ }
  };
  worker = begin();
  return {
    ask(ask) {
      const id = ++next;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const answer = new Promise<DoctorAnswer>((give) => {
        const done = (a: DoctorAnswer) => { clearTimeout(timer); open.delete(id); give(a); };
        open.set(id, { ask, done });
        if (!worker) { done({ problem: 'noReader' }); return; }
        // It ends this question and no other one. When nothing else is open, the worker that hangs is ended too.
        timer = setTimeout(() => { done({ problem: 'noReader' }); if (!open.size) end({ problem: 'noReader' }); }, ms);
        try { worker.postMessage({ id, ask }); } catch { done({ problem: 'cannotRead' }); }
      });
      return {
        answer,
        leave() { open.get(id)?.done({ problem: 'cannotRead' }); },
        /** Ends the worker in the middle of its work, for it cannot listen while it reads. A new one goes on with what else was asked.
            It asks for the same files of ours as the first one, whatever was in the folder. */
        stop() {
          const mine = open.get(id);
          if (!mine) return;
          mine.done({ problem: 'cannotRead' });
          if (!worker) return;
          worker.terminate();
          worker = begin();
          for (const [other, { ask: again }] of open) worker?.postMessage({ id: other, ask: again });
        },
      };
    },
  };
}
