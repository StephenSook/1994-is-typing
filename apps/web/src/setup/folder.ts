// What a person picked or dropped. Nothing of it leaves this computer: only a worker of this page gets the files.
import type { DoctorAnswer, DoctorAsk } from './doctor.worker';

/** 20 MB, counted in thousands, so no server that says 20 MB can be smaller. */
export const LIMIT = 20_000_000;
export const MOST_FILES = 5_000;
export interface Picked { path: string; file: File }

export const picked = (list: FileList): Picked[] => [...list].map((file) => ({ path: file.webkitRelativePath || file.name, file }));
export const sizeOf = (files: Picked[]) => files.reduce((n, { file }) => n + file.size, 0);

/** The browser gives the entries only while the drop event runs, so take them first and read them after. */
export function dropped(data: DataTransfer): () => Promise<Picked[]> {
  const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry() ?? []);
  const loose = picked(data.files);
  return () => (entries.length ? walk(entries) : Promise.resolve(loose));
}

async function walk(entries: FileSystemEntry[]): Promise<Picked[]> {
  const out: Picked[] = [];
  const todo = [...entries];
  for (let entry = todo.pop(); entry; entry = todo.pop()) {
    if (entry.isFile) {
      const one = entry as FileSystemFileEntry;
      out.push({ path: entry.fullPath, file: await new Promise<File>((done, fail) => { one.file(done, fail); }) });
    } else {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // Chrome gives at most 100 at a time, and an empty list at the end.
      for (;;) {
        const more = await new Promise<FileSystemEntry[]>((done, fail) => { reader.readEntries(done, fail); });
        if (!more.length) break;
        todo.push(...more);
      }
    }
    // A whole disk was dropped. The size says no anyway, so stop looking.
    if (out.length > MOST_FILES || sizeOf(out) > LIMIT) break;
  }
  return out;
}

/** One worker for one question. A file that makes our reader hang is given up. */
export function askDoctor(ask: DoctorAsk, ms = 60_000): { answer: Promise<DoctorAnswer>; stop(): void } {
  const worker = new Worker(new URL('./doctor.worker.ts', import.meta.url), { type: 'module', name: 'doctor' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { clearTimeout(timer); worker.terminate(); };
  const answer = new Promise<DoctorAnswer>((done) => {
    const end = (a: DoctorAnswer) => { stop(); done(a); };
    timer = setTimeout(() => { end({ problem: 'cannotRead' }); }, ms);
    worker.onmessage = ({ data }: MessageEvent<DoctorAnswer>) => { end(data); };
    worker.onerror = () => { end({ problem: 'cannotRead' }); };
    worker.postMessage(ask);
  });
  return { answer, stop };
}
