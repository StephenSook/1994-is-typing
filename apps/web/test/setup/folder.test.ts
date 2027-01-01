// What a person drops, counted while it is taken. The entries are made up, so a test can see how far the page walks.
import { afterEach, expect, it, vi } from 'vitest';
import { askDoctor, dropped, LIMIT, MOST_FILES, picked, walk } from '../../src/setup/folder';

afterEach(() => { vi.unstubAllGlobals(); });
const sized = (name: string, size: number) => Object.defineProperty(new File([], name), 'size', { value: size });
let opened = 0;
const file = (path: string, size = 1) => ({ isFile: true, isDirectory: false, fullPath: path, file: (done: (f: File) => void) => { opened++; done(sized(path, size)); } }) as unknown as FileSystemEntry;
let lists = 0;
/** A folder that gives 100 names at a time, as Chrome does. */
const folder = (path: string, make: (i: number) => FileSystemEntry, n: number) => ({ isFile: false, isDirectory: true, fullPath: path, createReader: () => {
  let at = 0;
  return { readEntries: (done: (e: FileSystemEntry[]) => void) => { lists++; const part = Array.from({ length: Math.min(100, n - at) }, (_, i) => make(at + i)); at += part.length; done(part); } };
} }) as unknown as FileSystemEntry;
const listOf = (...files: File[]) => Object.assign([...files], { item: (i: number) => files[i] ?? null }) as unknown as FileList;
const drop = (...entries: FileSystemEntry[]) => ({ items: entries.map((e) => ({ webkitGetAsEntry: () => e })), files: listOf() }) as unknown as DataTransfer;

it('stops at the limit while it walks, not after the whole disk', async () => {
  [opened, lists] = [0, 0];
  expect(await walk([folder('/A', (i) => file(`/A/${i}`), 1_000_000)])).toBe('tooBig');
  expect(lists).toBeLessThanOrEqual(MOST_FILES / 100 + 1);
  expect(opened).toBe(0);
  const deep = (path: string): FileSystemEntry => folder(path, (i) => deep(`${path}/${i}`), 50);
  expect(await walk([deep('/B')])).toBe('tooBig');
});
it('stops at 20 MB too, and takes what is just inside both limits', async () => {
  opened = 0;
  expect(await walk([folder('/A', (i) => file(`/A/${i}`, LIMIT / 4), 90)])).toBe('tooBig');
  expect(opened).toBe(5);
  expect(await walk([folder('/A', (i) => file(`/A/${i}`, LIMIT / 4), 4)])).toHaveLength(4);
  expect(await walk([folder('/A', (i) => file(`/A/${i}`), MOST_FILES)])).toHaveLength(MOST_FILES);
});
it('looks at the number of chosen files before it touches one of them', () => {
  const many = { length: MOST_FILES + 1, [Symbol.iterator]: () => { throw new Error('touched'); } } as unknown as FileList;
  expect(picked(many)).toBe('tooBig');
  expect(picked(listOf(sized('A', LIMIT), sized('B', 1)))).toBe('tooBig');
  expect(picked(listOf(sized('A', LIMIT)))).toHaveLength(1);
});
it('does not make one shop out of two folders', async () => {
  const one = (path: string) => folder(path, () => file(`${path}/A.EXE`), 1);
  expect(await dropped(drop(one('/SHOP1'), one('/SHOP2')))()).toBe('twoFolders');
  expect(await dropped(drop(one('/SHOP1'), file('/A.DBF')))()).toBe('twoFolders');
  expect(await dropped(drop(one('/SHOP1')))()).toHaveLength(1);
  expect(await dropped(drop(file('/A.EXE'), file('/A.DBF')))()).toHaveLength(2);
});
it('answers also when the worker cannot be made, cannot be told, or dies', async () => {
  vi.stubGlobal('Worker', function Worker() { throw new Error('not allowed'); });
  expect(await askDoctor({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  const made = (what: object) => { vi.stubGlobal('Worker', function Worker() { return { terminate() { /* nothing runs */ }, ...what }; }); return askDoctor({ folder: [] }, 20).answer; };
  expect(await made({ postMessage() { throw new Error('cannot be copied'); } })).toEqual({ problem: 'cannotRead' });
  expect(await made({ postMessage(this: { onerror(): void }) { this.onerror(); } })).toEqual({ problem: 'noReader' });
  expect(await made({ postMessage() { /* never answers */ } })).toEqual({ problem: 'cannotRead' });
});
