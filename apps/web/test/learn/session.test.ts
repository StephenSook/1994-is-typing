// @vitest-environment node
// Where the page may start its copies. A stand-in plays the browser's answers about the pointer.
import { beforeEach, expect, it, vi } from 'vitest';

const loads = vi.fn(() => new Promise(() => {}));
vi.mock('../../src/learn/kit', () => ({ loadKit: loads }));

const has = { '(any-pointer: coarse)': false, '(any-pointer: fine)': true } as Record<string, boolean>;
let told: (() => void)[] = [];
beforeEach(() => { told = []; loads.mockClear(); vi.resetModules(); });
async function session(coarse: boolean, fine: boolean) {
  const now = (c: boolean, f: boolean) => { has['(any-pointer: coarse)'] = c; has['(any-pointer: fine)'] = f; };
  now(coarse, fine);
  vi.stubGlobal('matchMedia', (q: string) => { if (!(q in has)) throw new Error(q); return { get matches() { return has[q]; }, addEventListener: (_: string, tell: () => void) => told.push(tell) }; });
  const { Session } = await import('../../src/learn/session');
  const s = new Session(2);
  s.start();
  return { s, change: (c: boolean, f: boolean) => { now(c, f); told.forEach((tell) => { tell(); }); } };
}

it.each([['a phone', true, false, 'finger'], ['a laptop', false, true, 'loading'], ['a laptop with a touch screen and a mouse', true, true, 'loading'], ['a computer that names no pointer', false, false, 'loading']] as const)('%s', async (_, coarse, fine, now) => {
  const { s } = await session(coarse, fine);
  expect([s.state.now, loads.mock.calls.length]).toEqual([now, now === 'finger' ? 0 : 1]);
  // The button and the way back from another page call the same start.
  s.start();
  expect(s.state.now).toBe(now);
});

/** Red before: the page asked once, when it loaded, and a start after that never asked again. */
it('follows a mouse that comes or goes', async () => {
  const { s, change } = await session(false, true);
  change(true, false);
  expect(s.state.now).toBe('finger');
  s.start();
  expect([s.state.now, loads.mock.calls.length]).toEqual(['finger', 1]);
  change(true, true);
  expect(s.state.now).toBe('loading');
});
