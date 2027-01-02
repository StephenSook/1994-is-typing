// Somebody looks at the page again after a while. What they see first must not jump, so a new offer waits a moment.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { atRest, type Now } from '../../src/app/now';
import { useOffer } from '../../src/desk/useOffer';
import type { DeskState } from '../../src/desk/types';

beforeEach(() => void vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'], now: Date.UTC(2027, 0, 1) }));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
const see = (state: 'visible' | 'hidden') => act(() => { vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state); document.dispatchEvent(new Event('visibilitychange')); });
const pass = (seconds: number) => act(() => void vi.advanceTimersByTime(seconds * 1000));
const open = (now: Partial<Now>) => renderHook(() => useOffer({ now: { ...atRest(true, [], 0), ...now }, act: { practise: () => undefined } as unknown as DeskState['act'] })).result;

it('a line that was lost while nobody looked brings the offer of the practice copy three seconds after they look again', () => {
  const offer = open({ link: 'lost', lostAt: performance.now() });
  pass(5);
  see('hidden');
  pass(600);
  expect(offer.current).toBe(false);
  see('visible');
  pass(2);
  expect(offer.current).toBe(false);
  pass(1);
  expect(offer.current).toBe(true);
});
it('an offer that stood there before stays where it is', () => {
  const offer = open({ link: 'lost', lostAt: performance.now() });
  pass(25);
  expect(offer.current).toBe(true);
  see('hidden');
  expect(offer.current).toBe(true);
  pass(60);
  see('visible');
  expect(offer.current).toBe(true);
});
it('a page that somebody looks at all the time waits no longer than before', () => {
  const offer = open({ link: 'busy' });
  expect(offer.current).toBe(true);
});
