// What a person picked or dropped. Nothing of it leaves this computer: only a worker of this page gets the files.
import type { DoctorAnswer, DoctorAsk } from './doctor.worker';

/** 20 MB, counted in thousands, so no server that says 20 MB can be smaller. */
export const LIMIT = 20_000_000;
export const MOST_FILES = 5_000;
export interface Picked { path: string; file: File }
export type Taken = Picked[] | 'tooBig' | 'twoFolders';

export const sizeOf = (files: Picked[]) => files.reduce((n, { file }) => n + file.size, 0);

/** Counts while it takes, and stops at the limit. */
export function picked(list: FileList): Taken {
  if (list.length > MOST_FILES) return 'tooBig';
  const out: Picked[] = [];
  let bytes = 0;
  for (const file of list) {
    bytes += file.size;
    if (bytes > LIMIT) return 'tooBig';
    out.push({ path: file.webkitRelativePath || file.name, file });
  }
  return out;
}

/** The browser gives the entries only while the drop event runs, so take them first and read them after. */
export function dropped(data: DataTransfer): () => Promise<Taken> {
  const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry() ?? []);
  // Two folders can be two shops. Together they would look like one program that nobody has.
  if (entries.length > 1 && entries.some((e) => e.isDirectory)) return () => Promise.resolve('twoFolders');
  const loose = picked(data.files);
  return () => (entries.length ? walk(entries) : Promise.resolve(loose));
}

export async function walk(entries: FileSystemEntry[]): Promise<Taken> {
  const out: Picked[] = [];
  const todo = [...entries];
  // Files and folders that were seen, also those that still wait. A whole disk must not be listed to its end.
  let [files, folders, bytes] = [0, 0, 0];
  const over = (more: FileSystemEntry[]) => {
    for (const e of more) { if (e.isFile) files++; else folders++; }
    return files > MOST_FILES || folders > MOST_FILES;
  };
  if (over(entries)) return 'tooBig';
  for (let entry = todo.pop(); entry; entry = todo.pop()) {
    if (entry.isFile) {
      const one = entry as FileSystemFileEntry;
      const file = await new Promise<File>((done, fail) => { one.file(done, fail); });
      bytes += file.size;
      if (bytes > LIMIT) return 'tooBig';
      out.push({ path: entry.fullPath, file });
    } else {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      // Chrome gives at most 100 at a time, and an empty list at the end.
      for (;;) {
        const more = await new Promise<FileSystemEntry[]>((done, fail) => { reader.readEntries(done, fail); });
        if (!more.length) break;
        if (over(more)) return 'tooBig';
        todo.push(...more);
      }
    }
  }
  return out;
}

/** One worker for one question. A file that makes our reader hang is given up. Every failure is an answer too. */
export function askDoctor(ask: DoctorAsk, ms = 60_000): { answer: Promise<DoctorAnswer>; stop(): void } {
  let worker: Worker;
  try { worker = new Worker(new URL('./doctor.worker.ts', import.meta.url), { type: 'module', name: 'doctor' }); } catch { return { answer: Promise.resolve({ problem: 'noReader' }), stop() { /* nothing runs */ } }; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => { clearTimeout(timer); worker.terminate(); };
  const answer = new Promise<DoctorAnswer>((done) => {
    const end = (a: DoctorAnswer) => { stop(); done(a); };
    timer = setTimeout(() => { end({ problem: 'cannotRead' }); }, ms);
    worker.onmessage = ({ data }: MessageEvent<DoctorAnswer>) => { end(data); };
    worker.onerror = () => { end({ problem: 'noReader' }); };
    worker.onmessageerror = () => { end({ problem: 'cannotRead' }); };
    try { worker.postMessage(ask); } catch { end({ problem: 'cannotRead' }); }
  });
  return { answer, stop };
}
