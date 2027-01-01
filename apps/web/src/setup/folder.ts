// What a person picked or dropped. Nothing of it leaves this computer: only a worker of this page gets the files.

/** 20 MB, counted in thousands, so no server that says 20 MB can be smaller. */
export const LIMIT = 20_000_000;
export const MOST_FILES = 5_000;
export interface Picked { path: string; file: File }
/** Is the person gone on to something else? Then nobody waits for this walk. */
export type Gone = () => boolean;
export type Taken = Picked[] | 'tooBig' | 'twoFolders' | 'cannotRead';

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

export async function walk(entries: FileSystemEntry[], gone: Gone = () => false): Promise<Taken> {
  const check = () => { if (gone()) throw new Error('nobody waits for this folder'); };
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
    check();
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
        check();
        if (!more.length) break;
        if (over(more)) return 'tooBig';
        todo.push(...more);
      }
    }
  }
  return out;
}
