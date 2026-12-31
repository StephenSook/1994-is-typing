import type { JobInSnapshot, PracticeJob } from '@1994/contract';
import { beforeEach, expect, test } from 'vitest';
import { openKeep, type Entry, type Keep } from '../../src/local/keep';

let keep: Keep;
let n = 0;
beforeEach(async () => { keep = await openKeep(`keep ${n++}`); });
const entry = (id: string): Entry => ({ n: 1, tries: 1, job: { id } as PracticeJob, view: { id, kind: 'add', state: 'saved', stateVersion: 4 } as JobInSnapshot });
const head = (rev: number, sha: string) => ({ rev, sha, files: [['A.DBF', new Uint8Array([rev])]] as [string, Uint8Array][] });

test('the book and its receipt are kept together', async () => {
  await keep.save(head(1, 'a'), entry('one'), { rev: 0, sha: 'start' });
  expect(await keep.load()).toMatchObject({ head: { rev: 1, sha: 'a' }, line: [{ view: { id: 'one' } }] });
});

test('nothing is kept when another page changed the book first', async () => {
  await keep.save(head(1, 'a'), entry('one'), { rev: 0, sha: 'start' });
  await expect(keep.save(head(1, 'b'), entry('two'), { rev: 0, sha: 'start' })).rejects.toMatchObject({ why: 'moved' });
  await expect(keep.save(head(2, 'b'), entry('two'), { rev: 1, sha: 'other' })).rejects.toMatchObject({ why: 'moved' });
  expect(await keep.load()).toMatchObject({ head: { sha: 'a' }, line: [{ view: { id: 'one' } }] });
});

test('a receipt that cannot be kept takes the book back out', async () => {
  const broken = { ...entry('one'), tries: (() => 1) as unknown as number }; // a function cannot be stored
  await expect(keep.save(head(1, 'a'), broken, { rev: 0, sha: 'start' })).rejects.toThrow();
  expect(await keep.load()).toEqual({ head: undefined, line: [] });
});

test('one browser stays one shop', async () => {
  const first = { shopId: 'a', deviceId: 'b' };
  expect(await keep.shop(first)).toEqual(first);
  expect(await keep.shop({ shopId: 'c', deviceId: 'd' })).toEqual(first);
});

test('a saved entry is never written over, and no entry by an older state of itself', async () => {
  const at = (state: string, stateVersion: number): Entry => ({ ...entry('one'), view: { id: 'one', kind: 'add', state, stateVersion } as JobInSnapshot });
  await keep.put(at('typing', 4));
  await expect(keep.put(at('waiting', 3))).rejects.toMatchObject({ why: 'moved' });
  await keep.save(head(1, 'a'), at('saved', 6), { rev: 0, sha: 'start' });
  await expect(keep.put(at('set_aside', 9))).rejects.toMatchObject({ why: 'moved' });
  await expect(keep.save(head(2, 'b'), at('saved', 9), { rev: 1, sha: 'a' })).rejects.toMatchObject({ why: 'moved' });
  expect(await keep.load()).toMatchObject({ head: { sha: 'a' }, line: [{ view: { state: 'saved', stateVersion: 6 } }] });
});

test('a book that was thrown away takes nothing more, also when the next one is still empty', async () => {
  const name = `keep ${n++}`;
  const [old, other] = [await openKeep(name), await openKeep(name)];
  await old.shop({ shopId: 'a', deviceId: 'b' });
  expect(await old.here()).toBeUndefined();
  await other.clear();
  const tries = () => [old.here(), old.load(), old.put(entry('one')), old.save(head(1, 'a'), entry('one'), { rev: 0, sha: 'start' })];
  for (const does of tries()) await expect(does).rejects.toMatchObject({ why: 'gone' });
  await other.shop({ shopId: 'c', deviceId: 'd' });
  for (const does of tries()) await expect(does).rejects.toMatchObject({ why: 'gone' });
  expect(await other.load()).toEqual({ head: undefined, line: [] });
});
