import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openReader } from '../../src/setup/reader';
import { fake, FakeWorker, start } from './fake-reader';

beforeEach(() => { start(); vi.stubGlobal('Worker', FakeWorker); });
afterEach(() => { vi.unstubAllGlobals(); });
const made = (what: object) => { vi.stubGlobal('Worker', function Worker() { return { terminate() { /* nothing runs */ }, ...what }; }); return openReader(20); };

it('one worker answers every question, and each answer goes to its own question', async () => {
  const reader = openReader();
  const [a, b] = [reader.ask({ screen: new File(['x'], 'A') }), reader.ask({ screen: new File(['x'], 'B') })];
  fake.asked[1]!.answer({ found: [{ point: 'screen', when: 'seen' }] });
  fake.asked[0]!.answer({ problem: 'notText' });
  expect(await a.answer).toEqual({ problem: 'notText' });
  expect(await b.answer).toMatchObject({ found: [{ point: 'screen' }] });
  expect(fake.made).toBe(1);
});
it('a question that is stopped ends the worker at once, and a new one goes on with the others', async () => {
  const reader = openReader();
  const [a, b] = [reader.ask({ folder: [{ path: 'A', file: new File(['x'], 'A') }] }), reader.ask({ screen: new File(['x'], 'B') })];
  a.stop();
  a.stop();
  expect(await a.answer).toHaveProperty('problem');
  expect([fake.made, fake.ended]).toEqual([2, 1]);
  expect(fake.asked.map((q) => q.name)).toEqual(['A', 'B', 'B']);
  // The first worker is gone. Its late words, good or bad, are heard by nobody, also when the number of the question is the same.
  fake.asked[1]!.answer({ problem: 'notText' });
  fake.asked[1]!.die();
  fake.asked[2]!.answer({ found: [{ point: 'screen', when: 'seen' }] });
  expect(await b.answer).toMatchObject({ found: [{ point: 'screen' }] });
  b.stop();
  expect(fake.made).toBe(2);
});
it('answers also when the worker cannot be made, cannot be told, dies or hangs, and a file never starts a second one', async () => {
  vi.stubGlobal('Worker', function Worker() { throw new Error('not allowed'); });
  expect(await openReader().ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  expect(await made({ postMessage() { throw new Error('cannot be copied'); } }).ask({ folder: [] }).answer).toEqual({ problem: 'cannotRead' });
  expect(await made({ postMessage(this: { onerror(): void }) { this.onerror(); } }).ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  const hangs = made({ postMessage() { /* never answers */ } });
  expect(await hangs.ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  expect(await hangs.ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
});
it('H5: a time limit ends its own question only, and a question that is let go has none', async () => {
  vi.useFakeTimers();
  try {
    const reader = openReader(100);
    const ask = (name: string) => { const asking = reader.ask({ screen: new File(['x'], name) }); let got: object | undefined; void asking.answer.then((a) => { got = a; }); return { ...asking, got: () => got }; };
    const a = ask('A');
    const gone = ask('GONE');
    await vi.advanceTimersByTimeAsync(50);
    const b = ask('B');
    gone.leave();
    await vi.advanceTimersByTimeAsync(50);
    expect([a.got(), gone.got(), b.got()]).toEqual([{ problem: 'noReader' }, { problem: 'cannotRead' }, undefined]);
    expect([fake.made, fake.ended]).toEqual([1, 0]);
    fake.asked.find((q) => q.name === 'B')!.answer({ found: [] });
    await vi.advanceTimersByTimeAsync(0);
    expect(b.got()).toMatchObject({ found: [] });
    // Nothing else waits, so what hangs is ended, and no file starts another one.
    const c = ask('C');
    await vi.advanceTimersByTimeAsync(100);
    expect(c.got()).toEqual({ problem: 'noReader' });
    expect([fake.made, fake.ended]).toEqual([1, 1]);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
