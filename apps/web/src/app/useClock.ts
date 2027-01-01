import { useSyncExternalStore } from 'react';

const everySecond = (tell: () => void) => { const id = setInterval(tell, 1000); return () => clearInterval(id); };
const never = () => () => undefined;

/** Whole seconds until a moment, and never less than none. */
export function useLeft(until: number | undefined): number | undefined {
  return useSyncExternalStore(until === undefined ? never : everySecond, () => (until === undefined ? undefined : Math.max(0, Math.ceil((until - Date.now()) / 1000))));
}

/** A time that only goes forward, also when somebody sets the clock. */
export const steady = () => performance.now();

/** Whole seconds since a moment. It ticks only while there is such a moment, so a quiet page does nothing. */
export function useClock(since: number | undefined, now: () => number = Date.now): number | undefined {
  return useSyncExternalStore(since === undefined ? never : everySecond, () => (since === undefined ? undefined : Math.max(0, Math.floor((now() - since) / 1000))));
}
