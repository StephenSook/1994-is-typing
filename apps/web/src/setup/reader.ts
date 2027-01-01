// The door to the worker that reads the files. It is opened once, with the page. So everything that our reader needs is on its way before
// a person has chosen anything, and what goes over the line can tell nobody what they chose.
import type { DoctorAnswer, DoctorAsk, DoctorSays } from './doctor.worker';

export interface Asking { answer: Promise<DoctorAnswer>; stop(): void }
export interface Reader { ask(ask: DoctorAsk): Asking }

/** `ms`: a file that makes our reader hang is given up after this time. */
export function openReader(ms = 60_000): Reader {
  let worker: Worker | undefined;
  let next = 0;
  const open = new Map<number, (a: DoctorAnswer) => void>();
  /** Nothing starts it again, for that would be a request because of a file. The message says to load the page again. */
  const end = (a: DoctorAnswer) => { worker?.terminate(); worker = undefined; for (const done of [...open.values()]) done(a); };
  try {
    worker = new Worker(new URL('./doctor.worker.ts', import.meta.url), { type: 'module', name: 'doctor' });
    worker.onmessage = ({ data: { id, ...answer } }: MessageEvent<DoctorSays>) => { open.get(id)?.(answer); };
    worker.onerror = () => { end({ problem: 'noReader' }); };
    worker.onmessageerror = () => { end({ problem: 'noReader' }); };
  } catch { /* Every question gets the answer below. */ }
  return {
    ask(ask) {
      const id = ++next;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const answer = new Promise<DoctorAnswer>((give) => {
        const done = (a: DoctorAnswer) => { clearTimeout(timer); open.delete(id); give(a); };
        open.set(id, done);
        if (!worker) { done({ problem: 'noReader' }); return; }
        timer = setTimeout(() => { done({ problem: 'noReader' }); end({ problem: 'noReader' }); }, ms);
        try { worker.postMessage({ id, ask }); } catch { done({ problem: 'cannotRead' }); }
      });
      return { answer, stop() { if (!open.has(id)) return; worker?.postMessage({ stop: id }); open.get(id)?.({ problem: 'cannotRead' }); } };
    },
  };
}
