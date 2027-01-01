// What a person drops, counted while it is taken. The entries are made up, so a test can see how far the page walks.
import { afterEach, expect, it, vi } from 'vitest';
import { dropped, LIMIT, MOST_FILES, picked, walk } from '../../src/setup/folder';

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
  // What is heard of is opened at once, for the rest of the list may never come. But never more than 50 at a time.
  expect(opened).toBeLessThanOrEqual(50);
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
it('a drop of which the browser holds one thing back is not read as if it were whole', async () => {
  const data = drop(file('/A.EXE'), file('/A.DBF'));
  const items = [...data.items as unknown as object[]];
  const held = (...more: object[]) => ({ items: [...items, ...more], files: listOf() }) as unknown as DataTransfer;
  expect(await dropped(held({ kind: 'file', webkitGetAsEntry: () => null }))()).toBe('cannotRead');
  // A text beside the files is none of them.
  expect(await dropped(held({ kind: 'string', webkitGetAsEntry: () => null }))()).toHaveLength(2);
});
it('a walk that nobody waits for any more opens nothing more', async () => {
  [opened, lists] = [0, 0];
  let gone = false;
  let give: () => void = () => { /* set below */ };
  const slow = { isFile: false, isDirectory: true, fullPath: '/A', createReader: () => ({ readEntries: (done: (e: FileSystemEntry[]) => void) => { lists++; give = () => { done(Array.from({ length: 250 }, (_, i) => file(`/A/${i}`))); }; } }) } as unknown as FileSystemEntry;
  const walking = dropped(drop(slow))(() => gone).catch(() => 'stopped');
  gone = true;
  give();
  await new Promise((done) => setTimeout(done, 20));
  expect(opened).toBe(0);
  expect(lists).toBe(1);
  expect(await walking).toBe('stopped');
});
