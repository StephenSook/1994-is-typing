// What a person picked or dropped. Nothing of it leaves this computer: only a worker of this page gets the files.
import type { Files } from '../learn/rules';
import { UNLISTED, UNOPENED } from './shapes';

/** 20 MB, counted in thousands, so no server that says 20 MB can be smaller. */
export const LIMIT = 20_000_000;
export const MOST_FILES = 5_000;
/** Without `file`, the browser named it but could not open it: it is locked, or a cloud disk has not brought it yet. `cut`: it is a folder that
    was not listed to its end. */
export interface Picked { path: string; file?: File; cut?: true }
/** Is the person gone on to something else? Then nobody waits for this walk. */
export type Gone = () => boolean;
export type Taken = Picked[] | 'tooBig' | 'twoFolders' | 'cannotRead' | 'noSample';

export const sizeOf = (files: Picked[]) => files.reduce((n, { file }) => n + (file?.size ?? 0), 0);

/** Does the work for each one, 50 at a time: whoever is done takes the next one. So a slow one costs no other one. What `add` brings on the way is
    begun at once, also when the one that brought it is not done yet. After `ms`, or when `enough` says so, nobody starts another one, and what is not
    done by then is not waited for. */
export function each<T>(first: T[], work: (one: T, add: (more: T[]) => void) => Promise<unknown>, ms: number, enough: () => boolean = () => false): Promise<void> {
  return new Promise((done) => {
    const todo = [...first];
    let [busy, over] = [0, false];
    const end = () => { over = true; clearTimeout(timer); done(); };
    const timer = setTimeout(end, ms);
    const add = (more: T[]) => { todo.push(...more); next(); };
    const next = () => {
      while (!over && !enough() && busy < 50 && todo.length) {
        busy++;
        void work(todo.shift()!, add).catch(() => undefined).then(() => { busy--; next(); });
      }
      if (!over && (enough() || !busy)) end();
    };
    next();
  });
}

/** The bytes of all of them, for the worker. One that cannot be opened stays in the list as UNOPENED, so the others can still be read. What is
    not there after `ms` counts as not opened too, for a cloud disk without a line can wait for ever. */
export async function readAll(picked: Picked[], ms = 30_000): Promise<Files> {
  const out = picked.map(({ path, cut }): Files[number] => [path, cut ? UNLISTED : UNOPENED]);
  const there = picked.flatMap(({ file }, i) => (file ? [{ file, i }] : []));
  await each(there, async ({ file, i }) => { out[i] = [out[i]![0], new Uint8Array(await file.arrayBuffer())]; }, ms);
  // One that comes later must not change the list any more.
  return [...out];
}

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
export function dropped(data: DataTransfer): (gone?: Gone) => Promise<Taken> {
  const items = [...data.items].filter((item) => item.kind !== 'string');
  const entries = items.flatMap((item) => item.webkitGetAsEntry() ?? []);
  // The browser does not hand over one of them. Then the rest is not what the person dropped.
  if (entries.length && entries.length < items.length) return () => Promise.resolve('cannotRead');
  // Two folders can be two shops. Together they would look like one program that nobody has.
  if (entries.length > 1 && entries.some((e) => e.isDirectory)) return () => Promise.resolve('twoFolders');
  const loose = picked(data.files);
  return (gone) => (entries.length ? walk(entries, gone) : Promise.resolve(loose));
}

/** What a stuck disk does not hand over in this time is named, and the rest is read. It is less than the page waits. */
export const LISTED = 50_000;
export async function walk(entries: FileSystemEntry[], gone: Gone = () => false, ms = LISTED): Promise<Taken> {
  // Each thing stands here as not opened from the moment that we hear its name, until the browser hands it over.
  const out = new Map<FileSystemEntry, Picked>();
  // Files and folders that were seen, also those that still wait. A whole disk must not be listed to its end.
  let [files, folders, bytes] = [0, 0, 0];
  const tooBig = () => files > MOST_FILES || folders > MOST_FILES || bytes > LIMIT;
  const heard = (more: FileSystemEntry[]): FileSystemEntry[] => {
    for (const e of more) { if (e.isFile) files++; else folders++; }
    if (tooBig()) return [];
    for (const e of more) out.set(e, e.isFile ? { path: e.fullPath } : { path: e.fullPath, cut: true });
    return more;
  };
  const open = (entry: FileSystemEntry, add: (more: FileSystemEntry[]) => void) => new Promise<void>((done, fail) => {
    if (entry.isFile) { (entry as FileSystemFileEntry).file((file) => { bytes += file.size; out.set(entry, { path: entry.fullPath, file }); done(); }, fail); return; }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // Chrome gives at most 100 at a time, and an empty list at the end.
    const more = () => {
      reader.readEntries((list) => {
        if (!list.length) { out.delete(entry); done(); return; }
        if (!gone() && !tooBig()) add(heard(list));
        if (gone() || tooBig()) done(); else more();
      }, fail);
    };
    more();
  });
  await each(heard(entries), open, ms, () => gone() || tooBig());
  if (gone()) throw new Error('nobody waits for this folder');
  return tooBig() ? 'tooBig' : [...out.values()];
}
