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
  expect(await keep.load()).toEqual({ head: undefined, line: [], questions: [] });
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
  expect(await other.load()).toEqual({ head: undefined, line: [], questions: [] });
});

const question = (id: string) => ({ id, n: 1, entry: 'one', from: 'start', files: [['A.DBF', new Uint8Array([9])]] as [string, Uint8Array][] });
const unsure = (): Entry => ({ ...entry('one'), view: { id: 'one', kind: 'add', state: 'unsure', stateVersion: 5 } as JobInSnapshot });

test('a question keeps the last good book, the disk as it was found and the entry, and no book is saved over it', async () => {
  await keep.ask(question('q'), head(0, 'start'), unsure());
  const all = await keep.load();
  expect(all).toMatchObject({ head: { rev: 0, sha: 'start' }, line: [{ view: { id: 'one', state: 'unsure' } }], questions: [{ id: 'q', entry: 'one', from: 'start' }] });
  expect([all.head!.files, all.questions[0]!.files!].map(([file]) => [file![0], ...file![1]])).toEqual([['A.DBF', 0], ['A.DBF', 9]]);
  await expect(keep.save(head(1, 'a'), entry('two'), { rev: 0, sha: 'start' })).rejects.toMatchObject({ why: 'moved' });
  expect(await keep.load()).toMatchObject({ head: { sha: 'start' }, line: [{ view: { id: 'one' } }] });
});

test('a question is kept whole or not at all', async () => {
  const broken = { ...unsure(), tries: (() => 1) as unknown as number }; // a function cannot be stored
  await expect(keep.ask(question('q'), head(0, 'start'), broken)).rejects.toThrow();
  expect(await keep.load()).toEqual({ head: undefined, line: [], questions: [] });
});

test('an answer is kept whole or not at all, and it counts once', async () => {
  const good = head(0, 'start');
  await keep.ask(question('q'), good, unsure());
  const broken = { ...unsure(), tries: (() => 1) as unknown as number };
  await expect(keep.choose(question('q'), good, head(1, 'found'), [broken])).rejects.toThrow();
  expect(await keep.load()).toMatchObject({ head: { sha: 'start' }, questions: [{ id: 'q' }] });
  await expect(keep.choose(question('q'), head(1, 'other'), undefined, [unsure()]), 'another book is the good one by now').rejects.toMatchObject({ why: 'moved' });
  await keep.choose(question('q'), good, head(1, 'found'), [unsure()]);
  expect(await keep.load()).toMatchObject({ head: { rev: 1, sha: 'found' }, questions: [] });
  await expect(keep.choose(question('q'), head(1, 'found'), undefined, [unsure()])).rejects.toMatchObject({ why: 'moved' });
});

test('a question is only kept on top of the book and the entry that the page knows', async () => {
  const at = (state: string, stateVersion: number): Entry => ({ ...entry('one'), view: { id: 'one', kind: 'add', state, stateVersion } as JobInSnapshot });
  await keep.put(at('typing', 2));
  await expect(keep.ask(question('q'), head(0, 'start'), unsure(), 1), 'another page went on with this entry').rejects.toMatchObject({ why: 'moved' });
  await keep.save(head(1, 'a'), entry('one'), { rev: 0, sha: 'start' });
  await expect(keep.ask(question('q'), head(0, 'start')), 'another page saved a book').rejects.toMatchObject({ why: 'moved' });
  await expect(keep.ask(question('q'), head(1, 'a'), unsure(), 4), 'another page saved this entry').rejects.toMatchObject({ why: 'moved' });
  expect(await keep.load()).toMatchObject({ head: { sha: 'a' }, line: [{ view: { state: 'saved' } }], questions: [] });
  await keep.ask(question('q'), head(1, 'a'));
  // An answer never takes the receipt of a saved entry either.
  await keep.choose(question('q'), head(1, 'a'), undefined, [unsure()]);
  expect(await keep.load()).toMatchObject({ line: [{ view: { state: 'saved' } }], questions: [] });
});

test('the answer to a question that was never written down counts all the same, on the right book only', async () => {
  await keep.save(head(1, 'a'), entry('one'), { rev: 0, sha: 'start' });
  await expect(keep.choose(question('q'), head(0, 'start'), head(1, 'found'), [], false)).rejects.toMatchObject({ why: 'moved' });
  await keep.choose(question('q'), head(1, 'a'), head(2, 'found'), [], false);
  expect(await keep.load()).toMatchObject({ head: { rev: 2, sha: 'found' }, questions: [] });
});

test('a book that a person took over in another tab: the first tab can do nothing with it any more, until somebody takes it back there', async () => {
  const name = `keep ${n++}`;
  const own = { shopId: 'a', deviceId: 'b' };
  const open = async (take?: boolean) => { const one = await openKeep(name); await one.shop(own, take); return one; };
  const first = await open();
  await first.save(head(1, 'a'), entry('one'), { rev: 0, sha: 'start' });
  const second = await open(true);
  const all = (one: Keep) => [
    () => one.here(), () => one.load(), () => one.put(unsure()), () => one.save(head(2, 'b'), entry('two'), { rev: 1, sha: 'a' }),
    () => one.ask(question('q'), head(1, 'a')), () => one.choose(question('q'), head(1, 'a')), () => one.clear(),
  ];
  for (const does of all(first)) await expect(does()).rejects.toMatchObject({ why: 'gone' });
  expect(await second.load()).toMatchObject({ head: { rev: 1, sha: 'a' }, line: [{ view: { id: 'one', state: 'saved' } }], questions: [] });
  const back = await open(true);
  for (const does of all(second)) await expect(does()).rejects.toMatchObject({ why: 'gone' });
  await back.save(head(2, 'b'), entry('two'), { rev: 1, sha: 'a' });
  expect((await back.load()).line).toHaveLength(2);
});
