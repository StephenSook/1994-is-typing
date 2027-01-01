import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ANSWER, judge } from '../../src/learn/judge';

// A worker that we play: it takes every question and answers only when we say so.
class Played {
  static now: Played;
  onmessage: ((e: { data: { id: number; got: unknown } }) => void) | undefined;
  asked: number[] = [];
  ended = false;
  constructor() { Played.now = this; }
  postMessage(ask: { t: string; id?: number }) { if (ask.t === 'ask') this.asked.push(ask.id ?? 0); }
  terminate() { this.ended = true; }
}

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('Worker', Played); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const start = () => judge({} as never, 'cp437', {} as never);

it('rules that never answer end the wait', async () => {
  const j = start();
  const said = expect(j.ask('look' as never, {} as never)).rejects.toThrow('the rules do not answer');
  await vi.advanceTimersByTimeAsync((ANSWER + 2) * 1000);
  await said;
  expect(Played.now.ended).toBe(true);
  await expect(j.ask('look' as never, {} as never)).rejects.toThrow('the rules do not answer');
});

it('rules that are slow but go on answering are waited for', async () => {
  const j = start();
  const two = [j.ask('look' as never, {} as never), j.ask('look' as never, {} as never)];
  await vi.advanceTimersByTimeAsync((ANSWER - 1) * 1000);
  Played.now.onmessage?.({ data: { id: 1, got: 'a' } });
  await vi.advanceTimersByTimeAsync((ANSWER - 1) * 1000);
  Played.now.onmessage?.({ data: { id: 2, got: 'b' } });
  await vi.advanceTimersByTimeAsync(ANSWER * 3000);
  expect(await Promise.all(two)).toEqual(['a', 'b']);
  expect(Played.now.ended).toBe(false);
});
